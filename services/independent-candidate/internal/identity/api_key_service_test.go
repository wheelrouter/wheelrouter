package identity

import (
	"bytes"
	"context"
	"errors"
	"sync"
	"testing"
	"time"
)

type memoryAPIKeyRepository struct {
	mu         sync.Mutex
	keys       map[KeyID]APIKey
	err        error
	createSeen APIKey
}

func newMemoryAPIKeyRepository() *memoryAPIKeyRepository {
	return &memoryAPIKeyRepository{keys: make(map[KeyID]APIKey)}
}

func (repository *memoryAPIKeyRepository) Create(_ context.Context, key APIKey) error {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	if repository.err != nil {
		return repository.err
	}
	repository.createSeen = key
	repository.keys[key.ID] = key
	return nil
}

func (repository *memoryAPIKeyRepository) ListBySubject(_ context.Context, subjectID SubjectID) ([]APIKey, error) {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	if repository.err != nil {
		return nil, repository.err
	}
	result := make([]APIKey, 0)
	for _, key := range repository.keys {
		if key.SubjectID == subjectID {
			result = append(result, key)
		}
	}
	return result, nil
}

func (repository *memoryAPIKeyRepository) FindByID(_ context.Context, keyID KeyID) (APIKey, error) {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	if repository.err != nil {
		return APIKey{}, repository.err
	}
	key, found := repository.keys[keyID]
	if !found {
		return APIKey{}, ErrRepositoryNotFound
	}
	return key, nil
}

func (repository *memoryAPIKeyRepository) FindBySubjectAndID(_ context.Context, subjectID SubjectID, keyID KeyID) (APIKey, error) {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	if repository.err != nil {
		return APIKey{}, repository.err
	}
	key, found := repository.keys[keyID]
	if !found || key.SubjectID != subjectID {
		return APIKey{}, ErrRepositoryNotFound
	}
	return key, nil
}

func (repository *memoryAPIKeyRepository) RevokeBySubjectAndID(_ context.Context, subjectID SubjectID, keyID KeyID, now time.Time) (APIKey, error) {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	if repository.err != nil {
		return APIKey{}, repository.err
	}
	key, found := repository.keys[keyID]
	if !found || key.SubjectID != subjectID {
		return APIKey{}, ErrRepositoryNotFound
	}
	if key.Status == KeyActive {
		key.Status = KeyRevoked
		revokedAt := now.UTC()
		key.RevokedAt = &revokedAt
		repository.keys[keyID] = key
	}
	return key, nil
}

func deterministicService(t *testing.T, repository APIKeyRepository) *APIKeyService {
	t.Helper()
	entropy := append(bytes.Repeat([]byte{0x31}, idEntropyBytes), bytes.Repeat([]byte{0x52}, keyEntropyBytes)...)
	service, err := newAPIKeyService(repository, func() time.Time { return testNow }, bytes.NewReader(entropy))
	if err != nil {
		t.Fatal(err)
	}
	return service
}

func TestAPIKeyServiceCreateAndListNeverExposeReusableSecret(t *testing.T) {
	repository := newMemoryAPIKeyRepository()
	service := deterministicService(t, repository)
	owner := testSubject(t, 0x81)
	created, err := service.Create(context.Background(), owner, AccessPolicy{Scopes: ScopeGrant{All: true}})
	if err != nil {
		t.Fatal(err)
	}
	if created.Plaintext == "" || repository.createSeen.SecretHash == ([32]byte{}) {
		t.Fatal("create must return plaintext while persisting its digest")
	}
	summaries, err := service.List(context.Background(), owner)
	if err != nil {
		t.Fatal(err)
	}
	if len(summaries) != 1 || summaries[0].ID != created.Key.ID || summaries[0].Prefix != created.Key.Prefix {
		t.Fatalf("unexpected summaries: %#v", summaries)
	}
}

func TestAPIKeyServiceOwnerScopedListRevokeAndAuthorize(t *testing.T) {
	repository := newMemoryAPIKeyRepository()
	service := deterministicService(t, repository)
	owner := testSubject(t, 0x82)
	other := testSubject(t, 0x83)
	created, err := service.Create(context.Background(), owner, AccessPolicy{Scopes: ScopeGrant{Values: []Scope{scope(t, "models:read")}}})
	if err != nil {
		t.Fatal(err)
	}
	if listed, err := service.List(context.Background(), other); err != nil || len(listed) != 0 {
		t.Fatalf("foreign list = %#v, %v", listed, err)
	}
	request := AuthorizationRequest{SubjectID: other, RequiredScope: scope(t, "models:read")}
	if _, err := service.Authorize(context.Background(), created.Plaintext, request); err != ErrUnauthorized {
		t.Fatalf("foreign authorize error = %v", err)
	}
	if _, err := service.Revoke(context.Background(), other, created.Key.ID); err != ErrUnauthorized {
		t.Fatalf("foreign revoke error = %v", err)
	}
	request.SubjectID = owner
	authorized, err := service.Authorize(context.Background(), created.Plaintext, request)
	if err != nil || authorized.ID != created.Key.ID || authorized.SubjectID != owner {
		t.Fatalf("authorize = %#v, %v", authorized, err)
	}
}

func TestAPIKeyServiceAuthenticatesOwnerFromStoredKey(t *testing.T) {
	repository := newMemoryAPIKeyRepository()
	service := deterministicService(t, repository)
	owner := testSubject(t, 0x87)
	created, err := service.Create(context.Background(), owner, AccessPolicy{Scopes: ScopeGrant{Values: []Scope{scope(t, "inference:chat")}}})
	if err != nil {
		t.Fatal(err)
	}
	authorized, err := service.Authenticate(context.Background(), created.Plaintext, AuthenticationRequirements{
		RequiredScope: scope(t, "inference:chat"), Model: "openai/test", EstimatedCostMicroUSD: 10,
	})
	if err != nil || authorized.ID != created.Key.ID || authorized.SubjectID != owner {
		t.Fatalf("authenticate = %#v, %v", authorized, err)
	}
	if _, err := service.Authenticate(context.Background(), created.Plaintext+"wrong", AuthenticationRequirements{
		RequiredScope: scope(t, "inference:chat"),
	}); err != ErrUnauthorized {
		t.Fatalf("wrong credential error = %v", err)
	}
}

func TestAPIKeyServiceRequiresExplicitScopeForSensitiveAuthentication(t *testing.T) {
	repository := newMemoryAPIKeyRepository()
	service := deterministicService(t, repository)
	owner := testSubject(t, 0x88)
	sensitiveScope := ScopeSessionCreate

	allScopes, err := service.Create(context.Background(), owner, AccessPolicy{Scopes: ScopeGrant{All: true}})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := service.Authenticate(context.Background(), allScopes.Plaintext, AuthenticationRequirements{
		RequiredScope: sensitiveScope,
	}); err != ErrUnauthorized {
		t.Fatalf("all-scopes sensitive authentication error = %v", err)
	}
	if _, err := service.Authenticate(context.Background(), allScopes.Plaintext, AuthenticationRequirements{
		RequiredScope: scope(t, "models:read"),
	}); err != nil {
		t.Fatalf("ordinary all-scopes authentication changed: %v", err)
	}

	explicitService := deterministicService(t, newMemoryAPIKeyRepository())
	explicit, err := explicitService.Create(context.Background(), owner, AccessPolicy{Scopes: ScopeGrant{Values: []Scope{sensitiveScope}}})
	if err != nil {
		t.Fatal(err)
	}
	authorized, err := explicitService.Authenticate(context.Background(), explicit.Plaintext, AuthenticationRequirements{
		RequiredScope: sensitiveScope,
	})
	if err != nil || authorized.ID != explicit.Key.ID || authorized.SubjectID != owner {
		t.Fatalf("explicit sensitive authentication = %#v, %v", authorized, err)
	}
}

func TestAPIKeyServiceAuthenticatesCatalogBeforeApplyingModelAllowlist(t *testing.T) {
	repository := newMemoryAPIKeyRepository()
	service := deterministicService(t, repository)
	owner := testSubject(t, 0x87)
	modelsRead := scope(t, "models:read")
	created, err := service.Create(context.Background(), owner, AccessPolicy{
		Scopes: ScopeGrant{Values: []Scope{modelsRead}},
		Restrictions: &Restrictions{ModelAllowlist: &ModelAllowlist{
			Values: []string{"vendor/allowed"},
		}},
	})
	if err != nil {
		t.Fatal(err)
	}

	authorized, err := service.AuthenticateCatalog(context.Background(), created.Plaintext, modelsRead)
	if err != nil || authorized.ID != created.Key.ID || authorized.SubjectID != owner || authorized.Policy.Restrictions == nil || authorized.Policy.Restrictions.ModelAllowlist == nil {
		t.Fatalf("catalog authentication = %#v, %v", authorized, err)
	}
	authorized.Policy.Restrictions.ModelAllowlist.Values[0] = "mutated"
	again, err := service.AuthenticateCatalog(context.Background(), created.Plaintext, modelsRead)
	if err != nil || again.Policy.Restrictions.ModelAllowlist.Values[0] != "vendor/allowed" {
		t.Fatalf("catalog policy alias escaped: %#v, %v", again, err)
	}
	if _, err := service.AuthenticateCatalog(context.Background(), created.Plaintext, scope(t, "inference:chat")); !errors.Is(err, ErrUnauthorized) {
		t.Fatalf("wrong catalog scope error = %v", err)
	}
}

func TestKeyIDParsingDoesNotDependOnSecretCharacters(t *testing.T) {
	keyID, err := keyIDFromPlaintext("wrr_key_31313131313131313131313131313131_secret_with_under_scores")
	if err != nil || keyID != "key_31313131313131313131313131313131" {
		t.Fatalf("key ID = %q, %v", keyID, err)
	}
}

func TestAPIKeyServiceConcurrentAndRepeatedRevokeIsIdempotent(t *testing.T) {
	repository := newMemoryAPIKeyRepository()
	service := deterministicService(t, repository)
	owner := testSubject(t, 0x84)
	created, err := service.Create(context.Background(), owner, AccessPolicy{Scopes: ScopeGrant{All: true}})
	if err != nil {
		t.Fatal(err)
	}
	const callers = 32
	results := make(chan APIKeySummary, callers)
	errorsSeen := make(chan error, callers)
	var wait sync.WaitGroup
	for range callers {
		wait.Add(1)
		go func() {
			defer wait.Done()
			revoked, revokeErr := service.Revoke(context.Background(), owner, created.Key.ID)
			results <- revoked
			errorsSeen <- revokeErr
		}()
	}
	wait.Wait()
	close(results)
	close(errorsSeen)
	for err := range errorsSeen {
		if err != nil {
			t.Fatalf("concurrent revoke failed: %v", err)
		}
	}
	for result := range results {
		if result.Status != KeyRevoked || result.RevokedAt == nil || !result.RevokedAt.Equal(testNow) {
			t.Fatalf("non-idempotent revoke result: %#v", result)
		}
	}
	if _, err := service.Authorize(context.Background(), created.Plaintext, AuthorizationRequest{
		SubjectID: owner, RequiredScope: scope(t, "models:read"),
	}); err != ErrUnauthorized {
		t.Fatalf("revoked authorization error = %v", err)
	}
	service.now = func() time.Time { return testNow.Add(time.Hour) }
	repeated, err := service.Revoke(context.Background(), owner, created.Key.ID)
	if err != nil || repeated.RevokedAt == nil || !repeated.RevokedAt.Equal(testNow) {
		t.Fatalf("repeat revoke changed first timestamp: %#v, %v", repeated, err)
	}
}

func TestAPIKeyServiceMapsRepositoryErrorsWithoutLeakingAdapterDetails(t *testing.T) {
	repository := newMemoryAPIKeyRepository()
	service := deterministicService(t, repository)
	owner := testSubject(t, 0x85)
	repository.err = errors.New("postgres secret host: password=leaked")
	if _, err := service.Create(context.Background(), owner, AccessPolicy{Scopes: ScopeGrant{All: true}}); err != ErrServiceUnavailable {
		t.Fatalf("create error = %v", err)
	}
	if _, err := service.List(context.Background(), owner); err != ErrServiceUnavailable {
		t.Fatalf("list error = %v", err)
	}
	keyID, _ := ParseKeyID("key_31313131313131313131313131313131")
	if _, err := service.Revoke(context.Background(), owner, keyID); err != ErrServiceUnavailable {
		t.Fatalf("revoke error = %v", err)
	}
	plaintext := "wrr_" + string(keyID) + "_credential"
	if _, err := service.Authorize(context.Background(), plaintext, AuthorizationRequest{SubjectID: owner, RequiredScope: scope(t, "models:read")}); err != ErrServiceUnavailable {
		t.Fatalf("authorize error = %v", err)
	}
	if _, err := service.Authenticate(context.Background(), plaintext, AuthenticationRequirements{RequiredScope: scope(t, "models:read")}); err != ErrServiceUnavailable {
		t.Fatalf("authenticate error = %v", err)
	}
}

func TestAPIKeyServiceRejectsMalformedRepositoryRecords(t *testing.T) {
	repository := newMemoryAPIKeyRepository()
	service := deterministicService(t, repository)
	owner := testSubject(t, 0x86)
	repository.keys[KeyID("key_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")] = APIKey{SubjectID: owner}
	if _, err := service.List(context.Background(), owner); err != ErrServiceUnavailable {
		t.Fatalf("malformed record error = %v", err)
	}
	keyID := KeyID("key_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")
	if _, err := service.Authorize(context.Background(), "wrr_"+string(keyID)+"_credential", AuthorizationRequest{
		SubjectID: owner, RequiredScope: scope(t, "models:read"),
	}); err != ErrServiceUnavailable {
		t.Fatalf("malformed authorize record error = %v", err)
	}
	if _, err := service.Authenticate(context.Background(), "wrr_"+string(keyID)+"_credential", AuthenticationRequirements{
		RequiredScope: scope(t, "models:read"),
	}); err != ErrServiceUnavailable {
		t.Fatalf("malformed authenticate record error = %v", err)
	}
}

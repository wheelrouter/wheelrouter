package httpauth

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

const testCredential = "wrr_key_31313131313131313131313131313131_secret"

type fixedRequirementsResolver struct {
	requirements RequestRequirements
	err          error
}

func (resolver fixedRequirementsResolver) ResolveRequirements(_ context.Context, _ RequestDescriptor) (RequestRequirements, error) {
	return resolver.requirements, resolver.err
}

type recordingAuthenticator struct {
	mu           sync.Mutex
	credential   string
	requirements identity.AuthenticationRequirements
	result       identity.AuthorizedAPIKey
	err          error
	calls        atomic.Int64
}

type storedKeyRepository struct {
	key identity.APIKey
}

func (repository *storedKeyRepository) Create(_ context.Context, key identity.APIKey) error {
	repository.key = key
	return nil
}

func (repository *storedKeyRepository) ListBySubject(_ context.Context, subjectID identity.SubjectID) ([]identity.APIKey, error) {
	if repository.key.SubjectID != subjectID {
		return nil, nil
	}
	return []identity.APIKey{repository.key}, nil
}

func (repository *storedKeyRepository) FindByID(_ context.Context, keyID identity.KeyID) (identity.APIKey, error) {
	if repository.key.ID != keyID {
		return identity.APIKey{}, identity.ErrRepositoryNotFound
	}
	return repository.key, nil
}

func (repository *storedKeyRepository) FindBySubjectAndID(_ context.Context, subjectID identity.SubjectID, keyID identity.KeyID) (identity.APIKey, error) {
	if repository.key.ID != keyID || repository.key.SubjectID != subjectID {
		return identity.APIKey{}, identity.ErrRepositoryNotFound
	}
	return repository.key, nil
}

func (repository *storedKeyRepository) RevokeBySubjectAndID(_ context.Context, _ identity.SubjectID, _ identity.KeyID, _ time.Time) (identity.APIKey, error) {
	return identity.APIKey{}, identity.ErrRepositoryNotFound
}

func (authenticator *recordingAuthenticator) Authenticate(_ context.Context, credential string, requirements identity.AuthenticationRequirements) (identity.AuthorizedAPIKey, error) {
	authenticator.mu.Lock()
	authenticator.credential = credential
	authenticator.requirements = requirements
	authenticator.mu.Unlock()
	authenticator.calls.Add(1)
	return authenticator.result, authenticator.err
}

func testSubject(t *testing.T) identity.SubjectID {
	t.Helper()
	subject, err := identity.ParseSubjectID("sub_81818181818181818181818181818181")
	if err != nil {
		t.Fatal(err)
	}
	return subject
}

func testKeyID(t *testing.T) identity.KeyID {
	t.Helper()
	keyID, err := identity.ParseKeyID("key_31313131313131313131313131313131")
	if err != nil {
		t.Fatal(err)
	}
	return keyID
}

func testScope(t *testing.T) identity.Scope {
	t.Helper()
	scope, err := identity.ParseScope("inference:chat")
	if err != nil {
		t.Fatal(err)
	}
	return scope
}

func newTestBoundary(t *testing.T, authenticator *recordingAuthenticator) *Boundary {
	t.Helper()
	subject := testSubject(t)
	scope := testScope(t)
	authenticator.result = identity.AuthorizedAPIKey{
		ID: testKeyID(t), SubjectID: subject,
		Policy: identity.AccessPolicy{Scopes: identity.ScopeGrant{Values: []identity.Scope{scope}}},
	}
	boundary, err := NewBoundary(
		fixedRequirementsResolver{requirements: RequestRequirements{RequiredScope: scope, Model: "openai/test", EstimatedCostMicroUSD: 12}},
		authenticator,
	)
	if err != nil {
		t.Fatal(err)
	}
	return boundary
}

func TestBoundaryRejectsMalformedOrRepeatedAuthorizationUniformly(t *testing.T) {
	invalid := []struct {
		name   string
		values []string
	}{
		{name: "missing"},
		{name: "empty", values: []string{""}},
		{name: "wrong scheme", values: []string{"Basic abc"}},
		{name: "missing credential", values: []string{"Bearer "}},
		{name: "leading whitespace", values: []string{" Bearer abc"}},
		{name: "multiple spaces", values: []string{"Bearer  abc"}},
		{name: "tab", values: []string{"Bearer\tabc"}},
		{name: "trailing whitespace", values: []string{"Bearer abc "}},
		{name: "comma joined", values: []string{"Bearer abc,Bearer def"}},
		{name: "quoted", values: []string{"Bearer \"abc\""}},
		{name: "interior padding", values: []string{"Bearer ab=c"}},
		{name: "unicode", values: []string{"Bearer clé"}},
		{name: "repeated", values: []string{"Bearer abc", "Bearer def"}},
	}

	for _, current := range invalid {
		t.Run(current.name, func(t *testing.T) {
			authenticator := &recordingAuthenticator{}
			handler := newTestBoundary(t, authenticator).Wrap(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
				t.Fatal("unauthenticated request reached downstream handler")
			}))
			request := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", nil)
			for _, value := range current.values {
				request.Header.Add("Authorization", value)
			}
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != http.StatusUnauthorized || response.Body.String() != "{\"error\":{\"code\":\"unauthorized\",\"message\":\"Unauthorized\"}}\n" {
				t.Fatalf("unexpected response: %d %q", response.Code, response.Body.String())
			}
			assertSecurityHeaders(t, response.Header())
			if authenticator.calls.Load() != 0 {
				t.Fatal("malformed credential reached authenticator")
			}
		})
	}
}

func TestBoundaryInjectsCredentialFreeContextAndStripsAuthorization(t *testing.T) {
	authenticator := &recordingAuthenticator{}
	boundary := newTestBoundary(t, authenticator)
	called := false
	handler := boundary.Wrap(http.HandlerFunc(func(w http.ResponseWriter, request *http.Request) {
		called = true
		if request.Header.Get("Authorization") != "" {
			t.Fatal("downstream request retained reusable credential")
		}
		authorized, ok := AuthorizedAPIKeyFromContext(request.Context())
		if !ok || authorized.ID != testKeyID(t) || authorized.SubjectID != testSubject(t) {
			t.Fatalf("unexpected authorized context: %#v, %v", authorized, ok)
		}
		// A returned context value must not alias the stored policy.
		authorized.Policy.Scopes.Values[0] = "mutated"
		again, _ := AuthorizedAPIKeyFromContext(request.Context())
		if again.Policy.Scopes.Values[0] != testScope(t) {
			t.Fatal("context policy was mutable through accessor")
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	request := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", nil)
	request.Header.Set("Authorization", "bEaReR "+testCredential)
	request.Header.Set("X-Subject-ID", "sub_99999999999999999999999999999999")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if !called || response.Code != http.StatusNoContent {
		t.Fatalf("downstream result: called=%v status=%d", called, response.Code)
	}
	assertSecurityHeaders(t, response.Header())
	authenticator.mu.Lock()
	defer authenticator.mu.Unlock()
	if authenticator.credential != testCredential {
		t.Fatalf("unexpected credential: %q", authenticator.credential)
	}
	if authenticator.requirements.RequiredScope != testScope(t) || authenticator.requirements.Model != "openai/test" || authenticator.requirements.EstimatedCostMicroUSD != 12 {
		t.Fatalf("requirements were not preserved: %#v", authenticator.requirements)
	}
}

func TestBoundaryUsesCredentialStoredOwnerNotBrowserSubjectHeader(t *testing.T) {
	owner := testSubject(t)
	scope := testScope(t)
	created, err := identity.CreateAPIKey(owner, identity.AccessPolicy{
		Scopes: identity.ScopeGrant{Values: []identity.Scope{scope}},
	}, time.Date(2026, time.September, 22, 0, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}
	service, err := identity.NewAPIKeyService(&storedKeyRepository{key: created.Key})
	if err != nil {
		t.Fatal(err)
	}
	boundary, err := NewBoundary(
		fixedRequirementsResolver{requirements: RequestRequirements{RequiredScope: scope}},
		service,
	)
	if err != nil {
		t.Fatal(err)
	}
	handler := boundary.Wrap(http.HandlerFunc(func(w http.ResponseWriter, request *http.Request) {
		authorized, ok := AuthorizedAPIKeyFromContext(request.Context())
		if !ok || authorized.SubjectID != owner {
			t.Fatalf("stored owner was not authoritative: %#v", authorized)
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	request := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", nil)
	request.Header.Set("Authorization", "Bearer "+created.Plaintext)
	request.Header.Set("X-Subject-ID", "sub_99999999999999999999999999999999")
	request.Header.Set("X-User-ID", "sub_99999999999999999999999999999999")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusNoContent {
		t.Fatalf("status = %d, body = %q", response.Code, response.Body.String())
	}
}

func TestBoundaryHidesResolverAndAuthenticatorFailures(t *testing.T) {
	secretFailure := errors.New("postgres://admin:secret@shared-db/private")
	cases := []struct {
		name          string
		requirements  RequirementsResolver
		authenticator *recordingAuthenticator
	}{
		{
			name: "requirements", requirements: fixedRequirementsResolver{err: secretFailure}, authenticator: &recordingAuthenticator{},
		},
		{
			name:          "authenticator",
			requirements:  fixedRequirementsResolver{requirements: RequestRequirements{RequiredScope: testScope(t)}},
			authenticator: &recordingAuthenticator{err: secretFailure},
		},
	}
	for _, current := range cases {
		t.Run(current.name, func(t *testing.T) {
			boundary, err := NewBoundary(current.requirements, current.authenticator)
			if err != nil {
				t.Fatal(err)
			}
			request := httptest.NewRequest(http.MethodGet, "/protected", nil)
			request.Header.Set("Authorization", "Bearer "+testCredential)
			response := httptest.NewRecorder()
			boundary.Wrap(http.NotFoundHandler()).ServeHTTP(response, request)
			if response.Code != http.StatusUnauthorized || strings.Contains(response.Body.String(), "postgres") || strings.Contains(response.Body.String(), "secret") || strings.Contains(response.Body.String(), testCredential) {
				t.Fatalf("failure leaked implementation detail: %d %q", response.Code, response.Body.String())
			}
			assertSecurityHeaders(t, response.Header())
		})
	}
}

func TestBoundaryRejectsMalformedAuthenticatorResult(t *testing.T) {
	for _, mutate := range []func(*recordingAuthenticator){
		func(authenticator *recordingAuthenticator) { authenticator.result.ID = "key_invalid" },
		func(authenticator *recordingAuthenticator) { authenticator.result.SubjectID = "sub_invalid" },
	} {
		authenticator := &recordingAuthenticator{}
		boundary := newTestBoundary(t, authenticator)
		mutate(authenticator)
		request := httptest.NewRequest(http.MethodGet, "/protected", nil)
		request.Header.Set("Authorization", "Bearer "+testCredential)
		response := httptest.NewRecorder()
		boundary.Wrap(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
			t.Fatal("invalid authorizer result reached downstream")
		})).ServeHTTP(response, request)
		if response.Code != http.StatusUnauthorized {
			t.Fatalf("status = %d", response.Code)
		}
	}
}

func TestBoundaryIsSafeForConcurrentRequests(t *testing.T) {
	authenticator := &recordingAuthenticator{}
	handler := newTestBoundary(t, authenticator).Wrap(http.HandlerFunc(func(w http.ResponseWriter, request *http.Request) {
		if _, ok := AuthorizedAPIKeyFromContext(request.Context()); !ok {
			t.Error("missing authorized context")
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	const requests = 64
	var wait sync.WaitGroup
	for range requests {
		wait.Add(1)
		go func() {
			defer wait.Done()
			request := httptest.NewRequest(http.MethodGet, "/protected", nil)
			request.Header.Set("Authorization", "Bearer "+testCredential)
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != http.StatusNoContent {
				t.Errorf("status = %d", response.Code)
			}
		}()
	}
	wait.Wait()
	if authenticator.calls.Load() != requests {
		t.Fatalf("authenticate calls = %d", authenticator.calls.Load())
	}
}

func TestNewBoundaryRejectsMissingDependencies(t *testing.T) {
	validRequirements := fixedRequirementsResolver{}
	validAuthenticator := &recordingAuthenticator{}
	for _, dependencies := range []struct {
		requirements  RequirementsResolver
		authenticator APIKeyAuthenticator
	}{
		{authenticator: validAuthenticator},
		{requirements: validRequirements},
	} {
		if _, err := NewBoundary(dependencies.requirements, dependencies.authenticator); !errors.Is(err, ErrInvalidConfiguration) {
			t.Fatalf("missing dependency error = %v", err)
		}
	}
}

func assertSecurityHeaders(t *testing.T, header http.Header) {
	t.Helper()
	if header.Get("Cache-Control") != "no-store" || header.Get("Pragma") != "no-cache" || header.Get("X-Content-Type-Options") != "nosniff" || header.Get("Referrer-Policy") != "no-referrer" {
		t.Fatalf("missing security headers: %#v", header)
	}
}

package apikeyhttp

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	candidateruntime "github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/runtime"
)

const testSubjectID = identity.SubjectID("sub_11111111111111111111111111111111")

type fixedSubjectResolver struct {
	id    identity.SubjectID
	err   error
	calls atomic.Int64
}

func (resolver *fixedSubjectResolver) ResolveSubject(context.Context) (identity.SubjectID, error) {
	resolver.calls.Add(1)
	return resolver.id, resolver.err
}

func newTestBoundary(t *testing.T) (*Handler, *memoryKeyRepository, *fixedSubjectResolver) {
	t.Helper()
	repository := &memoryKeyRepository{keys: make(map[identity.KeyID]identity.APIKey)}
	service, err := identity.NewAPIKeyService(repository)
	if err != nil {
		t.Fatal(err)
	}
	resolver := &fixedSubjectResolver{id: testSubjectID}
	handler, err := NewHandler(resolver, service)
	if err != nil {
		t.Fatal(err)
	}
	return handler, repository, resolver
}

func TestCreateReturnsPlaintextOnceWhileListAndRevokeNeverDo(t *testing.T) {
	handler, _, _ := newTestBoundary(t)
	create := apiRequest(http.MethodPost, CollectionPath, `{"scopes":["chat:completions"],"model_allowlist":["openai/test"],"max_request_cost_micro_usd":5}`)
	create.Header.Set("X-Subject-ID", "sub_99999999999999999999999999999999")
	create.Header.Set("X-User-ID", "forged")
	createdResponse := httptest.NewRecorder()
	handler.ServeHTTP(createdResponse, create)
	if createdResponse.Code != http.StatusCreated {
		t.Fatalf("create = %d %q", createdResponse.Code, createdResponse.Body.String())
	}
	var created struct {
		ID        identity.KeyID `json:"id"`
		Plaintext string         `json:"plaintext_key"`
	}
	if err := json.Unmarshal(createdResponse.Body.Bytes(), &created); err != nil || created.ID == "" || created.Plaintext == "" {
		t.Fatalf("decode create response: value=%+v error=%v", created, err)
	}
	if strings.Contains(createdResponse.Body.String(), "forged") || strings.Contains(createdResponse.Body.String(), "999999") {
		t.Fatal("create response trusted a forged identity header")
	}

	listResponse := httptest.NewRecorder()
	handler.ServeHTTP(listResponse, apiRequest(http.MethodGet, CollectionPath, ""))
	if listResponse.Code != http.StatusOK || strings.Contains(listResponse.Body.String(), created.Plaintext) || strings.Contains(listResponse.Body.String(), "plaintext") || strings.Contains(listResponse.Body.String(), "digest") {
		t.Fatalf("unsafe list response = %d %q", listResponse.Code, listResponse.Body.String())
	}

	revokeResponse := httptest.NewRecorder()
	handler.ServeHTTP(revokeResponse, apiRequest(http.MethodDelete, keyPathPrefix+string(created.ID), ""))
	if revokeResponse.Code != http.StatusOK || strings.Contains(revokeResponse.Body.String(), created.Plaintext) || strings.Contains(revokeResponse.Body.String(), "plaintext") || strings.Contains(revokeResponse.Body.String(), "digest") {
		t.Fatalf("unsafe revoke response = %d %q", revokeResponse.Code, revokeResponse.Body.String())
	}
	assertSecurityHeaders(t, createdResponse.Header())
	assertSecurityHeaders(t, listResponse.Header())
	assertSecurityHeaders(t, revokeResponse.Header())
}

func TestForgedHeadersCannotOverrideTrustedSubject(t *testing.T) {
	handler, repository, resolver := newTestBoundary(t)
	created := createKeyThroughHandler(t, handler)
	foreignID := identity.SubjectID("sub_99999999999999999999999999999999")
	repository.mu.Lock()
	stored := repository.keys[created]
	stored.SubjectID = foreignID
	repository.keys[created] = stored
	repository.mu.Unlock()

	request := apiRequest(http.MethodDelete, keyPathPrefix+string(created), "")
	request.Header.Set("X-Subject-ID", string(foreignID))
	request.Header.Set("X-User-ID", string(foreignID))
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusNotFound || resolver.calls.Load() == 0 {
		t.Fatalf("forged-owner revoke = %d %q", response.Code, response.Body.String())
	}
}

func TestConcurrentRevokeIsIdempotentAndSecretFree(t *testing.T) {
	handler, _, _ := newTestBoundary(t)
	keyID := createKeyThroughHandler(t, handler)
	const attempts = 16
	responses := make(chan string, attempts)
	statuses := make(chan int, attempts)
	var group sync.WaitGroup
	for index := 0; index < attempts; index++ {
		group.Add(1)
		go func() {
			defer group.Done()
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, apiRequest(http.MethodDelete, keyPathPrefix+string(keyID), ""))
			statuses <- response.Code
			responses <- response.Body.String()
		}()
	}
	group.Wait()
	close(statuses)
	close(responses)
	for status := range statuses {
		if status != http.StatusOK {
			t.Fatalf("concurrent revoke status = %d", status)
		}
	}
	first := ""
	for body := range responses {
		if strings.Contains(body, "plaintext") || strings.Contains(body, "digest") {
			t.Fatal("concurrent revoke leaked credential material")
		}
		if first == "" {
			first = body
		} else if body != first {
			t.Fatalf("idempotent revoke responses differ: %q / %q", first, body)
		}
	}
}

func TestStrictPathsMethodsAndBodiesFailBeforeDependencies(t *testing.T) {
	handler, _, resolver := newTestBoundary(t)
	tests := []struct {
		method, path, body, contentType string
		status                          int
	}{
		{http.MethodPost, CollectionPath + "/", `{}`, "application/json", http.StatusNotFound},
		{http.MethodPost, "/v1/api-keys", `{}`, "application/json", http.StatusNotFound},
		{http.MethodPost, "/v1/keys%2Fextra", `{}`, "application/json", http.StatusNotFound},
		{http.MethodPut, CollectionPath, `{}`, "application/json", http.StatusMethodNotAllowed},
		{http.MethodPost, CollectionPath + "?page=1", `{}`, "application/json", http.StatusBadRequest},
		{http.MethodGet, CollectionPath, `{}`, "application/json", http.StatusBadRequest},
		{http.MethodDelete, keyPathPrefix + "bad", "", "", http.StatusNotFound},
		{http.MethodPost, CollectionPath, `{}`, "text/plain", http.StatusBadRequest},
		{http.MethodPost, CollectionPath, `{}`, "", http.StatusBadRequest},
		{http.MethodPost, CollectionPath, `{"scopes":[],"unknown":true}`, "application/json", http.StatusBadRequest},
		{http.MethodPost, CollectionPath, `{"scopes":["a"],"scopes":["b"]}`, "application/json", http.StatusBadRequest},
		{http.MethodPost, CollectionPath, strings.Repeat(" ", int(maxRequestBodyBytes)+1), "application/json", http.StatusBadRequest},
	}
	for _, test := range tests {
		before := resolver.calls.Load()
		request := apiRequest(test.method, test.path, test.body)
		request.Header.Del("Content-Type")
		if test.contentType != "" {
			request.Header.Set("Content-Type", test.contentType)
		}
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		if response.Code != test.status {
			t.Errorf("%s %s = %d %q, want %d", test.method, test.path, response.Code, response.Body.String(), test.status)
		}
		if test.status == http.StatusNotFound || test.status == http.StatusMethodNotAllowed {
			if resolver.calls.Load() != before {
				t.Errorf("dependency called for rejected route %s %s", test.method, test.path)
			}
		}
	}
}

func TestAuthAndServiceErrorsAreStableAndRedacted(t *testing.T) {
	tests := []struct {
		name       string
		resolver   *fixedSubjectResolver
		manager    APIKeyManager
		wantStatus int
		wantBody   string
	}{
		{"auth failure", &fixedSubjectResolver{err: errors.New("cookie=secret")}, &failingManager{}, http.StatusUnauthorized, `{"error":{"code":"unauthorized","message":"Unauthorized"}}` + "\n"},
		{"service failure", &fixedSubjectResolver{id: testSubjectID}, &failingManager{err: errors.New("postgres://secret")}, http.StatusServiceUnavailable, `{"error":{"code":"service_unavailable","message":"Service unavailable"}}` + "\n"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			handler, err := NewHandler(test.resolver, test.manager)
			if err != nil {
				t.Fatal(err)
			}
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, apiRequest(http.MethodGet, CollectionPath, ""))
			if response.Code != test.wantStatus || response.Body.String() != test.wantBody {
				t.Fatalf("response = %d %q", response.Code, response.Body.String())
			}
			if strings.Contains(response.Body.String(), "secret") || strings.Contains(response.Body.String(), "postgres") || strings.Contains(response.Body.String(), string(testSubjectID)) {
				t.Fatal("error response leaked internal authority")
			}
		})
	}
}

func TestDefaultRuntimeDoesNotMountAPIKeyManagement(t *testing.T) {
	config := candidateruntime.Config{CandidateID: "candidate-test", Track: "R", ListenAddr: "127.0.0.1:8181", Origin: "http://127.0.0.1:8181"}
	handler := candidateruntime.NewHandler(config, candidateruntime.Build{})
	for _, method := range []string{http.MethodGet, http.MethodPost, http.MethodDelete} {
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, apiRequest(method, CollectionPath, `{}`))
		if response.Code != http.StatusNotFound {
			t.Fatalf("default runtime %s = %d, want 404", method, response.Code)
		}
	}
}

func apiRequest(method, path, body string) *http.Request {
	var reader io.Reader
	if body != "" {
		reader = strings.NewReader(body)
	}
	request := httptest.NewRequest(method, path, reader)
	request.Header.Set("Content-Type", "application/json")
	return request
}

func createKeyThroughHandler(t *testing.T, handler http.Handler) identity.KeyID {
	t.Helper()
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, apiRequest(http.MethodPost, CollectionPath, `{"all_scopes":true}`))
	if response.Code != http.StatusCreated {
		t.Fatalf("create = %d %q", response.Code, response.Body.String())
	}
	var created struct {
		ID identity.KeyID `json:"id"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &created); err != nil || created.ID == "" {
		t.Fatalf("decode create response: %+v %v", created, err)
	}
	return created.ID
}

func assertSecurityHeaders(t *testing.T, header http.Header) {
	t.Helper()
	for name, want := range map[string]string{
		"Cache-Control": "no-store", "Pragma": "no-cache",
		"X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
	} {
		if got := header.Get(name); got != want {
			t.Errorf("%s = %q, want %q", name, got, want)
		}
	}
}

type memoryKeyRepository struct {
	mu   sync.Mutex
	keys map[identity.KeyID]identity.APIKey
}

func (repository *memoryKeyRepository) Create(_ context.Context, key identity.APIKey) error {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	repository.keys[key.ID] = key
	return nil
}

func (repository *memoryKeyRepository) ListBySubject(_ context.Context, subjectID identity.SubjectID) ([]identity.APIKey, error) {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	result := make([]identity.APIKey, 0)
	for _, key := range repository.keys {
		if key.SubjectID == subjectID {
			result = append(result, key)
		}
	}
	return result, nil
}

func (repository *memoryKeyRepository) FindByID(_ context.Context, keyID identity.KeyID) (identity.APIKey, error) {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	key, ok := repository.keys[keyID]
	if !ok {
		return identity.APIKey{}, identity.ErrRepositoryNotFound
	}
	return key, nil
}

func (repository *memoryKeyRepository) FindBySubjectAndID(_ context.Context, subjectID identity.SubjectID, keyID identity.KeyID) (identity.APIKey, error) {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	key, ok := repository.keys[keyID]
	if !ok || key.SubjectID != subjectID {
		return identity.APIKey{}, identity.ErrRepositoryNotFound
	}
	return key, nil
}

func (repository *memoryKeyRepository) RevokeBySubjectAndID(_ context.Context, subjectID identity.SubjectID, keyID identity.KeyID, now time.Time) (identity.APIKey, error) {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	key, ok := repository.keys[keyID]
	if !ok || key.SubjectID != subjectID {
		return identity.APIKey{}, identity.ErrRepositoryNotFound
	}
	if key.Status == identity.KeyActive {
		key.Status = identity.KeyRevoked
		value := now.UTC()
		key.RevokedAt = &value
		repository.keys[keyID] = key
	}
	return key, nil
}

type failingManager struct{ err error }

func (manager *failingManager) Create(context.Context, identity.SubjectID, identity.AccessPolicy) (identity.CreatedAPIKey, error) {
	return identity.CreatedAPIKey{}, manager.err
}
func (manager *failingManager) List(context.Context, identity.SubjectID) ([]identity.APIKeySummary, error) {
	return nil, manager.err
}
func (manager *failingManager) Revoke(context.Context, identity.SubjectID, identity.KeyID) (identity.APIKeySummary, error) {
	return identity.APIKeySummary{}, manager.err
}

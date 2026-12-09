package accountregistration

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	candidateruntime "github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/runtime"
)

const (
	testCredential     = "invite_once_31313131313131313131313131313131"
	testIdempotencyKey = "register-8181818181818181"
)

type recordingRegistrar struct {
	mu      sync.Mutex
	request RegistrationRequest
	summary identity.SubjectSummary
	err     error
	calls   atomic.Int64
}

func (registrar *recordingRegistrar) Register(_ context.Context, request RegistrationRequest) (identity.SubjectSummary, error) {
	registrar.mu.Lock()
	registrar.request = request
	registrar.mu.Unlock()
	registrar.calls.Add(1)
	return registrar.summary, registrar.err
}

type idempotentRegistrar struct {
	mu      sync.Mutex
	results map[string]identity.SubjectSummary
	summary identity.SubjectSummary
}

func (registrar *idempotentRegistrar) Register(_ context.Context, request RegistrationRequest) (identity.SubjectSummary, error) {
	registrar.mu.Lock()
	defer registrar.mu.Unlock()
	if summary, exists := registrar.results[request.IdempotencyKey]; exists {
		return summary, nil
	}
	registrar.results[request.IdempotencyKey] = registrar.summary
	return registrar.summary, nil
}

func testSummary(t *testing.T) identity.SubjectSummary {
	t.Helper()
	id, err := identity.ParseSubjectID("sub_81818181818181818181818181818181")
	if err != nil {
		t.Fatal(err)
	}
	return identity.SubjectSummary{
		ID: id, Status: identity.SubjectActive, CreatedAt: time.Date(2026, 9, 22, 5, 30, 0, 0, time.FixedZone("test", 8*60*60)),
	}
}

func testHandler(t *testing.T, registrar AccountRegistrar) http.Handler {
	t.Helper()
	handler, err := NewHandler(registrar)
	if err != nil {
		t.Fatal(err)
	}
	return handler
}

func request(method, path, body string) *http.Request {
	current := httptest.NewRequest(method, path, strings.NewReader(body))
	current.Header.Set("Content-Type", "application/json")
	current.Header.Set("Authorization", "Registration "+testCredential)
	current.Header.Set("Idempotency-Key", testIdempotencyKey)
	return current
}

func TestRegistrationReturnsOnlyStablePIIFreeSummary(t *testing.T) {
	registrar := &recordingRegistrar{summary: testSummary(t)}
	handler := testHandler(t, registrar)

	for attempt := 0; attempt < 2; attempt++ {
		current := request(http.MethodPost, Path, `{"version":"v1"}`)
		current.Header.Set("X-Subject-ID", "sub_99999999999999999999999999999999")
		current.Header.Set("X-User-ID", "forged-user")
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, current)

		want := "{\"object\":\"wheelrouter.account-registration.v1\",\"id\":\"sub_81818181818181818181818181818181\",\"status\":\"active\",\"created_at\":\"2026-09-21T21:30:00Z\"}\n"
		if response.Code != http.StatusCreated || response.Body.String() != want {
			t.Fatalf("response = %d %q", response.Code, response.Body.String())
		}
		assertSecurityHeaders(t, response.Header())
		if strings.Contains(response.Body.String(), testCredential) || strings.Contains(response.Body.String(), testIdempotencyKey) || strings.Contains(response.Body.String(), "forged") {
			t.Fatal("response leaked registration authority")
		}
	}
	registrar.mu.Lock()
	got := registrar.request
	registrar.mu.Unlock()
	if got != (RegistrationRequest{Credential: testCredential, IdempotencyKey: testIdempotencyKey, Version: "v1"}) {
		t.Fatalf("registrar request = %#v", got)
	}
	if registrar.calls.Load() != 2 {
		t.Fatalf("registrar calls = %d", registrar.calls.Load())
	}
}

func TestRegistrationAcceptsEmptyAndMinimalBodies(t *testing.T) {
	for _, body := range []string{"", "  \n", `{}`, `{"version":"v1"}`} {
		t.Run(body, func(t *testing.T) {
			registrar := &recordingRegistrar{summary: testSummary(t)}
			response := httptest.NewRecorder()
			testHandler(t, registrar).ServeHTTP(response, request(http.MethodPost, Path, body))
			if response.Code != http.StatusCreated || registrar.calls.Load() != 1 {
				t.Fatalf("response = %d, calls = %d, body = %q", response.Code, registrar.calls.Load(), response.Body.String())
			}
		})
	}
}

func TestRegistrationRejectsUnknownPathAndMethodBeforeDependencies(t *testing.T) {
	cases := []struct {
		method string
		path   string
		status int
	}{
		{http.MethodPost, Path + "/", http.StatusNotFound},
		{http.MethodPost, "/v1/accounts%2Fregister", http.StatusNotFound},
		{http.MethodPost, "/api/v1/accounts/register", http.StatusNotFound},
		{http.MethodGet, Path, http.StatusMethodNotAllowed},
		{http.MethodPut, Path, http.StatusMethodNotAllowed},
	}
	for _, current := range cases {
		registrar := &recordingRegistrar{summary: testSummary(t)}
		response := httptest.NewRecorder()
		testHandler(t, registrar).ServeHTTP(response, request(current.method, current.path, ""))
		if response.Code != current.status || registrar.calls.Load() != 0 {
			t.Fatalf("%s %s = %d, calls = %d", current.method, current.path, response.Code, registrar.calls.Load())
		}
		assertSecurityHeaders(t, response.Header())
	}
}

func TestRegistrationRejectsForgedIdentityAndMalformedAuthorityUniformly(t *testing.T) {
	tests := []struct {
		name        string
		authority   []string
		idempotency []string
	}{
		{name: "missing credential", idempotency: []string{testIdempotencyKey}},
		{name: "bearer is not registration", authority: []string{"Bearer " + testCredential}, idempotency: []string{testIdempotencyKey}},
		{name: "empty registration credential", authority: []string{"Registration "}, idempotency: []string{testIdempotencyKey}},
		{name: "credential whitespace", authority: []string{"Registration secret value"}, idempotency: []string{testIdempotencyKey}},
		{name: "repeated credential", authority: []string{"Registration a", "Registration b"}, idempotency: []string{testIdempotencyKey}},
		{name: "missing idempotency", authority: []string{"Registration " + testCredential}},
		{name: "blank idempotency", authority: []string{"Registration " + testCredential}, idempotency: []string{" "}},
		{name: "repeated idempotency", authority: []string{"Registration " + testCredential}, idempotency: []string{"a", "b"}},
	}
	for _, current := range tests {
		t.Run(current.name, func(t *testing.T) {
			registrar := &recordingRegistrar{summary: testSummary(t)}
			currentRequest := httptest.NewRequest(http.MethodPost, Path, nil)
			currentRequest.Header.Set("Content-Type", "application/json")
			currentRequest.Header.Set("X-Subject-ID", "sub_99999999999999999999999999999999")
			currentRequest.Header.Set("X-User-ID", "forged-user")
			for _, value := range current.authority {
				currentRequest.Header.Add("Authorization", value)
			}
			for _, value := range current.idempotency {
				currentRequest.Header.Add("Idempotency-Key", value)
			}
			response := httptest.NewRecorder()
			testHandler(t, registrar).ServeHTTP(response, currentRequest)
			want := "{\"error\":{\"code\":\"registration_failed\",\"message\":\"Registration failed\"}}\n"
			if response.Code != http.StatusUnauthorized || response.Body.String() != want || registrar.calls.Load() != 0 {
				t.Fatalf("response = %d %q, calls = %d", response.Code, response.Body.String(), registrar.calls.Load())
			}
			if strings.Contains(response.Body.String(), "forged") || strings.Contains(response.Body.String(), "secret") {
				t.Fatal("failure leaked client-controlled authority")
			}
		})
	}
}

func TestRegistrationRejectsInvalidContentAndJSONBeforeRegistrar(t *testing.T) {
	tests := []struct {
		name        string
		contentType []string
		body        string
		status      int
	}{
		{"missing content type", nil, `{}`, http.StatusUnsupportedMediaType},
		{"wrong media type", []string{"text/plain"}, `{}`, http.StatusUnsupportedMediaType},
		{"wrong charset", []string{"application/json; charset=iso-8859-1"}, `{}`, http.StatusUnsupportedMediaType},
		{"unknown parameter", []string{"application/json; profile=x"}, `{}`, http.StatusUnsupportedMediaType},
		{"repeated content type", []string{"application/json", "application/json"}, `{}`, http.StatusUnsupportedMediaType},
		{"array", []string{"application/json"}, `[]`, http.StatusBadRequest},
		{"null", []string{"application/json"}, `null`, http.StatusBadRequest},
		{"unknown field", []string{"application/json"}, `{"email":"person@example.test"}`, http.StatusBadRequest},
		{"wrong version", []string{"application/json"}, `{"version":"v2"}`, http.StatusBadRequest},
		{"non-string version", []string{"application/json"}, `{"version":1}`, http.StatusBadRequest},
		{"duplicate version", []string{"application/json"}, `{"version":"v1","version":"v1"}`, http.StatusBadRequest},
		{"trailing json", []string{"application/json"}, `{} {}`, http.StatusBadRequest},
		{"too large", []string{"application/json"}, strings.Repeat(" ", int(maxRequestBodyBytes)+1), http.StatusRequestEntityTooLarge},
	}
	for _, current := range tests {
		t.Run(current.name, func(t *testing.T) {
			registrar := &recordingRegistrar{summary: testSummary(t)}
			currentRequest := httptest.NewRequest(http.MethodPost, Path, strings.NewReader(current.body))
			currentRequest.Header.Set("Authorization", "Registration "+testCredential)
			currentRequest.Header.Set("Idempotency-Key", testIdempotencyKey)
			for _, value := range current.contentType {
				currentRequest.Header.Add("Content-Type", value)
			}
			response := httptest.NewRecorder()
			testHandler(t, registrar).ServeHTTP(response, currentRequest)
			if response.Code != current.status || registrar.calls.Load() != 0 {
				t.Fatalf("response = %d %q, calls = %d", response.Code, response.Body.String(), registrar.calls.Load())
			}
			assertSecurityHeaders(t, response.Header())
		})
	}
}

func TestRegistrationFailureDoesNotLeakRegistrarErrorOrSecrets(t *testing.T) {
	registrar := &recordingRegistrar{
		summary: testSummary(t),
		err:     errors.New("credential=" + testCredential + " idempotency=" + testIdempotencyKey + " db=postgres://secret"),
	}
	response := httptest.NewRecorder()
	testHandler(t, registrar).ServeHTTP(response, request(http.MethodPost, Path, `{}`))
	want := "{\"error\":{\"code\":\"registration_failed\",\"message\":\"Registration failed\"}}\n"
	if response.Code != http.StatusUnauthorized || response.Body.String() != want {
		t.Fatalf("response = %d %q", response.Code, response.Body.String())
	}
	for _, secret := range []string{testCredential, testIdempotencyKey, "postgres", "secret"} {
		if strings.Contains(response.Body.String(), secret) {
			t.Fatalf("response leaked %q", secret)
		}
	}
}

func TestRegistrationRejectsInvalidRegistrarSummary(t *testing.T) {
	invalid := []identity.SubjectSummary{
		{},
		{ID: testSummary(t).ID, Status: "unknown", CreatedAt: time.Now()},
		{ID: testSummary(t).ID, Status: identity.SubjectActive, CreatedAt: time.Now(), DisabledAt: pointerTime(time.Now())},
		{ID: testSummary(t).ID, Status: identity.SubjectDisabled, CreatedAt: time.Now()},
	}
	for _, summary := range invalid {
		response := httptest.NewRecorder()
		testHandler(t, &recordingRegistrar{summary: summary}).ServeHTTP(response, request(http.MethodPost, Path, `{}`))
		if response.Code != http.StatusUnauthorized {
			t.Fatalf("summary %#v returned %d", summary, response.Code)
		}
	}
}

func TestConcurrentIdempotentReplayReturnsIdenticalCreatedResponse(t *testing.T) {
	registrar := &idempotentRegistrar{results: make(map[string]identity.SubjectSummary), summary: testSummary(t)}
	handler := testHandler(t, registrar)
	const callers = 32
	type result struct {
		status int
		body   string
	}
	results := make(chan result, callers)
	var wait sync.WaitGroup
	for index := 0; index < callers; index++ {
		wait.Add(1)
		go func() {
			defer wait.Done()
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request(http.MethodPost, Path, `{}`))
			results <- result{status: response.Code, body: response.Body.String()}
		}()
	}
	wait.Wait()
	close(results)
	var first result
	for current := range results {
		if first == (result{}) {
			first = current
		}
		if current.status != http.StatusCreated || current != first {
			t.Fatalf("non-stable replay: first=%#v current=%#v", first, current)
		}
	}
}

func TestRegistrationTypesCannotExposePIIOrCredentialFields(t *testing.T) {
	wantRequest := []string{"Credential", "IdempotencyKey", "Version"}
	requestType := reflect.TypeOf(RegistrationRequest{})
	for index, name := range wantRequest {
		if requestType.Field(index).Name != name {
			t.Fatalf("registration request fields changed: %v", requestType)
		}
	}
	wantResponse := []string{"Object", "ID", "Status", "CreatedAt", "DisabledAt"}
	responseType := reflect.TypeOf(subjectResponse{})
	for index, name := range wantResponse {
		if responseType.Field(index).Name != name {
			t.Fatalf("registration response fields changed: %v", responseType)
		}
	}
	if requestType.NumField() != len(wantRequest) || responseType.NumField() != len(wantResponse) {
		t.Fatal("registration boundary schema unexpectedly changed")
	}
}

func TestNewHandlerRejectsNilRegistrar(t *testing.T) {
	if _, err := NewHandler(nil); !errors.Is(err, ErrInvalidConfiguration) {
		t.Fatalf("error = %v", err)
	}
}

func TestDefaultRuntimeDoesNotMountRegistration(t *testing.T) {
	handler := candidateruntime.NewHandler(candidateruntime.Config{
		CandidateID: candidateruntime.CandidateID,
		Track:       candidateruntime.Track,
		ListenAddr:  "127.0.0.1:8092",
		Origin:      "http://127.0.0.1:8092",
	}, candidateruntime.Build{})
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request(http.MethodPost, Path, `{}`))
	if response.Code != http.StatusNotFound {
		t.Fatalf("default runtime registration status = %d", response.Code)
	}
}

func assertSecurityHeaders(t *testing.T, header http.Header) {
	t.Helper()
	if header.Get("Cache-Control") != "no-store" || header.Get("Pragma") != "no-cache" ||
		header.Get("X-Content-Type-Options") != "nosniff" || header.Get("Referrer-Policy") != "no-referrer" {
		t.Fatalf("security headers = %#v", header)
	}
}

func pointerTime(value time.Time) *time.Time {
	return &value
}

package accounthttp

import (
	"context"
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
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/runtime"
)

const (
	subjectA identity.SubjectID = "sub_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	subjectB identity.SubjectID = "sub_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
)

var (
	createdAt  = time.Date(2026, 9, 20, 8, 0, 0, 0, time.FixedZone("test", 8*60*60))
	disabledAt = time.Date(2026, 9, 22, 8, 30, 0, 0, time.UTC)
)

type fixedResolver struct {
	id    identity.SubjectID
	err   error
	calls atomic.Int64
}

func (resolver *fixedResolver) ResolveSubject(context.Context) (identity.SubjectID, error) {
	resolver.calls.Add(1)
	return resolver.id, resolver.err
}

type memoryRepository struct {
	mu       sync.Mutex
	subjects map[identity.SubjectID]identity.Subject
}

func newMemoryRepository(subjects ...identity.Subject) *memoryRepository {
	repository := &memoryRepository{subjects: make(map[identity.SubjectID]identity.Subject)}
	for _, subject := range subjects {
		repository.subjects[subject.ID] = subject
	}
	return repository
}

func (repository *memoryRepository) CreateSubject(_ context.Context, subject identity.Subject) error {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	repository.subjects[subject.ID] = subject
	return nil
}

func (repository *memoryRepository) FindSubjectByID(_ context.Context, id identity.SubjectID) (identity.Subject, error) {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	subject, ok := repository.subjects[id]
	if !ok {
		return identity.Subject{}, identity.ErrRepositoryNotFound
	}
	return clone(subject), nil
}

func (repository *memoryRepository) DisableSubjectByID(_ context.Context, id identity.SubjectID, _ time.Time) (identity.Subject, error) {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	subject, ok := repository.subjects[id]
	if !ok {
		return identity.Subject{}, identity.ErrRepositoryNotFound
	}
	if subject.Status == identity.SubjectActive {
		when := disabledAt
		subject.Status = identity.SubjectDisabled
		subject.DisabledAt = &when
		repository.subjects[id] = subject
	}
	return clone(subject), nil
}

func clone(subject identity.Subject) identity.Subject {
	if subject.DisabledAt != nil {
		value := *subject.DisabledAt
		subject.DisabledAt = &value
	}
	return subject
}

func activeSubject(id identity.SubjectID) identity.Subject {
	return identity.Subject{ID: id, Status: identity.SubjectActive, CreatedAt: createdAt}
}

func serviceHandler(t *testing.T, resolver SubjectResolver, repository *memoryRepository) *Handler {
	t.Helper()
	service, err := identity.NewSubjectService(repository)
	if err != nil {
		t.Fatal(err)
	}
	handler, err := NewHandler(resolver, service)
	if err != nil {
		t.Fatal(err)
	}
	return handler
}

func serve(handler http.Handler, method, target string, body io.Reader) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, target, body)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	return response
}

func TestGetAndDisableReturnSafeSummary(t *testing.T) {
	repository := newMemoryRepository(activeSubject(subjectA))
	handler := serviceHandler(t, &fixedResolver{id: subjectA}, repository)

	response := serve(handler, http.MethodGet, Path, nil)
	if response.Code != http.StatusOK {
		t.Fatalf("GET status = %d, body = %s", response.Code, response.Body.String())
	}
	wantGet := `{"object":"wheelrouter.account.v1","id":"sub_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"active","created_at":"2026-09-20T00:00:00Z"}` + "\n"
	if response.Body.String() != wantGet {
		t.Fatalf("GET body = %s", response.Body.String())
	}
	assertSecurityHeaders(t, response)

	response = serve(handler, http.MethodDelete, Path, nil)
	if response.Code != http.StatusOK {
		t.Fatalf("DELETE status = %d, body = %s", response.Code, response.Body.String())
	}
	wantDelete := `{"object":"wheelrouter.account.v1","id":"sub_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"disabled","created_at":"2026-09-20T00:00:00Z","disabled_at":"2026-09-22T08:30:00Z"}` + "\n"
	if response.Body.String() != wantDelete {
		t.Fatalf("DELETE body = %s", response.Body.String())
	}
	for _, forbidden := range []string{"email", "name", "token", "secret", "api_key"} {
		if strings.Contains(strings.ToLower(response.Body.String()), forbidden) {
			t.Fatalf("response leaks %q: %s", forbidden, response.Body.String())
		}
	}
	if retry := serve(handler, http.MethodDelete, Path, nil); retry.Code != http.StatusOK || retry.Body.String() != wantDelete {
		t.Fatalf("DELETE retry = %d %s", retry.Code, retry.Body.String())
	}
}

func TestForgedHeadersCannotSelectAnotherSubject(t *testing.T) {
	repository := newMemoryRepository(activeSubject(subjectA), activeSubject(subjectB))
	resolver := &fixedResolver{id: subjectA}
	handler := serviceHandler(t, resolver, repository)

	for _, method := range []string{http.MethodGet, http.MethodDelete} {
		request := httptest.NewRequest(method, Path, nil)
		request.Header.Set("X-Subject-ID", string(subjectB))
		request.Header.Set("X-User-ID", string(subjectB))
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		if response.Code != http.StatusOK || !strings.Contains(response.Body.String(), string(subjectA)) || strings.Contains(response.Body.String(), string(subjectB)) {
			t.Fatalf("%s forged-header response = %d %s", method, response.Code, response.Body.String())
		}
	}
	other, err := repository.FindSubjectByID(context.Background(), subjectB)
	if err != nil || other.Status != identity.SubjectActive {
		t.Fatalf("other subject mutated: %+v, %v", other, err)
	}

	before := resolver.calls.Load()
	response := serve(handler, http.MethodDelete, Path, strings.NewReader(`{"subject_id":"`+string(subjectB)+`"}`))
	if response.Code != http.StatusBadRequest || resolver.calls.Load() != before {
		t.Fatalf("body target was not rejected before auth: %d %s", response.Code, response.Body.String())
	}
}

func TestConcurrentDisableIsIdempotent(t *testing.T) {
	repository := newMemoryRepository(activeSubject(subjectA))
	handler := serviceHandler(t, &fixedResolver{id: subjectA}, repository)
	const workers = 32
	bodies := make(chan string, workers)
	errorsFound := make(chan string, workers)
	var group sync.WaitGroup
	for range workers {
		group.Add(1)
		go func() {
			defer group.Done()
			response := serve(handler, http.MethodDelete, Path, nil)
			if response.Code != http.StatusOK {
				errorsFound <- response.Body.String()
				return
			}
			bodies <- response.Body.String()
		}()
	}
	group.Wait()
	close(bodies)
	close(errorsFound)
	for message := range errorsFound {
		t.Fatalf("concurrent DELETE failed: %s", message)
	}
	var first string
	for body := range bodies {
		if first == "" {
			first = body
		}
		if body != first || !strings.Contains(body, disabledAt.Format(time.RFC3339)) {
			t.Fatalf("non-idempotent response: %s", body)
		}
	}
}

func TestStrictRouteMethodQueryAndBody(t *testing.T) {
	resolver := &fixedResolver{id: subjectA}
	handler := serviceHandler(t, resolver, newMemoryRepository(activeSubject(subjectA)))
	for _, path := range []string{"/v1/account/", "/api/v1/account", "/v1/account%2Fother"} {
		if response := serve(handler, http.MethodGet, path, nil); response.Code != http.StatusNotFound {
			t.Errorf("GET %s = %d", path, response.Code)
		}
	}
	for _, method := range []string{http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodHead} {
		response := serve(handler, method, Path, nil)
		if response.Code != http.StatusMethodNotAllowed || response.Header().Get("Allow") != "GET, DELETE" {
			t.Errorf("%s = %d, Allow = %q", method, response.Code, response.Header().Get("Allow"))
		}
	}
	for _, test := range []struct {
		target string
		body   string
		status int
	}{
		{Path + "?subject_id=" + string(subjectB), "", http.StatusBadRequest},
		{Path, `{}`, http.StatusBadRequest},
		{Path, " ", http.StatusBadRequest},
		{Path, strings.Repeat("x", int(maxRequestBodyBytes)+1), http.StatusRequestEntityTooLarge},
	} {
		before := resolver.calls.Load()
		var body io.Reader
		if test.body != "" {
			body = strings.NewReader(test.body)
		}
		response := serve(handler, http.MethodGet, test.target, body)
		if response.Code != test.status || resolver.calls.Load() != before {
			t.Errorf("GET %s body length %d = %d", test.target, len(test.body), response.Code)
		}
	}
}

type fixedManager struct {
	summary identity.SubjectSummary
	err     error
}

func (manager fixedManager) Get(context.Context, identity.SubjectID) (identity.SubjectSummary, error) {
	return manager.summary, manager.err
}

func (manager fixedManager) Disable(context.Context, identity.SubjectID) (identity.SubjectSummary, error) {
	return manager.summary, manager.err
}

func TestErrorsAreStableAndRedacted(t *testing.T) {
	valid := identity.SubjectSummary{ID: subjectA, Status: identity.SubjectActive, CreatedAt: createdAt}
	tests := []struct {
		name     string
		resolver SubjectResolver
		manager  SubjectManager
		status   int
		body     string
	}{
		{"resolver error", &fixedResolver{err: errors.New("bearer super-secret")}, fixedManager{summary: valid}, http.StatusUnauthorized, `{"error":{"code":"unauthorized","message":"Unauthorized"}}` + "\n"},
		{"invalid subject", &fixedResolver{id: "sub_header-controlled"}, fixedManager{summary: valid}, http.StatusUnauthorized, `{"error":{"code":"unauthorized","message":"Unauthorized"}}` + "\n"},
		{"missing account", &fixedResolver{id: subjectA}, fixedManager{err: identity.ErrUnauthorized}, http.StatusUnauthorized, `{"error":{"code":"unauthorized","message":"Unauthorized"}}` + "\n"},
		{"repository error", &fixedResolver{id: subjectA}, fixedManager{err: errors.New("postgres://admin:secret@private")}, http.StatusServiceUnavailable, `{"error":{"code":"service_unavailable","message":"Service unavailable"}}` + "\n"},
		{"cross subject result", &fixedResolver{id: subjectA}, fixedManager{summary: identity.SubjectSummary{ID: subjectB, Status: identity.SubjectActive, CreatedAt: createdAt}}, http.StatusServiceUnavailable, `{"error":{"code":"service_unavailable","message":"Service unavailable"}}` + "\n"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			handler, err := NewHandler(test.resolver, test.manager)
			if err != nil {
				t.Fatal(err)
			}
			response := serve(handler, http.MethodGet, Path, nil)
			if response.Code != test.status || response.Body.String() != test.body {
				t.Fatalf("response = %d %s", response.Code, response.Body.String())
			}
			if strings.Contains(response.Body.String(), "secret") || strings.Contains(response.Body.String(), string(subjectB)) {
				t.Fatalf("response leaked detail: %s", response.Body.String())
			}
			assertSecurityHeaders(t, response)
			if test.status == http.StatusUnauthorized && response.Header().Get("WWW-Authenticate") == "" {
				t.Fatal("missing authentication challenge")
			}
		})
	}
}

func TestConstructionAndDefaultRuntimeRemainClosed(t *testing.T) {
	if _, err := NewHandler(nil, fixedManager{}); !errors.Is(err, ErrInvalidConfiguration) {
		t.Fatalf("nil resolver error = %v", err)
	}
	if _, err := NewHandler(&fixedResolver{id: subjectA}, nil); !errors.Is(err, ErrInvalidConfiguration) {
		t.Fatalf("nil manager error = %v", err)
	}

	defaultHandler := runtime.NewHandler(runtime.Config{CandidateID: runtime.CandidateID, Track: runtime.Track}, runtime.Build{})
	for _, method := range []string{http.MethodGet, http.MethodDelete} {
		response := serve(defaultHandler, method, Path, nil)
		if response.Code != http.StatusNotFound {
			t.Fatalf("default runtime exposes %s %s: %d", method, Path, response.Code)
		}
	}
}

func assertSecurityHeaders(t *testing.T, response *httptest.ResponseRecorder) {
	t.Helper()
	for name, want := range map[string]string{
		"Cache-Control": "no-store", "Pragma": "no-cache", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
	} {
		if got := response.Header().Get(name); got != want {
			t.Errorf("%s = %q, want %q", name, got, want)
		}
	}
}

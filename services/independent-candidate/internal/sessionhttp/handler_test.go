package sessionhttp

import (
	"context"
	"crypto/sha256"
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

const (
	testSubjectID    = identity.SubjectID("sub_11111111111111111111111111111111")
	testKeyID        = identity.KeyID("key_11111111111111111111111111111111")
	testSessionID    = identity.SessionID("ses_11111111111111111111111111111111")
	testSessionToken = "token_1111111111111111111111111111111111111111"
)

type fixedCredentialAuthenticator struct {
	subjectID identity.SubjectID
	err       error
	calls     atomic.Int64
	seen      string
}

func (authenticator *fixedCredentialAuthenticator) Authenticate(_ context.Context, credential string, requirements identity.AuthenticationRequirements) (identity.AuthorizedAPIKey, error) {
	authenticator.calls.Add(1)
	authenticator.seen = credential
	if requirements.RequiredScope != identity.ScopeSessionCreate || requirements.Model != "" || requirements.EstimatedCostMicroUSD != 0 {
		return identity.AuthorizedAPIKey{}, errors.New("unexpected requirements")
	}
	return identity.AuthorizedAPIKey{ID: testKeyID, SubjectID: authenticator.subjectID}, authenticator.err
}

type fixedSessionResolver struct {
	authenticated identity.AuthenticatedSession
	err           error
	calls         atomic.Int64
}

func (resolver *fixedSessionResolver) ResolveSession(context.Context) (identity.AuthenticatedSession, error) {
	resolver.calls.Add(1)
	return resolver.authenticated, resolver.err
}

type recordingSessionManager struct {
	mu             sync.Mutex
	created        identity.CreatedSession
	err            error
	createSubject  identity.SubjectID
	revokeSubject  identity.SubjectID
	revokeSession  identity.SessionID
	revokeAllCount int
	createCalls    atomic.Int64
	revokeCalls    atomic.Int64
}

func (manager *recordingSessionManager) Create(_ context.Context, subjectID identity.SubjectID, expiresAt time.Time) (identity.CreatedSession, error) {
	manager.createCalls.Add(1)
	manager.mu.Lock()
	defer manager.mu.Unlock()
	manager.createSubject = subjectID
	manager.created.Session.ExpiresAt = expiresAt
	return manager.created, manager.err
}

func (manager *recordingSessionManager) Revoke(_ context.Context, subjectID identity.SubjectID, sessionID identity.SessionID) (identity.SessionSummary, error) {
	manager.revokeCalls.Add(1)
	manager.mu.Lock()
	defer manager.mu.Unlock()
	manager.revokeSubject = subjectID
	manager.revokeSession = sessionID
	return identity.SessionSummary{
		ID: sessionID, SubjectID: subjectID, Status: identity.SessionRevoked,
		CreatedAt: time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC),
		ExpiresAt: time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC),
		RevokedAt: func() *time.Time { value := time.Date(2026, 2, 1, 0, 0, 0, 0, time.UTC); return &value }(),
	}, manager.err
}

func (manager *recordingSessionManager) RevokeAll(_ context.Context, subjectID identity.SubjectID) error {
	manager.revokeCalls.Add(1)
	manager.mu.Lock()
	defer manager.mu.Unlock()
	manager.revokeSubject = subjectID
	manager.revokeAllCount++
	return manager.err
}

func newBoundary(t *testing.T) (*Handler, *fixedCredentialAuthenticator, *fixedSessionResolver, *recordingSessionManager) {
	t.Helper()
	credentials := &fixedCredentialAuthenticator{subjectID: testSubjectID}
	resolver := &fixedSessionResolver{authenticated: identity.AuthenticatedSession{SubjectID: testSubjectID, ID: testSessionID}}
	digest := sha256.Sum256([]byte(testSessionToken))
	manager := &recordingSessionManager{created: identity.CreatedSession{
		Session: identity.Session{
			ID: testSessionID, SubjectID: testSubjectID, Status: identity.SessionActive,
			Prefix: testSessionToken[:16], TokenDigest: digest,
			CreatedAt: time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC),
		},
		Plaintext: testSessionToken,
	}}
	handler, err := NewHandler(credentials, resolver, manager)
	if err != nil {
		t.Fatal(err)
	}
	handler.now = func() time.Time { return time.Date(2026, 9, 22, 0, 0, 0, 0, time.UTC) }
	return handler, credentials, resolver, manager
}

func TestCreateRejectsInconsistentSessionCredentialBeforeCookieOrSuccess(t *testing.T) {
	tests := []struct {
		name   string
		mutate func(*identity.CreatedSession)
	}{
		{
			name: "digest mismatch",
			mutate: func(created *identity.CreatedSession) {
				created.Session.TokenDigest = sha256.Sum256([]byte("different-valid-looking-token"))
			},
		},
		{
			name: "prefix mismatch",
			mutate: func(created *identity.CreatedSession) {
				created.Session.Prefix = "other_1111111111"
			},
		},
		{
			name: "plaintext mismatch",
			mutate: func(created *identity.CreatedSession) {
				created.Plaintext = "token_2222222222222222222222222222222222222222"
			},
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			handler, _, _, manager := newBoundary(t)
			test.mutate(&manager.created)
			request := requestWithBody(http.MethodPost, CollectionPath, nil)
			request.Header.Set("Authorization", "Bearer do-not-leak")
			response := httptest.NewRecorder()

			handler.ServeHTTP(response, request)

			assertStableError(t, response, http.StatusServiceUnavailable, `{"error":{"code":"service_unavailable","message":"Service unavailable"}}`+"\n")
			if values := response.Header().Values("Set-Cookie"); len(values) != 0 {
				t.Fatalf("inconsistent credential emitted Set-Cookie: %v", values)
			}
			if strings.Contains(response.Body.String(), manager.created.Plaintext) || strings.Contains(response.Body.String(), manager.created.Session.Prefix) {
				t.Fatal("inconsistent session credential leaked in response")
			}
		})
	}
}

func TestCreateUsesBearerProofAndIssuesHardenedHostCookie(t *testing.T) {
	handler, credentials, resolver, manager := newBoundary(t)
	request := requestWithBody(http.MethodPost, CollectionPath, nil)
	request.Header.Set("Authorization", "Bearer sk-wr_test-credential")
	request.Header.Set("X-Subject-ID", "sub_99999999999999999999999999999999")
	request.Header.Set("X-User-ID", "forged")
	response := httptest.NewRecorder()

	handler.ServeHTTP(response, request)

	if response.Code != http.StatusCreated {
		t.Fatalf("create = %d %q", response.Code, response.Body.String())
	}
	if credentials.seen != "sk-wr_test-credential" || manager.createSubject != testSubjectID {
		t.Fatalf("authentication seam = credential %q subject %q", credentials.seen, manager.createSubject)
	}
	if resolver.calls.Load() != 0 {
		t.Fatal("create unexpectedly trusted the browser session resolver")
	}
	if strings.Contains(response.Body.String(), testSessionToken) || strings.Contains(response.Body.String(), "forged") || strings.Contains(response.Body.String(), "999999") {
		t.Fatalf("create response leaked secret or forged authority: %q", response.Body.String())
	}
	cookies := response.Result().Cookies()
	if len(cookies) != 1 {
		t.Fatalf("cookies = %v", cookies)
	}
	cookie := cookies[0]
	if cookie.Name != CookieName || cookie.Value != testSessionToken || cookie.Path != "/" || !cookie.Secure || !cookie.HttpOnly || cookie.SameSite != http.SameSiteLaxMode || cookie.Domain != "" {
		t.Fatalf("unsafe session cookie = %#v", cookie)
	}
	assertSecurityHeaders(t, response.Header())
}

func TestDeleteCurrentAndAllUseOnlyTrustedSessionContext(t *testing.T) {
	for _, test := range []struct {
		name string
		path string
		all  bool
	}{
		{name: "current", path: CurrentPath},
		{name: "all", path: CollectionPath, all: true},
	} {
		t.Run(test.name, func(t *testing.T) {
			handler, credentials, resolver, manager := newBoundary(t)
			request := requestWithBody(http.MethodDelete, test.path, nil)
			request.Header.Set("X-Subject-ID", "sub_99999999999999999999999999999999")
			request.Header.Set("X-Session-ID", "ses_forged")
			response := httptest.NewRecorder()

			handler.ServeHTTP(response, request)

			if response.Code != http.StatusNoContent || response.Body.Len() != 0 {
				t.Fatalf("delete = %d %q", response.Code, response.Body.String())
			}
			if credentials.calls.Load() != 0 || resolver.calls.Load() != 1 || manager.revokeSubject != testSubjectID {
				t.Fatalf("wrong trusted authority: credentials=%d resolver=%d subject=%q", credentials.calls.Load(), resolver.calls.Load(), manager.revokeSubject)
			}
			if test.all {
				if manager.revokeAllCount != 1 || manager.revokeSession != "" {
					t.Fatalf("revoke all state = %#v", manager)
				}
			} else if manager.revokeSession != testSessionID || manager.revokeAllCount != 0 {
				t.Fatalf("revoke current state = %#v", manager)
			}
			cookies := response.Result().Cookies()
			if len(cookies) != 1 || cookies[0].Name != CookieName || cookies[0].Value != "" || cookies[0].MaxAge >= 0 || !cookies[0].Secure || !cookies[0].HttpOnly || cookies[0].SameSite != http.SameSiteLaxMode {
				t.Fatalf("expiry cookie = %#v", cookies)
			}
			assertSecurityHeaders(t, response.Header())
		})
	}
}

func TestStrictRoutesMethodsBodiesAndBearerFailBeforeServices(t *testing.T) {
	tests := []struct {
		name        string
		method      string
		path        string
		body        io.Reader
		contentType string
		authorize   []string
		status      int
	}{
		{name: "trailing slash", method: http.MethodPost, path: CollectionPath + "/", authorize: []string{"Bearer key"}, status: http.StatusNotFound},
		{name: "escaped slash", method: http.MethodPost, path: "/v1/sessions%2Fcurrent", authorize: []string{"Bearer key"}, status: http.StatusNotFound},
		{name: "wrong method collection", method: http.MethodGet, path: CollectionPath, status: http.StatusMethodNotAllowed},
		{name: "wrong method current", method: http.MethodPost, path: CurrentPath, status: http.StatusMethodNotAllowed},
		{name: "query", method: http.MethodPost, path: CollectionPath + "?owner=other", authorize: []string{"Bearer key"}, status: http.StatusBadRequest},
		{name: "body", method: http.MethodPost, path: CollectionPath, body: strings.NewReader(`{}`), authorize: []string{"Bearer key"}, status: http.StatusBadRequest},
		{name: "content type", method: http.MethodPost, path: CollectionPath, contentType: "application/json", authorize: []string{"Bearer key"}, status: http.StatusBadRequest},
		{name: "empty content type header", method: http.MethodPost, path: CollectionPath, contentType: " ", authorize: []string{"Bearer key"}, status: http.StatusBadRequest},
		{name: "missing bearer", method: http.MethodPost, path: CollectionPath, status: http.StatusUnauthorized},
		{name: "lowercase scheme", method: http.MethodPost, path: CollectionPath, authorize: []string{"bearer key"}, status: http.StatusUnauthorized},
		{name: "extra whitespace", method: http.MethodPost, path: CollectionPath, authorize: []string{"Bearer  key"}, status: http.StatusUnauthorized},
		{name: "merged bearer", method: http.MethodPost, path: CollectionPath, authorize: []string{"Bearer first,second"}, status: http.StatusUnauthorized},
		{name: "padding in middle", method: http.MethodPost, path: CollectionPath, authorize: []string{"Bearer first=second"}, status: http.StatusUnauthorized},
		{name: "duplicate bearer", method: http.MethodPost, path: CollectionPath, authorize: []string{"Bearer first", "Bearer second"}, status: http.StatusUnauthorized},
		{name: "delete body", method: http.MethodDelete, path: CurrentPath, body: strings.NewReader("x"), status: http.StatusBadRequest},
		{name: "delete query", method: http.MethodDelete, path: CollectionPath + "?all=true", status: http.StatusBadRequest},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			handler, credentials, resolver, manager := newBoundary(t)
			request := requestWithBody(test.method, test.path, test.body)
			if test.contentType != "" {
				request.Header.Set("Content-Type", test.contentType)
			}
			for _, value := range test.authorize {
				request.Header.Add("Authorization", value)
			}
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != test.status {
				t.Fatalf("response = %d %q, want %d", response.Code, response.Body.String(), test.status)
			}
			if manager.createCalls.Load() != 0 || manager.revokeCalls.Load() != 0 {
				t.Fatal("session service called for rejected request")
			}
			if test.status == http.StatusNotFound || test.status == http.StatusMethodNotAllowed || test.status == http.StatusBadRequest {
				if credentials.calls.Load() != 0 || resolver.calls.Load() != 0 {
					t.Fatal("authentication dependency called before request validation")
				}
			}
		})
	}
}

func TestErrorsAreStableAndRedacted(t *testing.T) {
	t.Run("credential rejection", func(t *testing.T) {
		credentials := &fixedCredentialAuthenticator{err: errors.New("api-key=secret")}
		resolver := &fixedSessionResolver{}
		manager := &recordingSessionManager{}
		handler, _ := NewHandler(credentials, resolver, manager)
		request := requestWithBody(http.MethodPost, CollectionPath, nil)
		request.Header.Set("Authorization", "Bearer do-not-leak")
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		assertStableError(t, response, http.StatusUnauthorized, `{"error":{"code":"unauthorized","message":"Unauthorized"}}`+"\n")
	})

	t.Run("session service failure", func(t *testing.T) {
		handler, _, _, manager := newBoundary(t)
		manager.err = errors.New("postgres://secret")
		request := requestWithBody(http.MethodPost, CollectionPath, nil)
		request.Header.Set("Authorization", "Bearer do-not-leak")
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		assertStableError(t, response, http.StatusServiceUnavailable, `{"error":{"code":"service_unavailable","message":"Service unavailable"}}`+"\n")
	})

	t.Run("resolver rejection", func(t *testing.T) {
		handler, _, resolver, _ := newBoundary(t)
		resolver.err = errors.New("cookie=secret")
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, requestWithBody(http.MethodDelete, CurrentPath, nil))
		assertStableError(t, response, http.StatusUnauthorized, `{"error":{"code":"unauthorized","message":"Unauthorized"}}`+"\n")
	})
}

func TestDefaultRuntimeDoesNotMountSessionRoutes(t *testing.T) {
	config := candidateruntime.Config{CandidateID: "candidate-test", Track: "R", ListenAddr: "127.0.0.1:8181", Origin: "http://127.0.0.1:8181"}
	handler := candidateruntime.NewHandler(config, candidateruntime.Build{})
	for _, test := range []struct{ method, path string }{
		{http.MethodPost, CollectionPath},
		{http.MethodDelete, CollectionPath},
		{http.MethodDelete, CurrentPath},
	} {
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, requestWithBody(test.method, test.path, nil))
		if response.Code != http.StatusNotFound {
			t.Fatalf("default runtime %s %s = %d, want 404", test.method, test.path, response.Code)
		}
	}
}

func TestNewHandlerRejectsMissingDependencies(t *testing.T) {
	credentials := &fixedCredentialAuthenticator{}
	resolver := &fixedSessionResolver{}
	manager := &recordingSessionManager{}
	for _, dependencies := range []struct {
		credentials CredentialAuthenticator
		resolver    SubjectResolver
		manager     SessionManager
	}{
		{nil, resolver, manager},
		{credentials, nil, manager},
		{credentials, resolver, nil},
	} {
		if _, err := NewHandler(dependencies.credentials, dependencies.resolver, dependencies.manager); !errors.Is(err, ErrInvalidConfiguration) {
			t.Fatalf("NewHandler error = %v", err)
		}
	}
}

func requestWithBody(method, path string, body io.Reader) *http.Request {
	return httptest.NewRequest(method, path, body)
}

func assertStableError(t *testing.T, response *httptest.ResponseRecorder, status int, body string) {
	t.Helper()
	if response.Code != status || response.Body.String() != body {
		t.Fatalf("response = %d %q", response.Code, response.Body.String())
	}
	if strings.Contains(response.Body.String(), "secret") || strings.Contains(response.Body.String(), "do-not-leak") || strings.Contains(response.Body.String(), "postgres") {
		t.Fatal("response leaked credential or dependency details")
	}
	assertSecurityHeaders(t, response.Header())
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

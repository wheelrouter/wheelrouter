package productruntime

import (
	"context"
	"crypto/sha256"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/accounthttp"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/accountregistration"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/apikeyhttp"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/runtime"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/sessionauth"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/sessionhttp"
)

const (
	testSessionCookie = "wrs_ses_11111111111111111111111111111111_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_"
	testBrowserOrigin = "https://console.wheelrouter.example"
)

func TestNewHandlerFailsClosedWithoutEveryProductDependency(t *testing.T) {
	valid := testDependencies(t)
	tests := []struct {
		name   string
		mutate func(*Dependencies)
	}{
		{name: "registrar", mutate: func(value *Dependencies) { value.Registrar = nil }},
		{name: "subject manager", mutate: func(value *Dependencies) { value.SubjectManager = nil }},
		{name: "API key manager", mutate: func(value *Dependencies) { value.APIKeyManager = nil }},
		{name: "session credentials", mutate: func(value *Dependencies) { value.SessionCredentials = nil }},
		{name: "session authenticator", mutate: func(value *Dependencies) { value.SessionAuthenticator = nil }},
		{name: "session manager", mutate: func(value *Dependencies) { value.SessionManager = nil }},
		{name: "session request policy", mutate: func(value *Dependencies) { value.SessionRequestPolicy = sessionauth.RequestPolicy{} }},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			dependencies := valid
			test.mutate(&dependencies)
			handler, err := NewHandler(testConfig(), testBuild(), dependencies)
			if handler != nil || !errors.Is(err, ErrInvalidConfiguration) {
				t.Fatalf("expected nil fail-closed handler and stable error, got handler=%v err=%v", handler, err)
			}
		})
	}
}

func TestProductHandlerMountsExactCanonicalRoutes(t *testing.T) {
	dependencies := testDependencies(t)
	handler, err := NewHandler(testConfig(), testBuild(), dependencies)
	if err != nil {
		t.Fatalf("NewHandler() error = %v", err)
	}

	keyID := dependencies.APIKeyManager.(*fakeKeyManager).keyID
	tests := []struct {
		name       string
		method     string
		path       string
		body       string
		headers    map[string]string
		cookie     bool
		wantStatus int
		wantAllow  string
	}{
		{name: "health", method: http.MethodGet, path: "/healthz", wantStatus: http.StatusOK},
		{name: "ready", method: http.MethodGet, path: "/readyz", wantStatus: http.StatusOK},
		{name: "version", method: http.MethodGet, path: "/version", wantStatus: http.StatusOK},
		{name: "registration", method: http.MethodPost, path: accountregistration.Path, body: `{"version":"v1"}`, headers: map[string]string{"Authorization": "Registration test-credential", "Idempotency-Key": "test-idempotency", "Content-Type": "application/json"}, wantStatus: http.StatusCreated},
		{name: "account get", method: http.MethodGet, path: accounthttp.Path, cookie: true, wantStatus: http.StatusOK},
		{name: "account delete", method: http.MethodDelete, path: accounthttp.Path, cookie: true, wantStatus: http.StatusOK},
		{name: "key list", method: http.MethodGet, path: apikeyhttp.CollectionPath, cookie: true, wantStatus: http.StatusOK},
		{name: "key create", method: http.MethodPost, path: apikeyhttp.CollectionPath, body: `{"all_scopes":true}`, headers: map[string]string{"Content-Type": "application/json"}, cookie: true, wantStatus: http.StatusCreated},
		{name: "key revoke", method: http.MethodDelete, path: apikeyhttp.CollectionPath + "/" + string(keyID), cookie: true, wantStatus: http.StatusOK},
		{name: "session create", method: http.MethodPost, path: sessionhttp.CollectionPath, headers: map[string]string{"Authorization": "Bearer wrr_test-session-credential"}, wantStatus: http.StatusCreated},
		{name: "session revoke all", method: http.MethodDelete, path: sessionhttp.CollectionPath, cookie: true, wantStatus: http.StatusNoContent},
		{name: "session revoke current", method: http.MethodDelete, path: sessionhttp.CurrentPath, cookie: true, wantStatus: http.StatusNoContent},
		{name: "health method", method: http.MethodPost, path: "/healthz", wantStatus: http.StatusMethodNotAllowed, wantAllow: "GET, HEAD"},
		{name: "registration method", method: http.MethodGet, path: accountregistration.Path, wantStatus: http.StatusMethodNotAllowed, wantAllow: http.MethodPost},
		{name: "account method", method: http.MethodPost, path: accounthttp.Path, wantStatus: http.StatusMethodNotAllowed, wantAllow: "GET, DELETE"},
		{name: "keys method", method: http.MethodPut, path: apikeyhttp.CollectionPath, wantStatus: http.StatusMethodNotAllowed, wantAllow: "GET, POST"},
		{name: "key item method", method: http.MethodGet, path: apikeyhttp.CollectionPath + "/" + string(keyID), wantStatus: http.StatusMethodNotAllowed, wantAllow: http.MethodDelete},
		{name: "session collection method", method: http.MethodGet, path: sessionhttp.CollectionPath, wantStatus: http.StatusMethodNotAllowed, wantAllow: "POST, DELETE"},
		{name: "session current method", method: http.MethodPost, path: sessionhttp.CurrentPath, wantStatus: http.StatusMethodNotAllowed, wantAllow: http.MethodDelete},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			var body io.Reader
			if test.body != "" {
				body = strings.NewReader(test.body)
			}
			request := httptest.NewRequest(test.method, test.path, body)
			for name, value := range test.headers {
				request.Header.Set(name, value)
			}
			if test.cookie {
				request.Header.Set("Cookie", sessionhttp.CookieName+"="+testSessionCookie+"; analytics=discarded")
				if test.method != http.MethodGet && test.method != http.MethodHead && test.method != http.MethodOptions {
					request.Header.Set("Origin", testBrowserOrigin)
					request.Header.Set("Sec-Fetch-Site", "same-origin")
				}
			}
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != test.wantStatus {
				t.Fatalf("status = %d, want %d; body=%s", response.Code, test.wantStatus, response.Body.String())
			}
			if got := response.Header().Get("Allow"); got != test.wantAllow {
				t.Fatalf("Allow = %q, want %q", got, test.wantAllow)
			}
			if test.name == "session create" {
				manager := dependencies.SessionManager.(*fakeSessionManager)
				authenticator := dependencies.SessionCredentials.(*fakeSessionCredentials)
				if manager.createdSubject != authenticator.subjectID || manager.createdExpires.IsZero() || !strings.Contains(response.Body.String(), string(manager.sessionID)) {
					t.Fatalf("session create fixture lost subject/id/expiry control: subject=%q id=%q expires=%v body=%s", manager.createdSubject, manager.sessionID, manager.createdExpires, response.Body.String())
				}
				cookies := response.Result().Cookies()
				if len(cookies) != 1 || !cookies[0].Expires.Equal(manager.createdExpires.Truncate(time.Second)) {
					t.Fatalf("session cookie expiry=%v, want %v", cookies, manager.createdExpires)
				}
			}
		})
	}
}

func TestCookieAuthenticatedWritesRequireConfiguredSameOriginEvidence(t *testing.T) {
	routes := []struct{ method, path, body string }{
		{method: http.MethodDelete, path: accounthttp.Path},
		{method: http.MethodPost, path: apikeyhttp.CollectionPath, body: `{"all_scopes":true}`},
		{method: http.MethodDelete, path: sessionhttp.CollectionPath},
		{method: http.MethodDelete, path: sessionhttp.CurrentPath},
	}
	for _, route := range routes {
		for _, evidence := range []struct {
			name, origin, fetchSite string
		}{
			{name: "missing"},
			{name: "cross site", origin: "https://attacker.example", fetchSite: "cross-site"},
		} {
			t.Run(route.method+" "+route.path+" "+evidence.name, func(t *testing.T) {
				dependencies := testDependencies(t)
				handler, err := NewHandler(testConfig(), testBuild(), dependencies)
				if err != nil {
					t.Fatal(err)
				}
				request := httptest.NewRequest(route.method, route.path, strings.NewReader(route.body))
				request.Header.Set("Cookie", sessionhttp.CookieName+"="+testSessionCookie)
				if route.body != "" {
					request.Header.Set("Content-Type", "application/json")
				}
				if evidence.origin != "" {
					request.Header.Set("Origin", evidence.origin)
				}
				if evidence.fetchSite != "" {
					request.Header.Set("Sec-Fetch-Site", evidence.fetchSite)
				}
				response := httptest.NewRecorder()

				handler.ServeHTTP(response, request)

				if response.Code != http.StatusForbidden || !strings.Contains(response.Body.String(), `"code":"forbidden"`) {
					t.Fatalf("status=%d body=%q, want redacted 403", response.Code, response.Body.String())
				}
				if calls := dependencies.SessionAuthenticator.(*fakeSessionAuthenticator).calls; calls != 0 {
					t.Fatalf("session authenticator calls=%d, want 0", calls)
				}
			})
		}
	}
}

func TestProtectedRoutesDeriveOwnerFromCookieSessionContext(t *testing.T) {
	dependencies := testDependencies(t)
	handler, err := NewHandler(testConfig(), testBuild(), dependencies)
	if err != nil {
		t.Fatalf("NewHandler() error = %v", err)
	}
	request := httptest.NewRequest(http.MethodGet, accounthttp.Path, nil)
	request.Header.Set("Cookie", "analytics=discarded; "+sessionhttp.CookieName+"="+testSessionCookie)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", response.Code, response.Body.String())
	}
	authenticator := dependencies.SessionAuthenticator.(*fakeSessionAuthenticator)
	manager := dependencies.SubjectManager.(*fakeSubjectManager)
	if authenticator.seen != testSessionCookie || manager.seenSubject != authenticator.subjectID {
		t.Fatalf("cookie/context authority mismatch: token=%q manager subject=%q authenticated subject=%q", authenticator.seen, manager.seenSubject, authenticator.subjectID)
	}

	for _, route := range []struct{ method, path string }{
		{method: http.MethodDelete, path: accounthttp.Path},
		{method: http.MethodGet, path: apikeyhttp.CollectionPath},
		{method: http.MethodDelete, path: sessionhttp.CurrentPath},
	} {
		request := httptest.NewRequest(route.method, route.path, nil)
		request.Header.Set("Cookie", sessionhttp.CookieName+"="+testSessionCookie)
		request.Header.Set("X-Subject-ID", string(authenticator.subjectID))
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		if response.Code != http.StatusUnauthorized {
			t.Fatalf("forged protected request %s status = %d, want 401", route.path, response.Code)
		}
	}
}

func TestProtectedRoutesRequireCookieButSessionCreationUsesBearerDirectly(t *testing.T) {
	dependencies := testDependencies(t)
	handler, err := NewHandler(testConfig(), testBuild(), dependencies)
	if err != nil {
		t.Fatalf("NewHandler() error = %v", err)
	}
	authenticator := dependencies.SessionAuthenticator.(*fakeSessionAuthenticator)
	for _, route := range []struct{ method, path string }{
		{method: http.MethodGet, path: accounthttp.Path},
		{method: http.MethodGet, path: apikeyhttp.CollectionPath},
		{method: http.MethodDelete, path: sessionhttp.CollectionPath},
		{method: http.MethodDelete, path: sessionhttp.CurrentPath},
	} {
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, httptest.NewRequest(route.method, route.path, nil))
		if response.Code != http.StatusUnauthorized {
			t.Fatalf("unprotected %s %s status = %d, want 401", route.method, route.path, response.Code)
		}
	}
	before := authenticator.calls
	request := httptest.NewRequest(http.MethodPost, sessionhttp.CollectionPath, nil)
	request.Header.Set("Authorization", "Bearer wrr_test-session-credential")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusCreated || authenticator.calls != before {
		t.Fatalf("Bearer session creation status=%d session-auth calls=%d, want 201 and %d", response.Code, authenticator.calls, before)
	}
}

func TestProductHandlerDoesNotForwardNearOrEncodedPaths(t *testing.T) {
	handler, err := NewHandler(testConfig(), testBuild(), testDependencies(t))
	if err != nil {
		t.Fatalf("NewHandler() error = %v", err)
	}
	paths := []string{
		"/", "/healthz/", "/readyz/extra", "/version/", "/v1/account/",
		"/v1/accounts/register/extra", "/v1/keys-old", "/v1/keys/", "/v1/keys/not-a-key",
		"/v1/sessions/", "/v1/sessions/current/", "/v1/sessions/another",
		"/v1%2Faccount", "/v1/keys%2Fkey_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
		"/v1/sessions%2Fcurrent",
	}
	for _, path := range paths {
		t.Run(path, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodGet, path, nil)
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != http.StatusNotFound {
				t.Fatalf("status = %d, want 404; body=%s", response.Code, response.Body.String())
			}
		})
	}
}

func TestDefaultRuntimeStillDoesNotMountProductRoutes(t *testing.T) {
	handler := runtime.NewHandler(testConfig(), testBuild())
	for _, path := range []string{accountregistration.Path, accounthttp.Path, apikeyhttp.CollectionPath, apikeyhttp.CollectionPath + "/key_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", sessionhttp.CollectionPath, sessionhttp.CurrentPath, "/v1/models"} {
		request := httptest.NewRequest(http.MethodGet, path, nil)
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		if response.Code != http.StatusNotFound {
			t.Fatalf("default runtime %s status = %d, want 404", path, response.Code)
		}
	}
}

func TestProductRuntimeMountsModelsOnlyThroughExplicitComposition(t *testing.T) {
	models := http.HandlerFunc(func(w http.ResponseWriter, request *http.Request) {
		if request.URL.EscapedPath() != "/v1/models" {
			t.Fatalf("models received unexpected path %q", request.URL.EscapedPath())
		}
		w.WriteHeader(http.StatusTeapot)
	})
	handler, err := NewHandlerWithModels(testConfig(), testBuild(), testDependencies(t), models)
	if err != nil {
		t.Fatal(err)
	}
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/v1/models", nil))
	if response.Code != http.StatusTeapot {
		t.Fatalf("explicit models status=%d, want 418", response.Code)
	}

	withoutModels, err := NewHandler(testConfig(), testBuild(), testDependencies(t))
	if err != nil {
		t.Fatal(err)
	}
	response = httptest.NewRecorder()
	withoutModels.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/v1/models", nil))
	if response.Code != http.StatusNotFound {
		t.Fatalf("ordinary opt-in product handler models status=%d, want 404", response.Code)
	}

	if invalid, err := NewHandlerWithModels(testConfig(), testBuild(), testDependencies(t), nil); invalid != nil || !errors.Is(err, ErrInvalidConfiguration) {
		t.Fatalf("missing models handler=%#v err=%v", invalid, err)
	}
}

type fakeRegistrar struct{ summary identity.SubjectSummary }

func (registrar *fakeRegistrar) Register(context.Context, accountregistration.RegistrationRequest) (identity.SubjectSummary, error) {
	return registrar.summary, nil
}

type fakeSubjectManager struct {
	summary     identity.SubjectSummary
	seenSubject identity.SubjectID
}

func (manager *fakeSubjectManager) Get(_ context.Context, subjectID identity.SubjectID) (identity.SubjectSummary, error) {
	manager.seenSubject = subjectID
	return manager.summary, nil
}

func (manager *fakeSubjectManager) Disable(_ context.Context, subjectID identity.SubjectID) (identity.SubjectSummary, error) {
	manager.seenSubject = subjectID
	disabledAt := manager.summary.CreatedAt.Add(time.Minute)
	summary := manager.summary
	summary.Status = identity.SubjectDisabled
	summary.DisabledAt = &disabledAt
	return summary, nil
}

type fakeKeyManager struct {
	subjectID identity.SubjectID
	keyID     identity.KeyID
	createdAt time.Time
}

type fakeSessionCredentials struct {
	subjectID identity.SubjectID
	keyID     identity.KeyID
}

func (credentials *fakeSessionCredentials) Authenticate(context.Context, string, identity.AuthenticationRequirements) (identity.AuthorizedAPIKey, error) {
	return identity.AuthorizedAPIKey{ID: credentials.keyID, SubjectID: credentials.subjectID}, nil
}

type fakeSessionAuthenticator struct {
	subjectID identity.SubjectID
	sessionID identity.SessionID
	seen      string
	calls     int
}

func (authenticator *fakeSessionAuthenticator) Authenticate(_ context.Context, token string) (identity.AuthenticatedSession, error) {
	authenticator.calls++
	authenticator.seen = token
	return identity.AuthenticatedSession{SubjectID: authenticator.subjectID, ID: authenticator.sessionID}, nil
}

type fakeSessionManager struct {
	sessionID      identity.SessionID
	createdSubject identity.SubjectID
	createdExpires time.Time
}

func (manager *fakeSessionManager) Create(_ context.Context, subjectID identity.SubjectID, expiresAt time.Time) (identity.CreatedSession, error) {
	manager.createdSubject = subjectID
	manager.createdExpires = expiresAt
	digest := sha256.Sum256([]byte(testSessionCookie))
	return identity.CreatedSession{
		Session: identity.Session{
			ID: manager.sessionID, SubjectID: subjectID, Prefix: testSessionCookie[:16], TokenDigest: digest,
			Status: identity.SessionActive, CreatedAt: expiresAt.Add(-time.Hour), ExpiresAt: expiresAt,
		},
		Plaintext: testSessionCookie,
	}, nil
}

func (manager *fakeSessionManager) Revoke(_ context.Context, subjectID identity.SubjectID, sessionID identity.SessionID) (identity.SessionSummary, error) {
	createdAt := time.Date(2026, 9, 21, 0, 0, 0, 0, time.UTC)
	revokedAt := createdAt.Add(time.Hour)
	return identity.SessionSummary{ID: sessionID, SubjectID: subjectID, Status: identity.SessionRevoked, CreatedAt: createdAt, ExpiresAt: createdAt.Add(24 * time.Hour), RevokedAt: &revokedAt}, nil
}

func (*fakeSessionManager) RevokeAll(context.Context, identity.SubjectID) error { return nil }

func (manager *fakeKeyManager) Create(_ context.Context, subjectID identity.SubjectID, policy identity.AccessPolicy) (identity.CreatedAPIKey, error) {
	return identity.CreatedAPIKey{
		Key:       identity.APIKey{ID: manager.keyID, SubjectID: subjectID, Prefix: "wrr_key_example1", Status: identity.KeyActive, Policy: policy, CreatedAt: manager.createdAt},
		Plaintext: "wrr_key_example1_secret",
	}, nil
}

func (manager *fakeKeyManager) List(context.Context, identity.SubjectID) ([]identity.APIKeySummary, error) {
	return []identity.APIKeySummary{}, nil
}

func (manager *fakeKeyManager) Revoke(_ context.Context, subjectID identity.SubjectID, keyID identity.KeyID) (identity.APIKeySummary, error) {
	revokedAt := manager.createdAt.Add(time.Minute)
	return identity.APIKeySummary{ID: keyID, SubjectID: subjectID, Prefix: "wrr_key_example1", Status: identity.KeyRevoked, Policy: identity.AccessPolicy{Scopes: identity.ScopeGrant{All: true}}, CreatedAt: manager.createdAt, RevokedAt: &revokedAt}, nil
}

func testDependencies(t *testing.T) Dependencies {
	t.Helper()
	subjectID, err := identity.NewSubjectID()
	if err != nil {
		t.Fatalf("NewSubjectID() error = %v", err)
	}
	keyID, err := identity.NewKeyID()
	if err != nil {
		t.Fatalf("NewKeyID() error = %v", err)
	}
	sessionID, err := identity.NewSessionID()
	if err != nil {
		t.Fatalf("NewSessionID() error = %v", err)
	}
	createdAt := time.Date(2026, 9, 22, 12, 0, 0, 0, time.UTC)
	summary := identity.SubjectSummary{ID: subjectID, Status: identity.SubjectActive, CreatedAt: createdAt}
	pass := runtime.ProbeFunc(func(context.Context) error { return nil })
	return Dependencies{
		Registrar:            &fakeRegistrar{summary: summary},
		SubjectManager:       &fakeSubjectManager{summary: summary},
		APIKeyManager:        &fakeKeyManager{subjectID: subjectID, keyID: keyID, createdAt: createdAt},
		SessionCredentials:   &fakeSessionCredentials{subjectID: subjectID, keyID: keyID},
		SessionAuthenticator: &fakeSessionAuthenticator{subjectID: subjectID, sessionID: sessionID},
		SessionRequestPolicy: sessionauth.RequestPolicy{TrustedOrigins: []string{testBrowserOrigin}},
		SessionManager:       &fakeSessionManager{sessionID: sessionID},
		Readiness: runtime.ReadinessDependencies{
			IsolationVerified: true, Database: pass, Redis: pass, Storage: pass, Migrations: pass,
		},
	}
}

func testConfig() runtime.Config {
	return runtime.Config{CandidateID: runtime.CandidateID, Track: runtime.Track}
}

func testBuild() runtime.Build {
	return runtime.Build{Release: "0.1.0", Revision: strings.Repeat("a", 40), BuiltAt: "2026-09-22T12:00:00Z"}
}

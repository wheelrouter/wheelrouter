package sessionauth

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/sessionhttp"
)

const (
	testSubjectID     = identity.SubjectID("sub_11111111111111111111111111111111")
	testSessionID     = identity.SessionID("ses_11111111111111111111111111111111")
	testSessionToken  = "wrs_ses_11111111111111111111111111111111_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_"
	testTrustedOrigin = "https://console.wheelrouter.example"
)

type recordingAuthenticator struct {
	authenticated identity.AuthenticatedSession
	err           error
	calls         atomic.Int64
	seen          string
}

func (authenticator *recordingAuthenticator) Authenticate(_ context.Context, token string) (identity.AuthenticatedSession, error) {
	authenticator.calls.Add(1)
	authenticator.seen = token
	return authenticator.authenticated, authenticator.err
}

func newBoundary(t *testing.T) (*Boundary, *recordingAuthenticator) {
	t.Helper()
	authenticator := &recordingAuthenticator{authenticated: identity.AuthenticatedSession{ID: testSessionID, SubjectID: testSubjectID}}
	boundary, err := NewBoundary(authenticator, RequestPolicy{TrustedOrigins: []string{testTrustedOrigin}})
	if err != nil {
		t.Fatal(err)
	}
	return boundary, authenticator
}

func TestWrapAuthenticatesOneCookieInjectsPrivateContextAndStripsCookies(t *testing.T) {
	boundary, authenticator := newBoundary(t)
	downstreamCalled := false
	handler := boundary.Wrap(http.HandlerFunc(func(w http.ResponseWriter, request *http.Request) {
		downstreamCalled = true
		if request.Header.Get("Cookie") != "" || len(request.Header.Values("Cookie")) != 0 {
			t.Fatalf("downstream Cookie = %q", request.Header.Values("Cookie"))
		}
		authenticated, ok := AuthenticatedSessionFromContext(request.Context())
		if !ok || authenticated.ID != testSessionID || authenticated.SubjectID != testSubjectID {
			t.Fatalf("authenticated context = %+v, %v", authenticated, ok)
		}
		resolver := ContextResolver{}
		resolvedSession, err := resolver.ResolveSession(request.Context())
		if err != nil || resolvedSession != authenticated {
			t.Fatalf("ResolveSession = %+v, %v", resolvedSession, err)
		}
		resolvedSubject, err := resolver.ResolveSubject(request.Context())
		if err != nil || resolvedSubject != testSubjectID {
			t.Fatalf("ResolveSubject = %q, %v", resolvedSubject, err)
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	request := httptest.NewRequest(http.MethodGet, "/private", nil)
	request.Header.Add("Cookie", "analytics=allowed; "+sessionhttp.CookieName+"="+testSessionToken)
	response := httptest.NewRecorder()

	handler.ServeHTTP(response, request)

	if response.Code != http.StatusNoContent || !downstreamCalled || authenticator.calls.Load() != 1 || authenticator.seen != testSessionToken {
		t.Fatalf("response=%d downstream=%v calls=%d token=%q", response.Code, downstreamCalled, authenticator.calls.Load(), authenticator.seen)
	}
	assertSecurityHeaders(t, response.Header())
}

func TestRejectsMissingDuplicateEmptyAndMalformedSessionCookiesBeforeAuthentication(t *testing.T) {
	tests := []struct {
		name    string
		cookies []string
	}{
		{name: "missing"},
		{name: "empty", cookies: []string{sessionhttp.CookieName + "="}},
		{name: "missing equals", cookies: []string{sessionhttp.CookieName}},
		{name: "too short", cookies: []string{sessionhttp.CookieName + "=wrs_ses_short"}},
		{name: "wrong prefix", cookies: []string{sessionhttp.CookieName + "=other_111111111111111111111111111111111111"}},
		{name: "unsafe character", cookies: []string{sessionhttp.CookieName + "=" + testSessionToken + "%"}},
		{name: "quoted", cookies: []string{sessionhttp.CookieName + "=\"" + testSessionToken + "\""}},
		{name: "duplicate same line", cookies: []string{sessionhttp.CookieName + "=" + testSessionToken + "; " + sessionhttp.CookieName + "=" + testSessionToken}},
		{name: "duplicate header lines", cookies: []string{sessionhttp.CookieName + "=" + testSessionToken, sessionhttp.CookieName + "=" + testSessionToken}},
		{name: "one valid one malformed", cookies: []string{sessionhttp.CookieName + "=" + testSessionToken + "; " + sessionhttp.CookieName}},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			boundary, authenticator := newBoundary(t)
			downstreamCalled := false
			handler := boundary.Wrap(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { downstreamCalled = true }))
			request := httptest.NewRequest(http.MethodGet, "/private", nil)
			for _, cookie := range test.cookies {
				request.Header.Add("Cookie", cookie)
			}
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			assertUnauthorized(t, response)
			if authenticator.calls.Load() != 0 || downstreamCalled {
				t.Fatalf("dependencies called: auth=%d downstream=%v", authenticator.calls.Load(), downstreamCalled)
			}
		})
	}
}

func TestRejectsForgedIdentityAndMixedAuthorizationHeaders(t *testing.T) {
	for _, header := range []string{"Authorization", "X-Subject-ID", "X-User-ID", "X-Session-ID", "X-Authenticated-Subject", "X-Authenticated-Session"} {
		t.Run(header, func(t *testing.T) {
			boundary, authenticator := newBoundary(t)
			downstreamCalled := false
			handler := boundary.Wrap(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { downstreamCalled = true }))
			request := httptest.NewRequest(http.MethodGet, "/private", nil)
			request.Header.Set("Cookie", sessionhttp.CookieName+"="+testSessionToken)
			request.Header.Set(header, "forged")
			response := httptest.NewRecorder()

			handler.ServeHTTP(response, request)

			assertUnauthorized(t, response)
			if authenticator.calls.Load() != 0 || downstreamCalled {
				t.Fatalf("forged header reached dependencies: auth=%d downstream=%v", authenticator.calls.Load(), downstreamCalled)
			}
		})
	}
}

func TestAuthenticationFailuresAndMalformedResultsAreUniformAndRedacted(t *testing.T) {
	tests := []struct {
		name          string
		authenticated identity.AuthenticatedSession
		err           error
	}{
		{name: "service rejection", authenticated: identity.AuthenticatedSession{}, err: errors.New("postgres://secret?token=hidden")},
		{name: "empty result"},
		{name: "invalid subject", authenticated: identity.AuthenticatedSession{ID: testSessionID, SubjectID: "sub_forged"}},
		{name: "invalid session", authenticated: identity.AuthenticatedSession{ID: "ses_forged", SubjectID: testSubjectID}},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			authenticator := &recordingAuthenticator{authenticated: test.authenticated, err: test.err}
			boundary, err := NewBoundary(authenticator, RequestPolicy{TrustedOrigins: []string{testTrustedOrigin}})
			if err != nil {
				t.Fatal(err)
			}
			downstreamCalled := false
			handler := boundary.Wrap(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { downstreamCalled = true }))
			request := httptest.NewRequest(http.MethodGet, "/private", nil)
			request.Header.Set("Cookie", sessionhttp.CookieName+"="+testSessionToken)
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			assertUnauthorized(t, response)
			if downstreamCalled || strings.Contains(response.Body.String(), "secret") || strings.Contains(response.Body.String(), "postgres") || strings.Contains(response.Body.String(), testSessionToken) {
				t.Fatalf("unsafe rejection: downstream=%v body=%q", downstreamCalled, response.Body.String())
			}
		})
	}
}

func TestContextResolverFailsClosedWithoutPrivateContext(t *testing.T) {
	resolver := ContextResolver{}
	if _, err := resolver.ResolveSession(context.Background()); !errors.Is(err, identity.ErrUnauthorized) {
		t.Fatalf("ResolveSession error = %v", err)
	}
	if _, err := resolver.ResolveSubject(context.Background()); !errors.Is(err, identity.ErrUnauthorized) {
		t.Fatalf("ResolveSubject error = %v", err)
	}
}

func TestUnsafeMethodsRequireTrustedOriginAndSameOriginFetchMetadata(t *testing.T) {
	tests := []struct {
		name    string
		method  string
		origin  []string
		fetch   []string
		allowed bool
	}{
		{name: "trusted delete", method: http.MethodDelete, origin: []string{testTrustedOrigin}, fetch: []string{"same-origin"}, allowed: true},
		{name: "trusted post", method: http.MethodPost, origin: []string{testTrustedOrigin}, fetch: []string{"same-origin"}, allowed: true},
		{name: "missing origin", method: http.MethodDelete, fetch: []string{"same-origin"}},
		{name: "duplicate origin", method: http.MethodDelete, origin: []string{testTrustedOrigin, testTrustedOrigin}, fetch: []string{"same-origin"}},
		{name: "malformed origin", method: http.MethodDelete, origin: []string{"https://console.wheelrouter.example/path"}, fetch: []string{"same-origin"}},
		{name: "untrusted origin", method: http.MethodDelete, origin: []string{"https://attacker.example"}, fetch: []string{"same-origin"}},
		{name: "null origin", method: http.MethodDelete, origin: []string{"null"}, fetch: []string{"same-origin"}},
		{name: "missing fetch metadata", method: http.MethodDelete, origin: []string{testTrustedOrigin}},
		{name: "duplicate fetch metadata", method: http.MethodDelete, origin: []string{testTrustedOrigin}, fetch: []string{"same-origin", "same-origin"}},
		{name: "same site is not same origin", method: http.MethodDelete, origin: []string{testTrustedOrigin}, fetch: []string{"same-site"}},
		{name: "cross site", method: http.MethodDelete, origin: []string{testTrustedOrigin}, fetch: []string{"cross-site"}},
		{name: "malformed fetch metadata", method: http.MethodDelete, origin: []string{testTrustedOrigin}, fetch: []string{" SAME-ORIGIN "}},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			boundary, authenticator := newBoundary(t)
			downstreamCalls := atomic.Int64{}
			handler := boundary.Wrap(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				downstreamCalls.Add(1)
				w.WriteHeader(http.StatusNoContent)
			}))
			request := httptest.NewRequest(test.method, "/private", nil)
			request.Header.Set("Cookie", sessionhttp.CookieName+"="+testSessionToken)
			for _, value := range test.origin {
				request.Header.Add("Origin", value)
			}
			for _, value := range test.fetch {
				request.Header.Add("Sec-Fetch-Site", value)
			}
			response := httptest.NewRecorder()

			handler.ServeHTTP(response, request)

			if test.allowed {
				if response.Code != http.StatusNoContent || authenticator.calls.Load() != 1 || downstreamCalls.Load() != 1 {
					t.Fatalf("allowed request status=%d auth=%d downstream=%d", response.Code, authenticator.calls.Load(), downstreamCalls.Load())
				}
				return
			}
			assertForbidden(t, response)
			if authenticator.calls.Load() != 0 || downstreamCalls.Load() != 0 {
				t.Fatalf("rejected request reached dependencies: auth=%d downstream=%d", authenticator.calls.Load(), downstreamCalls.Load())
			}
		})
	}
}

func TestSafeMethodsDoNotRequireOriginEvidence(t *testing.T) {
	for _, method := range []string{http.MethodGet, http.MethodHead, http.MethodOptions} {
		t.Run(method, func(t *testing.T) {
			boundary, authenticator := newBoundary(t)
			handler := boundary.Wrap(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) }))
			request := httptest.NewRequest(method, "/private", nil)
			request.Header.Set("Cookie", sessionhttp.CookieName+"="+testSessionToken)
			request.Header.Set("Origin", "https://attacker.example")
			request.Header.Set("Sec-Fetch-Site", "cross-site")
			response := httptest.NewRecorder()

			handler.ServeHTTP(response, request)

			if response.Code != http.StatusNoContent || authenticator.calls.Load() != 1 {
				t.Fatalf("safe request status=%d auth=%d", response.Code, authenticator.calls.Load())
			}
		})
	}
}

func TestBoundaryPolicyIsSafeForConcurrentRequests(t *testing.T) {
	authenticator := &concurrentAuthenticator{authenticated: identity.AuthenticatedSession{ID: testSessionID, SubjectID: testSubjectID}}
	boundary, err := NewBoundary(authenticator, RequestPolicy{TrustedOrigins: []string{testTrustedOrigin, "https://admin.wheelrouter.example"}})
	if err != nil {
		t.Fatal(err)
	}
	downstreamCalls := atomic.Int64{}
	handler := boundary.Wrap(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		downstreamCalls.Add(1)
		w.WriteHeader(http.StatusNoContent)
	}))

	const requestCount = 64
	var group sync.WaitGroup
	for index := 0; index < requestCount; index++ {
		group.Add(1)
		go func(index int) {
			defer group.Done()
			request := httptest.NewRequest(http.MethodDelete, "/private", nil)
			request.Header.Set("Cookie", sessionhttp.CookieName+"="+testSessionToken)
			if index%2 == 0 {
				request.Header.Set("Origin", testTrustedOrigin)
			} else {
				request.Header.Set("Origin", "https://admin.wheelrouter.example")
			}
			request.Header.Set("Sec-Fetch-Site", "same-origin")
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != http.StatusNoContent {
				t.Errorf("request %d status=%d", index, response.Code)
			}
		}(index)
	}
	group.Wait()
	if authenticator.calls.Load() != requestCount || downstreamCalls.Load() != requestCount {
		t.Fatalf("auth=%d downstream=%d, want %d", authenticator.calls.Load(), downstreamCalls.Load(), requestCount)
	}
}

type concurrentAuthenticator struct {
	authenticated identity.AuthenticatedSession
	calls         atomic.Int64
}

func (authenticator *concurrentAuthenticator) Authenticate(context.Context, string) (identity.AuthenticatedSession, error) {
	authenticator.calls.Add(1)
	return authenticator.authenticated, nil
}

func TestNilDownstreamFallsBackToNotFoundAfterAuthentication(t *testing.T) {
	boundary, _ := newBoundary(t)
	request := httptest.NewRequest(http.MethodGet, "/private", nil)
	request.Header.Set("Cookie", sessionhttp.CookieName+"="+testSessionToken)
	response := httptest.NewRecorder()
	boundary.Wrap(nil).ServeHTTP(response, request)
	if response.Code != http.StatusNotFound {
		t.Fatalf("nil downstream = %d", response.Code)
	}
}

func TestNewBoundaryRejectsNilAuthenticator(t *testing.T) {
	if _, err := NewBoundary(nil, RequestPolicy{TrustedOrigins: []string{testTrustedOrigin}}); !errors.Is(err, ErrInvalidConfiguration) {
		t.Fatalf("NewBoundary error = %v", err)
	}
}

func TestNewBoundaryRejectsMissingMalformedAndDuplicateTrustedOrigins(t *testing.T) {
	authenticator := &recordingAuthenticator{}
	for _, origins := range [][]string{
		nil,
		{},
		{""},
		{"console.wheelrouter.example"},
		{"ftp://console.wheelrouter.example"},
		{"https://console.wheelrouter.example/path"},
		{"https://user@console.wheelrouter.example"},
		{testTrustedOrigin, testTrustedOrigin},
	} {
		if boundary, err := NewBoundary(authenticator, RequestPolicy{TrustedOrigins: origins}); boundary != nil || !errors.Is(err, ErrInvalidConfiguration) {
			t.Fatalf("NewBoundary(%q) = boundary=%v err=%v", origins, boundary, err)
		}
	}
}

func assertUnauthorized(t *testing.T, response *httptest.ResponseRecorder) {
	t.Helper()
	want := `{"error":{"code":"unauthorized","message":"Unauthorized"}}` + "\n"
	if response.Code != http.StatusUnauthorized || response.Body.String() != want {
		t.Fatalf("unauthorized response = %d %q", response.Code, response.Body.String())
	}
	if response.Header().Get("WWW-Authenticate") != `Session realm="wheelrouter"` {
		t.Errorf("WWW-Authenticate = %q", response.Header().Get("WWW-Authenticate"))
	}
	assertSecurityHeaders(t, response.Header())
}

func assertForbidden(t *testing.T, response *httptest.ResponseRecorder) {
	t.Helper()
	want := `{"error":{"code":"forbidden","message":"Forbidden"}}` + "\n"
	if response.Code != http.StatusForbidden || response.Body.String() != want {
		t.Fatalf("forbidden response = %d %q", response.Code, response.Body.String())
	}
	if response.Header().Get("WWW-Authenticate") != "" {
		t.Errorf("WWW-Authenticate = %q", response.Header().Get("WWW-Authenticate"))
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

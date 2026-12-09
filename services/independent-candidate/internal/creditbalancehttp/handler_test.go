package creditbalancehttp

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/sessionauth"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/sessionhttp"
)

const (
	testSubject  = identity.SubjectID("sub_11111111111111111111111111111111")
	otherSubject = identity.SubjectID("sub_22222222222222222222222222222222")
	testSession  = identity.SessionID("ses_11111111111111111111111111111111")
	testToken    = "wrs_ses_11111111111111111111111111111111_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_"
)

type resolverStub struct {
	subject identity.SubjectID
	err     error
}

func (resolver resolverStub) ResolveSubject(context.Context) (identity.SubjectID, error) {
	return resolver.subject, resolver.err
}

type balanceStub struct {
	balance int64
	err     error
	owner   identity.SubjectID
	calls   int
}

func (reader *balanceStub) Balance(_ context.Context, subjectID identity.SubjectID) (int64, error) {
	reader.calls++
	reader.owner = subjectID
	return reader.balance, reader.err
}

type authenticatorStub struct {
	subject identity.SubjectID
	err     error
}

func (authenticator authenticatorStub) Authenticate(context.Context, string) (identity.AuthenticatedSession, error) {
	return identity.AuthenticatedSession{ID: testSession, SubjectID: authenticator.subject}, authenticator.err
}

func TestBalanceUsesAuthenticatedSessionOwnerAndReturnsOnlyStableMoneyObject(t *testing.T) {
	reader := &balanceStub{balance: 1_234_567}
	handler := sessionOwnedHandler(t, testSubject, reader)
	request := authenticatedRequest(http.MethodGet, Path, nil)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)

	wantBody := "{\"object\":\"wheelrouter.credit_balance.v1\",\"balance_micro_usd\":1234567}\n"
	if response.Code != http.StatusOK || response.Body.String() != wantBody || reader.owner != testSubject || reader.calls != 1 {
		t.Fatalf("status=%d owner=%q calls=%d body=%q", response.Code, reader.owner, reader.calls, response.Body.String())
	}
	assertPrivateResponseHeaders(t, response)
	for _, forbidden := range []string{"subject", "event", "reference", "idempotency", "token", "session"} {
		if strings.Contains(response.Body.String(), forbidden) {
			t.Fatalf("response leaked %q: %s", forbidden, response.Body.String())
		}
	}
}

func TestBalanceCannotNominateAnotherOwner(t *testing.T) {
	reader := &balanceStub{balance: 42}
	handler := sessionOwnedHandler(t, testSubject, reader)
	request := authenticatedRequest(http.MethodGet, Path, nil)
	request.Header.Set("X-Subject-ID", string(otherSubject))
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)

	if response.Code != http.StatusUnauthorized || reader.calls != 0 || strings.Contains(response.Body.String(), string(testSubject)) || strings.Contains(response.Body.String(), string(otherSubject)) {
		t.Fatalf("status=%d calls=%d body=%q", response.Code, reader.calls, response.Body.String())
	}
	assertPrivateResponseHeaders(t, response)
}

func TestBalanceStrictlyRejectsWrongPathMethodQueryAndBody(t *testing.T) {
	tests := []struct {
		name, method, target string
		body                 io.Reader
		configure            func(*http.Request)
		status               int
	}{
		{name: "wrong path", method: http.MethodGet, target: "/v1/credits", status: http.StatusNotFound},
		{name: "encoded path", method: http.MethodGet, target: "/v1/credits/%62alance", status: http.StatusNotFound},
		{name: "post", method: http.MethodPost, target: Path, status: http.StatusMethodNotAllowed},
		{name: "head", method: http.MethodHead, target: Path, status: http.StatusMethodNotAllowed},
		{name: "query", method: http.MethodGet, target: Path + "?subject_id=" + string(otherSubject), status: http.StatusBadRequest},
		{name: "empty query", method: http.MethodGet, target: Path + "?", status: http.StatusBadRequest},
		{name: "body", method: http.MethodGet, target: Path, body: strings.NewReader("{}"), status: http.StatusBadRequest},
		{name: "content type", method: http.MethodGet, target: Path, configure: func(request *http.Request) { request.Header.Set("Content-Type", "application/json") }, status: http.StatusBadRequest},
		{name: "transfer encoding", method: http.MethodGet, target: Path, configure: func(request *http.Request) { request.TransferEncoding = []string{"chunked"} }, status: http.StatusBadRequest},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			reader := &balanceStub{balance: 42}
			handler, err := NewHandler(resolverStub{subject: testSubject}, reader)
			if err != nil {
				t.Fatal(err)
			}
			request := httptest.NewRequest(test.method, test.target, test.body)
			if test.configure != nil {
				test.configure(request)
			}
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != test.status || reader.calls != 0 {
				t.Fatalf("status=%d calls=%d body=%q", response.Code, reader.calls, response.Body.String())
			}
			if test.status == http.StatusMethodNotAllowed && response.Header().Get("Allow") != http.MethodGet {
				t.Fatalf("allow=%q", response.Header().Get("Allow"))
			}
			assertPrivateResponseHeaders(t, response)
		})
	}
}

func TestBalanceAuthenticationAndFailuresAreStableAndDoNotLeak(t *testing.T) {
	tests := []struct {
		name     string
		resolver resolverStub
		reader   *balanceStub
		status   int
		body     string
	}{
		{name: "resolver error", resolver: resolverStub{err: errors.New("private session detail")}, reader: &balanceStub{}, status: http.StatusUnauthorized, body: "{\"error\":{\"code\":\"unauthorized\",\"message\":\"Unauthorized\"}}\n"},
		{name: "invalid subject", resolver: resolverStub{subject: "invalid"}, reader: &balanceStub{}, status: http.StatusUnauthorized, body: "{\"error\":{\"code\":\"unauthorized\",\"message\":\"Unauthorized\"}}\n"},
		{name: "repository error", resolver: resolverStub{subject: testSubject}, reader: &balanceStub{err: errors.New("postgres://secret@private")}, status: http.StatusServiceUnavailable, body: "{\"error\":{\"code\":\"service_unavailable\",\"message\":\"Service unavailable\"}}\n"},
		{name: "invalid negative balance", resolver: resolverStub{subject: testSubject}, reader: &balanceStub{balance: -1}, status: http.StatusServiceUnavailable, body: "{\"error\":{\"code\":\"service_unavailable\",\"message\":\"Service unavailable\"}}\n"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			handler, err := NewHandler(test.resolver, test.reader)
			if err != nil {
				t.Fatal(err)
			}
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, Path, nil))
			if response.Code != test.status || response.Body.String() != test.body || strings.Contains(response.Body.String(), "private") || strings.Contains(response.Body.String(), "postgres") {
				t.Fatalf("status=%d body=%q", response.Code, response.Body.String())
			}
			if test.status == http.StatusUnauthorized && response.Header().Get("WWW-Authenticate") != `Session realm="wheelrouter"` {
				t.Fatalf("authenticate=%q", response.Header().Get("WWW-Authenticate"))
			}
			assertPrivateResponseHeaders(t, response)
		})
	}
}

func TestNewHandlerRejectsMissingDependencies(t *testing.T) {
	reader := &balanceStub{}
	for _, dependencies := range []struct {
		subjects SubjectResolver
		credits  BalanceReader
	}{{credits: reader}, {subjects: resolverStub{subject: testSubject}}} {
		if _, err := NewHandler(dependencies.subjects, dependencies.credits); !errors.Is(err, ErrInvalidConfiguration) {
			t.Fatalf("err=%v", err)
		}
	}
}

func sessionOwnedHandler(t *testing.T, subject identity.SubjectID, reader BalanceReader) http.Handler {
	t.Helper()
	balanceHandler, err := NewHandler(sessionauth.ContextResolver{}, reader)
	if err != nil {
		t.Fatal(err)
	}
	boundary, err := sessionauth.NewBoundary(authenticatorStub{subject: subject}, sessionauth.RequestPolicy{TrustedOrigins: []string{"https://console.wheelrouter.example"}})
	if err != nil {
		t.Fatal(err)
	}
	return boundary.Wrap(balanceHandler)
}

func authenticatedRequest(method, target string, body io.Reader) *http.Request {
	request := httptest.NewRequest(method, target, body)
	request.Header.Set("Cookie", sessionhttp.CookieName+"="+testToken)
	return request
}

func assertPrivateResponseHeaders(t *testing.T, response *httptest.ResponseRecorder) {
	t.Helper()
	for name, want := range map[string]string{
		"Cache-Control": "no-store", "Pragma": "no-cache", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
	} {
		if got := response.Header().Get(name); got != want {
			t.Fatalf("%s=%q want=%q", name, got, want)
		}
	}
}

package httpauth

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/modelcatalog"
)

type catalogAuthenticatorStub struct {
	authorized identity.AuthorizedAPIKey
	err        error
	credential string
	scope      identity.Scope
	calls      int
}

func (stub *catalogAuthenticatorStub) AuthenticateCatalog(_ context.Context, credential string, scope identity.Scope) (identity.AuthorizedAPIKey, error) {
	stub.calls++
	stub.credential = credential
	stub.scope = scope
	return stub.authorized, stub.err
}

func TestProtectedModelsHandlerReturnsOpenAIListFilteredByAuthorizedKey(t *testing.T) {
	catalog, err := modelcatalog.NewService([]modelcatalog.ConfiguredModel{
		{ID: "vendor/allowed", OwnedBy: "vendor", CreatedAt: time.Unix(10, 0), Capabilities: modelcatalog.Capabilities{TextInput: true, TextOutput: true, Streaming: true}, Enabled: true},
		{ID: "vendor/denied", OwnedBy: "vendor", CreatedAt: time.Unix(20, 0), Capabilities: modelcatalog.Capabilities{TextInput: true, TextOutput: true}, Enabled: true},
	})
	if err != nil {
		t.Fatal(err)
	}
	authenticator := &catalogAuthenticatorStub{authorized: identity.AuthorizedAPIKey{
		ID: testKeyID(t), SubjectID: testSubject(t),
		Policy: identity.AccessPolicy{Scopes: identity.ScopeGrant{Values: []identity.Scope{mustScope(t, "models:read")}}, Restrictions: &identity.Restrictions{
			ModelAllowlist: &identity.ModelAllowlist{Values: []string{"vendor/allowed"}},
		}},
	}}
	handler, err := NewProtectedModelsHandler(authenticator, catalog)
	if err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequest(http.MethodGet, "/v1/models", nil)
	request.Header.Set("Authorization", "Bearer "+testCredential)
	response := httptest.NewRecorder()

	handler.ServeHTTP(response, request)

	want := `{"object":"list","data":[{"id":"vendor/allowed","object":"model","created":10,"owned_by":"vendor","capabilities":{"text_input":true,"image_input":false,"text_output":true,"image_output":false,"tools":false,"streaming":true},"availability":"configured"}]}` + "\n"
	if response.Code != http.StatusOK || response.Body.String() != want {
		t.Fatalf("response=%d %q, want 200 %q", response.Code, response.Body.String(), want)
	}
	if authenticator.calls != 1 || authenticator.credential != testCredential || authenticator.scope != mustScope(t, "models:read") {
		t.Fatalf("authentication=%d %q %q", authenticator.calls, authenticator.credential, authenticator.scope)
	}
	assertSecurityHeaders(t, response.Header())
}

func TestProtectedModelsHandlerFailsClosedBeforeCatalogAccess(t *testing.T) {
	catalog, err := modelcatalog.NewService([]modelcatalog.ConfiguredModel{{
		ID: "vendor/model", OwnedBy: "vendor", CreatedAt: time.Unix(10, 0), Capabilities: modelcatalog.Capabilities{TextInput: true}, Enabled: true,
	}})
	if err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct {
		name   string
		method string
		path   string
		auth   []string
		status int
		allow  string
	}{
		{name: "missing credential", method: http.MethodGet, path: "/v1/models", status: http.StatusUnauthorized},
		{name: "repeated credential", method: http.MethodGet, path: "/v1/models", auth: []string{"Bearer one", "Bearer two"}, status: http.StatusUnauthorized},
		{name: "wrong method", method: http.MethodPost, path: "/v1/models", status: http.StatusMethodNotAllowed, allow: http.MethodGet},
		{name: "near path", method: http.MethodGet, path: "/v1/models/", status: http.StatusNotFound},
	} {
		t.Run(test.name, func(t *testing.T) {
			authenticator := &catalogAuthenticatorStub{err: errors.New("should not authenticate malformed route")}
			handler, createErr := NewProtectedModelsHandler(authenticator, catalog)
			if createErr != nil {
				t.Fatal(createErr)
			}
			request := httptest.NewRequest(test.method, test.path, nil)
			for _, value := range test.auth {
				request.Header.Add("Authorization", value)
			}
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != test.status || response.Header().Get("Allow") != test.allow {
				t.Fatalf("status=%d allow=%q", response.Code, response.Header().Get("Allow"))
			}
			if strings.Contains(response.Body.String(), "should not") {
				t.Fatalf("failure leaked detail: %q", response.Body.String())
			}
		})
	}
}

func TestNewProtectedModelsHandlerRejectsMissingDependencies(t *testing.T) {
	catalog, err := modelcatalog.NewService([]modelcatalog.ConfiguredModel{{
		ID: "vendor/model", OwnedBy: "vendor", CreatedAt: time.Unix(10, 0), Capabilities: modelcatalog.Capabilities{TextInput: true}, Enabled: true,
	}})
	if err != nil {
		t.Fatal(err)
	}
	if handler, err := NewProtectedModelsHandler(nil, catalog); handler != nil || !errors.Is(err, ErrInvalidConfiguration) {
		t.Fatalf("missing authenticator handler=%#v err=%v", handler, err)
	}
	if handler, err := NewProtectedModelsHandler(&catalogAuthenticatorStub{}, nil); handler != nil || !errors.Is(err, ErrInvalidConfiguration) {
		t.Fatalf("missing catalog handler=%#v err=%v", handler, err)
	}
}

func mustScope(t *testing.T, value string) identity.Scope {
	t.Helper()
	scope, err := identity.ParseScope(value)
	if err != nil {
		t.Fatal(err)
	}
	return scope
}

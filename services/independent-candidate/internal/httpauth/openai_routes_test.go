package httpauth

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

type closeTrackingBody struct {
	*bytes.Reader
	closed bool
}

func (body *closeTrackingBody) Close() error {
	body.closed = true
	return nil
}

type recordingEstimator struct {
	input CostEstimateInput
	cost  int64
	err   error
	calls int
}

func (estimator *recordingEstimator) EstimateCostMicroUSD(_ context.Context, input CostEstimateInput) (int64, error) {
	estimator.calls++
	estimator.input = input
	return estimator.cost, estimator.err
}

func newProtectedTestHandler(t *testing.T, authenticator *recordingAuthenticator, estimator *recordingEstimator, reached *string) http.Handler {
	t.Helper()
	authenticator.result = identity.AuthorizedAPIKey{
		ID: testKeyID(t), SubjectID: testSubject(t),
		Policy: identity.AccessPolicy{Scopes: identity.ScopeGrant{All: true}},
	}
	makeHandler := func(name string) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, request *http.Request) {
			*reached = name
			body, err := io.ReadAll(request.Body)
			if err != nil || string(body) != `{"model":"openai/gpt-test","input":"hello"}` {
				t.Fatalf("downstream body was not restored: %q, %v", body, err)
			}
			if request.Header.Get("Authorization") != "" {
				t.Fatal("downstream retained authorization credential")
			}
			w.WriteHeader(http.StatusNoContent)
		})
	}
	handler, err := NewProtectedOpenAIHandler(authenticator, estimator, OpenAIHandlers{
		ChatCompletions: makeHandler("chat"),
		Responses:       makeHandler("responses"),
		ImageGeneration: makeHandler("images"),
	})
	if err != nil {
		t.Fatal(err)
	}
	return handler
}

func TestProtectedOpenAIRoutesResolveExactPolicyAndRestoreBody(t *testing.T) {
	tests := []struct {
		path     string
		endpoint OpenAIEndpoint
		scope    string
		reached  string
	}{
		{"/v1/chat/completions", EndpointChatCompletions, "inference:chat", "chat"},
		{"/api/v1/chat/completions", EndpointChatCompletions, "inference:chat", "chat"},
		{"/v1/responses", EndpointResponses, "inference:responses", "responses"},
		{"/api/v1/responses", EndpointResponses, "inference:responses", "responses"},
		{"/v1/images/generations", EndpointImageGeneration, "inference:images", "images"},
		{"/api/v1/images/generations", EndpointImageGeneration, "inference:images", "images"},
	}
	for _, current := range tests {
		t.Run(current.path, func(t *testing.T) {
			authenticator := &recordingAuthenticator{}
			estimator := &recordingEstimator{cost: 47}
			reached := ""
			handler := newProtectedTestHandler(t, authenticator, estimator, &reached)
			request := httptest.NewRequest(http.MethodPost, current.path, strings.NewReader(`{"model":"openai/gpt-test","input":"hello"}`))
			request.Header.Set("Content-Type", "application/json; charset=UTF-8")
			request.Header.Set("Authorization", "Bearer "+testCredential)
			request.Header.Set("X-Subject-ID", "sub_99999999999999999999999999999999")
			request.Header.Set("X-Estimated-Cost-Micro-USD", "0")
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)

			if response.Code != http.StatusNoContent || reached != current.reached {
				t.Fatalf("response = %d, reached = %q", response.Code, reached)
			}
			if estimator.calls != 1 || estimator.input.Endpoint != current.endpoint || estimator.input.Model != "openai/gpt-test" || string(estimator.input.Body) != `{"model":"openai/gpt-test","input":"hello"}` {
				t.Fatalf("estimator input = %#v", estimator.input)
			}
			authenticator.mu.Lock()
			requirements := authenticator.requirements
			authenticator.mu.Unlock()
			if string(requirements.RequiredScope) != current.scope || requirements.Model != "openai/gpt-test" || requirements.EstimatedCostMicroUSD != 47 {
				t.Fatalf("requirements = %#v", requirements)
			}
		})
	}
}

func TestProtectedOpenAIRoutesFailClosedForUnknownPathAndMethod(t *testing.T) {
	authenticator := &recordingAuthenticator{}
	estimator := &recordingEstimator{cost: 1}
	reached := ""
	handler := newProtectedTestHandler(t, authenticator, estimator, &reached)
	cases := []struct {
		method string
		path   string
		status int
	}{
		{http.MethodPost, "/v1/chat/completions/", http.StatusNotFound},
		{http.MethodPost, "/v1/chat%2Fcompletions", http.StatusNotFound},
		{http.MethodPost, "/v1/models", http.StatusNotFound},
		{http.MethodGet, "/v1/chat/completions", http.StatusMethodNotAllowed},
		{http.MethodPut, "/api/v1/responses", http.StatusMethodNotAllowed},
	}
	for _, current := range cases {
		request := httptest.NewRequest(current.method, current.path, nil)
		request.Header.Set("Authorization", "Bearer "+testCredential)
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		if response.Code != current.status {
			t.Errorf("%s %s status = %d", current.method, current.path, response.Code)
		}
		assertSecurityHeaders(t, response.Header())
	}
	if estimator.calls != 0 || authenticator.calls.Load() != 0 || reached != "" {
		t.Fatalf("closed routes invoked dependencies: estimate=%d auth=%d reached=%q", estimator.calls, authenticator.calls.Load(), reached)
	}
}

func TestProtectedOpenAIRoutesRejectInvalidBodiesBeforeAuthentication(t *testing.T) {
	large := `{"model":"` + strings.Repeat("x", int(maxOpenAIRequestBodyBytes)) + `"}`
	tests := []struct {
		name        string
		contentType string
		body        string
		status      int
	}{
		{"missing content type", "", `{"model":"openai/test"}`, http.StatusUnsupportedMediaType},
		{"wrong content type", "text/plain", `{"model":"openai/test"}`, http.StatusUnsupportedMediaType},
		{"unknown content type parameter", "application/json; profile=test", `{"model":"openai/test"}`, http.StatusUnsupportedMediaType},
		{"empty", "application/json", "", http.StatusBadRequest},
		{"array", "application/json", `[]`, http.StatusBadRequest},
		{"missing model", "application/json", `{"input":"hello"}`, http.StatusBadRequest},
		{"non-string model", "application/json", `{"model":7}`, http.StatusBadRequest},
		{"blank model", "application/json", `{"model":" "}`, http.StatusBadRequest},
		{"duplicate model", "application/json", `{"model":"safe","model":"other"}`, http.StatusBadRequest},
		{"duplicate field", "application/json", `{"model":"safe","input":1,"input":2}`, http.StatusBadRequest},
		{"trailing json", "application/json", `{"model":"safe"}{}`, http.StatusBadRequest},
		{"too large", "application/json", large, http.StatusRequestEntityTooLarge},
	}
	for _, current := range tests {
		t.Run(current.name, func(t *testing.T) {
			authenticator := &recordingAuthenticator{}
			estimator := &recordingEstimator{cost: 1}
			reached := ""
			handler := newProtectedTestHandler(t, authenticator, estimator, &reached)
			request := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(current.body))
			if current.contentType != "" {
				request.Header.Set("Content-Type", current.contentType)
			}
			request.Header.Set("Authorization", "Bearer "+testCredential)
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != current.status {
				t.Fatalf("status = %d, body = %q", response.Code, response.Body.String())
			}
			if authenticator.calls.Load() != 0 || estimator.calls != 0 || reached != "" {
				t.Fatal("invalid request reached a protected dependency")
			}
			assertSecurityHeaders(t, response.Header())
		})
	}
}

func TestProtectedOpenAIRoutesCloseOriginalBodyAndGiveDownstreamAReplacement(t *testing.T) {
	authenticator := &recordingAuthenticator{}
	estimator := &recordingEstimator{cost: 1}
	reached := ""
	handler := newProtectedTestHandler(t, authenticator, estimator, &reached)
	payload := []byte(`{"model":"openai/gpt-test","input":"hello"}`)
	original := &closeTrackingBody{Reader: bytes.NewReader(payload)}
	request := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", nil)
	request.Body = original
	request.ContentLength = int64(len(payload))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Authorization", "Bearer "+testCredential)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)

	if response.Code != http.StatusNoContent || !original.closed || reached != "chat" {
		t.Fatalf("response=%d original_closed=%v reached=%q", response.Code, original.closed, reached)
	}
	if request.Body == original {
		t.Fatal("downstream request reused the consumed original body")
	}
}

func TestProtectedOpenAIRoutesAcceptBoundedChunkedBodyAndRejectRepeatedContentType(t *testing.T) {
	authenticator := &recordingAuthenticator{}
	estimator := &recordingEstimator{cost: 1}
	reached := ""
	handler := newProtectedTestHandler(t, authenticator, estimator, &reached)
	body := `{"model":"openai/gpt-test","input":"hello"}`

	request := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(body))
	request.ContentLength = -1
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Authorization", "Bearer "+testCredential)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusNoContent || reached != "chat" {
		t.Fatalf("chunked request response = %d, reached = %q", response.Code, reached)
	}

	authenticator = &recordingAuthenticator{}
	estimator = &recordingEstimator{cost: 1}
	reached = ""
	handler = newProtectedTestHandler(t, authenticator, estimator, &reached)
	request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(body))
	request.Header.Add("Content-Type", "application/json")
	request.Header.Add("Content-Type", "application/json")
	request.Header.Set("Authorization", "Bearer "+testCredential)
	response = httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusUnsupportedMediaType || authenticator.calls.Load() != 0 || estimator.calls != 0 || reached != "" {
		t.Fatalf("repeated content type was not rejected: status=%d auth=%d estimate=%d reached=%q", response.Code, authenticator.calls.Load(), estimator.calls, reached)
	}
}

func TestProtectedOpenAIRoutesFailWhenTrustedPricingIsUnavailable(t *testing.T) {
	for _, estimator := range []*recordingEstimator{{cost: -1}, {err: errors.New("catalog contains secret endpoint")}} {
		authenticator := &recordingAuthenticator{}
		reached := ""
		handler := newProtectedTestHandler(t, authenticator, estimator, &reached)
		request := httptest.NewRequest(http.MethodPost, "/v1/responses", strings.NewReader(`{"model":"openai/gpt-test","input":"hello"}`))
		request.Header.Set("Content-Type", "application/json")
		request.Header.Set("Authorization", "Bearer "+testCredential)
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		if response.Code != http.StatusServiceUnavailable || response.Body.String() != "{\"error\":{\"code\":\"pricing_unavailable\",\"message\":\"Request pricing unavailable\"}}\n" {
			t.Fatalf("response = %d %q", response.Code, response.Body.String())
		}
		if strings.Contains(response.Body.String(), "secret") || authenticator.calls.Load() != 0 || reached != "" {
			t.Fatal("pricing failure leaked or reached authentication")
		}
	}
}

func TestNewProtectedOpenAIHandlerRejectsMissingDependencies(t *testing.T) {
	validAuthenticator := &recordingAuthenticator{}
	validEstimator := &recordingEstimator{}
	validHandler := http.NotFoundHandler()
	cases := []struct {
		authenticator APIKeyAuthenticator
		estimator     RequestCostEstimator
		handlers      OpenAIHandlers
	}{
		{nil, validEstimator, OpenAIHandlers{validHandler, validHandler, validHandler}},
		{validAuthenticator, nil, OpenAIHandlers{validHandler, validHandler, validHandler}},
		{validAuthenticator, validEstimator, OpenAIHandlers{nil, validHandler, validHandler}},
		{validAuthenticator, validEstimator, OpenAIHandlers{validHandler, nil, validHandler}},
		{validAuthenticator, validEstimator, OpenAIHandlers{validHandler, validHandler, nil}},
	}
	for _, current := range cases {
		if _, err := NewProtectedOpenAIHandler(current.authenticator, current.estimator, current.handlers); !errors.Is(err, ErrInvalidConfiguration) {
			t.Fatalf("error = %v", err)
		}
	}
}

package execution

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/httpauth"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

type testResponseProvider struct {
	calls   int
	request ResponseRequest
	result  ResponseResult
	err     error
}

func (provider *testResponseProvider) Respond(_ context.Context, request ResponseRequest) (ResponseResult, error) {
	provider.calls++
	provider.request = request
	return provider.result, provider.err
}

func protectedResponseHandler(t *testing.T, provider ResponseProvider) http.Handler {
	t.Helper()
	responses, err := NewResponseHandler(provider)
	if err != nil {
		t.Fatal(err)
	}
	subject, _ := identity.ParseSubjectID("sub_11111111111111111111111111111111")
	key, _ := identity.ParseKeyID("key_22222222222222222222222222222222")
	authenticator := &testAuthenticator{result: identity.AuthorizedAPIKey{ID: key, SubjectID: subject, Policy: identity.AccessPolicy{Scopes: identity.ScopeGrant{All: true}}}}
	handler, err := httpauth.NewProtectedOpenAIHandler(authenticator, httpauth.RequestCostEstimatorFunc(func(context.Context, httpauth.CostEstimateInput) (int64, error) {
		return 3, nil
	}), httpauth.OpenAIHandlers{ChatCompletions: http.NotFoundHandler(), Responses: responses, ImageGeneration: http.NotFoundHandler()})
	if err != nil {
		t.Fatal(err)
	}
	return handler
}

func TestResponseExecutionDispatchesExactlyOnceAfterAuthorization(t *testing.T) {
	provider := &testResponseProvider{result: validTestResponseResult()}
	request := responseRequest(context.Background(), `{"model":"openai/test","input":"hello","max_output_tokens":7}`)
	response := httptest.NewRecorder()
	protectedResponseHandler(t, provider).ServeHTTP(response, request)
	if response.Code != http.StatusOK || provider.calls != 1 || provider.request.Input != "hello" || provider.request.MaxOutputTokens != 7 || response.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("status=%d calls=%d request=%#v body=%s", response.Code, provider.calls, provider.request, response.Body.String())
	}
}

func TestResponseExecutionRejectsUnsupportedOrUnboundedShapesBeforeDispatch(t *testing.T) {
	cases := []string{
		`{"model":"openai/test","input":"hello"}`,
		`{"model":"openai/test","input":"hello","max_output_tokens":0}`,
		`{"model":"openai/test","input":"hello","max_output_tokens":1.5}`,
		`{"model":"openai/test","input":[{"role":"user","content":"hello"}],"max_output_tokens":1}`,
		`{"model":"openai/test","input":"","max_output_tokens":1}`,
		`{"model":"openai/test","input":"hello","max_output_tokens":1,"stream":true}`,
		`{"model":"openai/test","input":"hello","max_output_tokens":1,"stream":null}`,
		`{"model":"openai/test","input":"hello","max_output_tokens":1,"tools":[]}`,
		`{"model":"openai/test","input":"hello","input":"again","max_output_tokens":1}`,
		`{"model":"openai/test","input":"hello","max_output_tokens":1} {}`,
	}
	for index, body := range cases {
		provider := &testResponseProvider{result: validTestResponseResult()}
		response := httptest.NewRecorder()
		protectedResponseHandler(t, provider).ServeHTTP(response, responseRequest(context.Background(), body))
		if response.Code != http.StatusBadRequest || provider.calls != 0 {
			t.Fatalf("case %d status=%d calls=%d body=%s", index, response.Code, provider.calls, response.Body.String())
		}
	}
	provider := &testResponseProvider{result: validTestResponseResult()}
	overlong := `{"model":"openai/test","input":"` + strings.Repeat("x", maxResponseInputBytes+1) + `","max_output_tokens":1}`
	response := httptest.NewRecorder()
	protectedResponseHandler(t, provider).ServeHTTP(response, responseRequest(context.Background(), overlong))
	if response.Code != http.StatusBadRequest || provider.calls != 0 {
		t.Fatalf("overlong input status=%d calls=%d body=%s", response.Code, provider.calls, response.Body.String())
	}
}

func TestResponseExecutionRequiresSanitizedAuthenticatedContext(t *testing.T) {
	provider := &testResponseProvider{result: validTestResponseResult()}
	handler, err := NewResponseHandler(provider)
	if err != nil {
		t.Fatal(err)
	}
	for _, request := range []*http.Request{
		httptest.NewRequest(http.MethodPost, "/v1/responses", strings.NewReader(`{"model":"openai/test","input":"hello","max_output_tokens":1}`)),
		responseRequest(context.Background(), `{"model":"openai/test","input":"hello","max_output_tokens":1}`),
	} {
		request.Header.Set("Authorization", "Bearer must-not-reach-provider")
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		if response.Code != http.StatusUnauthorized || provider.calls != 0 {
			t.Fatalf("status=%d calls=%d body=%s", response.Code, provider.calls, response.Body.String())
		}
	}
}

func TestResponseExecutionNormalizesProviderFailuresAndInvalidResults(t *testing.T) {
	invalidUTF8 := validTestResponseResult()
	invalidUTF8.Output[0].Content[0].Text = string([]byte{0xff})
	cases := []struct {
		name   string
		result ResponseResult
		err    error
		status int
		code   string
	}{
		{name: "provider", err: errors.New("secret upstream detail"), status: http.StatusBadGateway, code: "provider_unavailable"},
		{name: "cancelled", err: context.Canceled, status: http.StatusRequestTimeout, code: "request_cancelled"},
		{name: "invalid result", result: ResponseResult{ID: "resp_bad", Object: "response", Model: "other", Status: "completed"}, status: http.StatusBadGateway, code: "invalid_provider_response"},
		{name: "invalid UTF-8 result", result: invalidUTF8, status: http.StatusBadGateway, code: "invalid_provider_response"},
	}
	for _, current := range cases {
		t.Run(current.name, func(t *testing.T) {
			provider := &testResponseProvider{result: current.result, err: current.err}
			response := httptest.NewRecorder()
			protectedResponseHandler(t, provider).ServeHTTP(response, responseRequest(context.Background(), `{"model":"openai/test","input":"hello","max_output_tokens":1}`))
			if response.Code != current.status || provider.calls != 1 || !strings.Contains(response.Body.String(), current.code) || strings.Contains(response.Body.String(), "secret") {
				t.Fatalf("status=%d calls=%d body=%s", response.Code, provider.calls, response.Body.String())
			}
		})
	}
}

func TestNewResponseHandlerRequiresProvider(t *testing.T) {
	if handler, err := NewResponseHandler(nil); handler != nil || !errors.Is(err, ErrInvalidConfiguration) {
		t.Fatalf("handler=%#v err=%v", handler, err)
	}
}

func responseRequest(ctx context.Context, body string) *http.Request {
	request := httptest.NewRequest(http.MethodPost, "/v1/responses", strings.NewReader(body)).WithContext(ctx)
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Authorization", "Bearer wrr_key_22222222222222222222222222222222_secret")
	return request
}

func validTestResponseResult() ResponseResult {
	return ResponseResult{
		ID: "resp_test", Object: "response", CreatedAt: 1, Model: "openai/test", Status: "completed",
		Output: []ResponseOutputItem{{Type: "message", Role: "assistant", Content: []ResponseOutputContent{{Type: "output_text", Text: "hello"}}}},
		Usage:  ResponseUsage{InputTokens: 1, OutputTokens: 1, TotalTokens: 2},
	}
}

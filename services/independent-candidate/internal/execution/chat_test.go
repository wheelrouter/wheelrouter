package execution

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/httpauth"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/modelcatalog"
)

type testAuthenticator struct {
	result identity.AuthorizedAPIKey
	calls  int
}

func (authenticator *testAuthenticator) Authenticate(context.Context, string, identity.AuthenticationRequirements) (identity.AuthorizedAPIKey, error) {
	authenticator.calls++
	return authenticator.result, nil
}

type testProvider struct {
	calls   int
	request ChatRequest
	result  ChatCompletion
	err     error
}

func (provider *testProvider) Complete(_ context.Context, request ChatRequest) (ChatCompletion, error) {
	provider.calls++
	provider.request = request
	return provider.result, provider.err
}

func protectedChatHandler(t *testing.T, provider *testProvider, estimate func(context.Context, httpauth.CostEstimateInput) (int64, error)) http.Handler {
	t.Helper()
	chat, err := NewChatHandler(provider)
	if err != nil {
		t.Fatal(err)
	}
	subject, _ := identity.ParseSubjectID("sub_11111111111111111111111111111111")
	key, _ := identity.ParseKeyID("key_22222222222222222222222222222222")
	authenticator := &testAuthenticator{result: identity.AuthorizedAPIKey{ID: key, SubjectID: subject, Policy: identity.AccessPolicy{Scopes: identity.ScopeGrant{All: true}}}}
	handler, err := httpauth.NewProtectedOpenAIHandler(authenticator, httpauth.RequestCostEstimatorFunc(estimate), httpauth.OpenAIHandlers{
		ChatCompletions: chat,
		Responses:       http.NotFoundHandler(),
		ImageGeneration: http.NotFoundHandler(),
	})
	if err != nil {
		t.Fatal(err)
	}
	return handler
}

func TestChatExecutionDispatchesExactlyOnceAfterAdmission(t *testing.T) {
	provider := &testProvider{result: validTestCompletion()}
	handler := protectedChatHandler(t, provider, func(context.Context, httpauth.CostEstimateInput) (int64, error) { return 7, nil })
	request := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(`{"model":"openai/test","messages":[{"role":"user","content":"hello"}],"max_tokens":7}`))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Authorization", "Bearer wrr_key_22222222222222222222222222222222_secret")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK || provider.calls != 1 || provider.request.Model != "openai/test" || provider.request.MaxTokens != 7 || response.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("status=%d calls=%d request=%#v body=%s", response.Code, provider.calls, provider.request, response.Body.String())
	}
}

func TestChatExecutionFailsClosedBeforeDispatch(t *testing.T) {
	cases := []struct {
		name     string
		body     string
		estimate func(context.Context, httpauth.CostEstimateInput) (int64, error)
		status   int
	}{
		{"unknown cost", `{"model":"openai/test","messages":[{"role":"user","content":"hello"}],"max_tokens":1}`, func(context.Context, httpauth.CostEstimateInput) (int64, error) { return 0, errors.New("unknown") }, http.StatusServiceUnavailable},
		{"streaming", `{"model":"openai/test","messages":[{"role":"user","content":"hello"}],"max_tokens":1,"stream":true}`, func(context.Context, httpauth.CostEstimateInput) (int64, error) { return 1, nil }, http.StatusBadRequest},
		{"missing max tokens", `{"model":"openai/test","messages":[{"role":"user","content":"hello"}]}`, func(context.Context, httpauth.CostEstimateInput) (int64, error) { return 1, nil }, http.StatusBadRequest},
		{"unknown field", `{"model":"openai/test","messages":[{"role":"user","content":"hello"}],"max_tokens":1,"secret":true}`, func(context.Context, httpauth.CostEstimateInput) (int64, error) { return 1, nil }, http.StatusBadRequest},
	}
	for _, current := range cases {
		t.Run(current.name, func(t *testing.T) {
			provider := &testProvider{result: validTestCompletion()}
			handler := protectedChatHandler(t, provider, current.estimate)
			request := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(current.body))
			request.Header.Set("Content-Type", "application/json")
			request.Header.Set("Authorization", "Bearer wrr_key_22222222222222222222222222222222_secret")
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != current.status || provider.calls != 0 {
				t.Fatalf("status=%d calls=%d body=%s", response.Code, provider.calls, response.Body.String())
			}
		})
	}
}

func TestChatExecutionNormalizesProviderFailureAndCancellation(t *testing.T) {
	for _, current := range []struct {
		name   string
		err    error
		status int
		code   string
	}{
		{"provider", errors.New("secret upstream detail"), http.StatusBadGateway, "provider_unavailable"},
		{"cancelled", context.Canceled, http.StatusRequestTimeout, "request_cancelled"},
	} {
		t.Run(current.name, func(t *testing.T) {
			provider := &testProvider{err: current.err}
			handler := protectedChatHandler(t, provider, func(context.Context, httpauth.CostEstimateInput) (int64, error) { return 1, nil })
			request := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(`{"model":"openai/test","messages":[{"role":"user","content":"hello"}],"max_tokens":1}`))
			request.Header.Set("Content-Type", "application/json")
			request.Header.Set("Authorization", "Bearer wrr_key_22222222222222222222222222222222_secret")
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != current.status || provider.calls != 1 || !strings.Contains(response.Body.String(), current.code) || strings.Contains(response.Body.String(), "secret") {
				t.Fatalf("status=%d calls=%d body=%s", response.Code, provider.calls, response.Body.String())
			}
		})
	}
}

func TestChatExecutionRejectsInvalidProviderResponse(t *testing.T) {
	provider := &testProvider{result: ChatCompletion{ID: "bad", Object: "chat.completion", Model: "other"}}
	handler := protectedChatHandler(t, provider, func(context.Context, httpauth.CostEstimateInput) (int64, error) { return 1, nil })
	request := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(`{"model":"openai/test","messages":[{"role":"user","content":"hello"}],"max_tokens":1}`))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Authorization", "Bearer wrr_key_22222222222222222222222222222222_secret")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusBadGateway || provider.calls != 1 || !strings.Contains(response.Body.String(), "invalid_provider_response") {
		t.Fatalf("status=%d calls=%d body=%s", response.Code, provider.calls, response.Body.String())
	}
}

func TestChatExecutionAcceptsRequestPricedByCatalogEstimator(t *testing.T) {
	catalog, err := modelcatalog.NewService([]modelcatalog.ConfiguredModel{{
		ID: "openai/test", OwnedBy: "openai", CreatedAt: time.Unix(1, 0), Enabled: true,
		Capabilities: modelcatalog.Capabilities{TextInput: true, TextOutput: true},
		Endpoints:    modelcatalog.EndpointCapabilities{ChatCompletions: true},
		Pricing:      &modelcatalog.TokenPricing{InputMicroUSDPerMillionTokens: 1, OutputMicroUSDPerMillionTokens: 1},
	}})
	if err != nil {
		t.Fatal(err)
	}
	estimator, err := httpauth.NewCatalogRequestCostEstimator(catalog)
	if err != nil {
		t.Fatal(err)
	}
	provider := &testProvider{result: validTestCompletion()}
	chat, err := NewChatHandler(provider)
	if err != nil {
		t.Fatal(err)
	}
	subject, _ := identity.ParseSubjectID("sub_11111111111111111111111111111111")
	key, _ := identity.ParseKeyID("key_22222222222222222222222222222222")
	authenticator := &testAuthenticator{result: identity.AuthorizedAPIKey{ID: key, SubjectID: subject, Policy: identity.AccessPolicy{Scopes: identity.ScopeGrant{All: true}}}}
	handler, err := httpauth.NewProtectedOpenAIHandler(authenticator, estimator, httpauth.OpenAIHandlers{ChatCompletions: chat, Responses: http.NotFoundHandler(), ImageGeneration: http.NotFoundHandler()})
	if err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(`{"model":"openai/test","messages":[{"role":"user","content":"hello"}],"max_tokens":7}`))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Authorization", "Bearer wrr_key_22222222222222222222222222222222_secret")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK || provider.calls != 1 || provider.request.MaxTokens != 7 {
		t.Fatalf("status=%d calls=%d request=%#v body=%s", response.Code, provider.calls, provider.request, response.Body.String())
	}
}

func TestNewChatHandlerRequiresProvider(t *testing.T) {
	if _, err := NewChatHandler(nil); !errors.Is(err, ErrInvalidConfiguration) {
		t.Fatalf("error=%v", err)
	}
}

func validTestCompletion() ChatCompletion {
	return ChatCompletion{
		ID: "chatcmpl_test", Object: "chat.completion", Created: 1, Model: "openai/test",
		Choices: []ChatChoice{{Index: 0, Message: ChatMessage{Role: "assistant", Content: "hello"}}},
		Usage:   ChatUsage{PromptTokens: 1, CompletionTokens: 1, TotalTokens: 2},
	}
}

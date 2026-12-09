package execution

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/httpauth"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

type testImageProvider struct {
	calls   int
	request ImageGenerationRequest
	result  ImageGenerationResult
	err     error
}

func (provider *testImageProvider) Generate(_ context.Context, request ImageGenerationRequest) (ImageGenerationResult, error) {
	provider.calls++
	provider.request = request
	return provider.result, provider.err
}

func protectedImageHandler(t *testing.T, image http.Handler, authenticator httpauth.APIKeyAuthenticator, estimate httpauth.RequestCostEstimatorFunc) http.Handler {
	t.Helper()
	handler, err := httpauth.NewProtectedOpenAIHandler(authenticator, estimate, httpauth.OpenAIHandlers{
		ChatCompletions: http.NotFoundHandler(),
		Responses:       http.NotFoundHandler(),
		ImageGeneration: image,
	})
	if err != nil {
		t.Fatal(err)
	}
	return handler
}

func validImageAuthenticator() *testAuthenticator {
	subject, _ := identity.ParseSubjectID("sub_11111111111111111111111111111111")
	key, _ := identity.ParseKeyID("key_22222222222222222222222222222222")
	return &testAuthenticator{result: identity.AuthorizedAPIKey{
		ID: key, SubjectID: subject,
		Policy: identity.AccessPolicy{Scopes: identity.ScopeGrant{All: true}},
	}}
}

func newImageRequest(body string) *http.Request {
	request := httptest.NewRequest(http.MethodPost, "/v1/images/generations", strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Authorization", "Bearer wrr_key_22222222222222222222222222222222_secret")
	return request
}

func TestImageGenerationDispatchesOnceAfterPricingAndAuthentication(t *testing.T) {
	provider := &testImageProvider{result: validImageResult(2)}
	image, err := NewImageGenerationHandler(provider)
	if err != nil {
		t.Fatal(err)
	}
	authenticator := validImageAuthenticator()
	estimateCalls := 0
	handler := protectedImageHandler(t, image, authenticator, func(_ context.Context, input httpauth.CostEstimateInput) (int64, error) {
		estimateCalls++
		if input.Endpoint != httpauth.EndpointImageGeneration || input.Model != "openai/image-test" {
			t.Fatalf("estimate input=%#v", input)
		}
		return 17, nil
	})
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, newImageRequest(`{"model":"openai/image-test","prompt":"a wheel routing through space","size":"1024x1024","n":2}`))

	if response.Code != http.StatusOK || estimateCalls != 1 || authenticator.calls != 1 || provider.calls != 1 {
		t.Fatalf("status=%d estimate=%d auth=%d provider=%d body=%s", response.Code, estimateCalls, authenticator.calls, provider.calls, response.Body.String())
	}
	if provider.request != (ImageGenerationRequest{Model: "openai/image-test", Prompt: "a wheel routing through space", Size: "1024x1024", N: 2}) {
		t.Fatalf("provider request=%#v", provider.request)
	}
	if response.Header().Get("Cache-Control") != "no-store" || response.Header().Get("Content-Type") != "application/json; charset=utf-8" {
		t.Fatalf("headers=%v", response.Header())
	}
	var result ImageGenerationResult
	if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil || len(result.Data) != 2 {
		t.Fatalf("result=%#v error=%v", result, err)
	}
}

func TestImageGenerationStrictRequestValidationPreventsDispatch(t *testing.T) {
	cases := []struct {
		name string
		body []byte
	}{
		{"unknown field", []byte(`{"model":"openai/image-test","prompt":"wheel","size":"1024x1024","n":1,"response_format":"b64_json"}`)},
		{"duplicate prompt", []byte(`{"model":"openai/image-test","prompt":"wheel","prompt":"route","size":"1024x1024","n":1}`)},
		{"missing n", []byte(`{"model":"openai/image-test","prompt":"wheel","size":"1024x1024"}`)},
		{"bad model", []byte(`{"model":" openai/image-test","prompt":"wheel","size":"1024x1024","n":1}`)},
		{"blank prompt", []byte(`{"model":"openai/image-test","prompt":" \n ","size":"1024x1024","n":1}`)},
		{"control prompt", []byte("{\"model\":\"openai/image-test\",\"prompt\":\"wheel\\u0000\",\"size\":\"1024x1024\",\"n\":1}")},
		{"bad size", []byte(`{"model":"openai/image-test","prompt":"wheel","size":"2048x2048","n":1}`)},
		{"zero n", []byte(`{"model":"openai/image-test","prompt":"wheel","size":"1024x1024","n":0}`)},
		{"excessive n", []byte(`{"model":"openai/image-test","prompt":"wheel","size":"1024x1024","n":11}`)},
		{"fractional n", []byte(`{"model":"openai/image-test","prompt":"wheel","size":"1024x1024","n":1.5}`)},
		{"trailing JSON", []byte(`{"model":"openai/image-test","prompt":"wheel","size":"1024x1024","n":1}{}`)},
		{"invalid UTF-8", append([]byte(`{"model":"openai/image-test","prompt":"`), append([]byte{0xff}, []byte(`","size":"1024x1024","n":1}`)...)...)},
	}
	for _, current := range cases {
		t.Run(current.name, func(t *testing.T) {
			if _, err := decodeImageGenerationRequest(bytes.NewReader(current.body)); err == nil {
				t.Fatal("expected rejection")
			}
		})
	}

	oversized := bytes.Repeat([]byte("x"), int(maxImageBodyBytes+1))
	if _, err := decodeImageGenerationRequest(bytes.NewReader(oversized)); err == nil {
		t.Fatal("expected oversized body rejection")
	}
}

func TestImageGenerationRequiresAdmissionAndRejectsAuthorizationLeak(t *testing.T) {
	provider := &testImageProvider{result: validImageResult(1)}
	image, err := NewImageGenerationHandler(provider)
	if err != nil {
		t.Fatal(err)
	}

	directResponse := httptest.NewRecorder()
	image.ServeHTTP(directResponse, newImageRequest(`{"model":"openai/image-test","prompt":"wheel","size":"1024x1024","n":1}`))
	if directResponse.Code != http.StatusUnauthorized || provider.calls != 0 {
		t.Fatalf("direct status=%d calls=%d", directResponse.Code, provider.calls)
	}

	leaking := http.HandlerFunc(func(w http.ResponseWriter, request *http.Request) {
		request.Header["Authorization"] = []string{"", "Bearer must-not-reach-provider"}
		image.ServeHTTP(w, request)
	})
	authenticator := validImageAuthenticator()
	handler := protectedImageHandler(t, leaking, authenticator, func(context.Context, httpauth.CostEstimateInput) (int64, error) { return 1, nil })
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, newImageRequest(`{"model":"openai/image-test","prompt":"wheel","size":"1024x1024","n":1}`))
	if response.Code != http.StatusUnauthorized || authenticator.calls != 1 || provider.calls != 0 {
		t.Fatalf("status=%d auth=%d provider=%d body=%s", response.Code, authenticator.calls, provider.calls, response.Body.String())
	}
}

func TestImageGenerationAdmissionFailurePreventsDispatch(t *testing.T) {
	provider := &testImageProvider{result: validImageResult(1)}
	image, err := NewImageGenerationHandler(provider)
	if err != nil {
		t.Fatal(err)
	}
	authenticator := validImageAuthenticator()
	handler := protectedImageHandler(t, image, authenticator, func(context.Context, httpauth.CostEstimateInput) (int64, error) {
		return 0, errors.New("private pricing failure")
	})
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, newImageRequest(`{"model":"openai/image-test","prompt":"wheel","size":"1024x1024","n":1}`))
	if response.Code != http.StatusServiceUnavailable || authenticator.calls != 0 || provider.calls != 0 || strings.Contains(response.Body.String(), "private") {
		t.Fatalf("status=%d auth=%d provider=%d body=%s", response.Code, authenticator.calls, provider.calls, response.Body.String())
	}
}

func TestImageGenerationNormalizesProviderFailure(t *testing.T) {
	for _, current := range []struct {
		name   string
		err    error
		status int
		code   string
	}{
		{"provider", errors.New("secret upstream endpoint and credential"), http.StatusBadGateway, "provider_unavailable"},
		{"cancelled", context.Canceled, http.StatusRequestTimeout, "request_cancelled"},
	} {
		t.Run(current.name, func(t *testing.T) {
			provider := &testImageProvider{err: current.err}
			image, err := NewImageGenerationHandler(provider)
			if err != nil {
				t.Fatal(err)
			}
			handler := protectedImageHandler(t, image, validImageAuthenticator(), func(context.Context, httpauth.CostEstimateInput) (int64, error) { return 1, nil })
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, newImageRequest(`{"model":"openai/image-test","prompt":"wheel","size":"1024x1024","n":1}`))
			if response.Code != current.status || provider.calls != 1 || !strings.Contains(response.Body.String(), current.code) || strings.Contains(response.Body.String(), "secret") {
				t.Fatalf("status=%d calls=%d body=%s", response.Code, provider.calls, response.Body.String())
			}
		})
	}
}

func TestImageGenerationRejectsInvalidProviderResults(t *testing.T) {
	cases := []struct {
		name   string
		result ImageGenerationResult
	}{
		{"negative creation", ImageGenerationResult{Created: -1, Data: []GeneratedImage{{URL: "https://images.example/1.png"}}}},
		{"wrong count", validImageResult(2)},
		{"empty URL", ImageGenerationResult{Created: 1, Data: []GeneratedImage{{}}}},
		{"insecure URL", ImageGenerationResult{Created: 1, Data: []GeneratedImage{{URL: "http://images.example/1.png"}}}},
		{"credential URL", ImageGenerationResult{Created: 1, Data: []GeneratedImage{{URL: "https://secret@images.example/1.png"}}}},
		{"fragment URL", ImageGenerationResult{Created: 1, Data: []GeneratedImage{{URL: "https://images.example/1.png#private"}}}},
		{"invalid revised prompt", ImageGenerationResult{Created: 1, Data: []GeneratedImage{{URL: "https://images.example/1.png", RevisedPrompt: "bad\x00prompt"}}}},
	}
	for _, current := range cases {
		t.Run(current.name, func(t *testing.T) {
			provider := &testImageProvider{result: current.result}
			image, err := NewImageGenerationHandler(provider)
			if err != nil {
				t.Fatal(err)
			}
			handler := protectedImageHandler(t, image, validImageAuthenticator(), func(context.Context, httpauth.CostEstimateInput) (int64, error) { return 1, nil })
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, newImageRequest(`{"model":"openai/image-test","prompt":"wheel","size":"1024x1024","n":1}`))
			if response.Code != http.StatusBadGateway || provider.calls != 1 || !strings.Contains(response.Body.String(), "invalid_provider_response") {
				t.Fatalf("status=%d calls=%d body=%s", response.Code, provider.calls, response.Body.String())
			}
		})
	}
}

func TestNewImageGenerationHandlerRequiresProvider(t *testing.T) {
	if _, err := NewImageGenerationHandler(nil); !errors.Is(err, ErrInvalidConfiguration) {
		t.Fatalf("error=%v", err)
	}
}

func validImageResult(count int) ImageGenerationResult {
	result := ImageGenerationResult{Created: 1, Data: make([]GeneratedImage, count)}
	for index := range result.Data {
		result.Data[index] = GeneratedImage{URL: "https://images.example/" + string(rune('a'+index)) + ".png", RevisedPrompt: "a routed wheel"}
	}
	return result
}

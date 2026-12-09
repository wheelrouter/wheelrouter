package httpauth

import (
	"context"
	"errors"
	"math"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/modelcatalog"
)

func TestCatalogEstimatorPricesConservativeChatTokenCeiling(t *testing.T) {
	catalog := pricedCatalog(t, modelcatalog.TokenPricing{
		InputMicroUSDPerMillionTokens:  1_000_000,
		OutputMicroUSDPerMillionTokens: 2_000_000,
	})
	estimator, err := NewCatalogRequestCostEstimator(catalog)
	if err != nil {
		t.Fatal(err)
	}
	body := []byte(`{"model":"vendor/chat","messages":[{"role":"user","content":"hello"}],"max_tokens":7}`)
	cost, err := estimator.EstimateCostMicroUSD(context.Background(), CostEstimateInput{
		Endpoint: EndpointChatCompletions, Model: "vendor/chat", Body: body,
	})
	if err != nil {
		t.Fatal(err)
	}
	want := int64(len(body)) + 14
	if cost != want {
		t.Fatalf("cost=%d want=%d", cost, want)
	}
}

func TestCatalogEstimatorAcceptsExplicitZeroPrice(t *testing.T) {
	catalog := pricedCatalog(t, modelcatalog.TokenPricing{})
	estimator, err := NewCatalogRequestCostEstimator(catalog)
	if err != nil {
		t.Fatal(err)
	}
	body := []byte(`{"model":"vendor/chat","messages":[{"role":"user","content":"hello"}],"max_tokens":1}`)
	if cost, err := estimator.EstimateCostMicroUSD(context.Background(), CostEstimateInput{Endpoint: EndpointChatCompletions, Model: "vendor/chat", Body: body}); err != nil || cost != 0 {
		t.Fatalf("cost=%d err=%v", cost, err)
	}
}

func TestCatalogEstimatorPricesBoundedResponsesInput(t *testing.T) {
	pricing := modelcatalog.TokenPricing{InputMicroUSDPerMillionTokens: 1_000_000, OutputMicroUSDPerMillionTokens: 3_000_000}
	catalog, err := modelcatalog.NewService([]modelcatalog.ConfiguredModel{{
		ID: "vendor/response", OwnedBy: "vendor", CreatedAt: time.Unix(10, 0), Enabled: true,
		Capabilities: modelcatalog.Capabilities{TextInput: true, TextOutput: true},
		Endpoints:    modelcatalog.EndpointCapabilities{Responses: true}, Pricing: &pricing,
	}})
	if err != nil {
		t.Fatal(err)
	}
	estimator, err := NewCatalogRequestCostEstimator(catalog)
	if err != nil {
		t.Fatal(err)
	}
	body := []byte(`{"model":"vendor/response","input":"hello","max_output_tokens":7}`)
	cost, err := estimator.EstimateCostMicroUSD(context.Background(), CostEstimateInput{Endpoint: EndpointResponses, Model: "vendor/response", Body: body})
	if err != nil || cost != int64(len(body))+21 {
		t.Fatalf("cost=%d err=%v", cost, err)
	}
}

func TestCatalogEstimatorFailsClosedForUnknownBillingBounds(t *testing.T) {
	catalog := pricedCatalog(t, modelcatalog.TokenPricing{InputMicroUSDPerMillionTokens: 1, OutputMicroUSDPerMillionTokens: 1})
	estimator, err := NewCatalogRequestCostEstimator(catalog)
	if err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		name     string
		endpoint OpenAIEndpoint
		model    string
		body     string
	}{
		{"missing max tokens", EndpointChatCompletions, "vendor/chat", `{"model":"vendor/chat","messages":[{"role":"user","content":"hello"}]}`},
		{"zero max tokens", EndpointChatCompletions, "vendor/chat", `{"model":"vendor/chat","messages":[{"role":"user","content":"hello"}],"max_tokens":0}`},
		{"fractional max tokens", EndpointChatCompletions, "vendor/chat", `{"model":"vendor/chat","messages":[{"role":"user","content":"hello"}],"max_tokens":1.5}`},
		{"missing messages", EndpointChatCompletions, "vendor/chat", `{"model":"vendor/chat","max_tokens":1}`},
		{"empty messages", EndpointChatCompletions, "vendor/chat", `{"model":"vendor/chat","messages":[],"max_tokens":1}`},
		{"non-string content", EndpointChatCompletions, "vendor/chat", `{"model":"vendor/chat","messages":[{"role":"user","content":[{"type":"text","text":"hello"}]}],"max_tokens":1}`},
		{"duplicate max tokens", EndpointChatCompletions, "vendor/chat", `{"model":"vendor/chat","messages":[{"role":"user","content":"hello"}],"max_tokens":1,"max_tokens":2}`},
		{"model mismatch", EndpointChatCompletions, "vendor/chat", `{"model":"vendor/other","messages":[{"role":"user","content":"hello"}],"max_tokens":1}`},
		{"unknown model", EndpointChatCompletions, "vendor/unknown", `{"model":"vendor/unknown","messages":[{"role":"user","content":"hello"}],"max_tokens":1}`},
		{"unsupported endpoint", EndpointResponses, "vendor/chat", `{"model":"vendor/chat","input":"hello","max_output_tokens":1}`},
	}
	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			if cost, err := estimator.EstimateCostMicroUSD(context.Background(), CostEstimateInput{Endpoint: test.endpoint, Model: test.model, Body: []byte(test.body)}); cost != 0 || !errors.Is(err, ErrPricingUnavailable) {
				t.Fatalf("cost=%d err=%v", cost, err)
			}
		})
	}
}

func TestCatalogEstimatorRejectsOverflow(t *testing.T) {
	catalog := pricedCatalog(t, modelcatalog.TokenPricing{InputMicroUSDPerMillionTokens: 1, OutputMicroUSDPerMillionTokens: math.MaxInt64})
	estimator, err := NewCatalogRequestCostEstimator(catalog)
	if err != nil {
		t.Fatal(err)
	}
	body := []byte(`{"model":"vendor/chat","messages":[{"role":"user","content":"hello"}],"max_tokens":2}`)
	if cost, err := estimator.EstimateCostMicroUSD(context.Background(), CostEstimateInput{Endpoint: EndpointChatCompletions, Model: "vendor/chat", Body: body}); cost != 0 || !errors.Is(err, ErrPricingUnavailable) {
		t.Fatalf("cost=%d err=%v", cost, err)
	}
}

func TestNewCatalogRequestCostEstimatorRejectsNilCatalog(t *testing.T) {
	if estimator, err := NewCatalogRequestCostEstimator(nil); estimator != nil || !errors.Is(err, ErrInvalidConfiguration) {
		t.Fatalf("estimator=%#v err=%v", estimator, err)
	}
}

func pricedCatalog(t *testing.T, pricing modelcatalog.TokenPricing) *modelcatalog.Service {
	t.Helper()
	catalog, err := modelcatalog.NewService([]modelcatalog.ConfiguredModel{{
		ID: "vendor/chat", OwnedBy: "vendor", CreatedAt: time.Unix(10, 0), Enabled: true,
		Capabilities: modelcatalog.Capabilities{TextInput: true, TextOutput: true},
		Endpoints:    modelcatalog.EndpointCapabilities{ChatCompletions: true}, Pricing: &pricing,
	}})
	if err != nil {
		t.Fatal(err)
	}
	return catalog
}

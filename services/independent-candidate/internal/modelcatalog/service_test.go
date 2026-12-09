package modelcatalog

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

func TestServiceListsOnlyEnabledModelsAuthorizedByTheKey(t *testing.T) {
	service, err := NewService([]ConfiguredModel{
		{ID: "vendor/zeta", OwnedBy: "vendor", CreatedAt: time.Unix(30, 0), Capabilities: Capabilities{TextInput: true, TextOutput: true}, Enabled: true},
		{ID: "vendor/disabled", OwnedBy: "vendor", CreatedAt: time.Unix(20, 0), Capabilities: Capabilities{TextInput: true, TextOutput: true}, Enabled: false},
		{ID: "vendor/alpha", OwnedBy: "vendor", CreatedAt: time.Unix(10, 0), Capabilities: Capabilities{ImageInput: true, TextOutput: true}, Enabled: true},
	})
	if err != nil {
		t.Fatal(err)
	}

	models, err := service.ListAuthorized(context.Background(), identity.AccessPolicy{
		Scopes: identity.ScopeGrant{All: true},
		Restrictions: &identity.Restrictions{ModelAllowlist: &identity.ModelAllowlist{
			Values: []string{"vendor/zeta", "vendor/disabled"},
		}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(models) != 1 || models[0].ID != "vendor/zeta" || models[0].Availability != AvailabilityConfigured {
		t.Fatalf("authorized models = %#v, want only configured vendor/zeta", models)
	}
}

func TestServiceReturnsStableSortedConfiguredSnapshotForUnrestrictedKey(t *testing.T) {
	service, err := NewService([]ConfiguredModel{
		{ID: "vendor/zeta", OwnedBy: "vendor", CreatedAt: time.Unix(30, 0), Capabilities: Capabilities{TextInput: true, TextOutput: true}, Enabled: true},
		{ID: "vendor/alpha", OwnedBy: "vendor", CreatedAt: time.Unix(10, 0), Capabilities: Capabilities{ImageInput: true, TextOutput: true}, Enabled: true},
	})
	if err != nil {
		t.Fatal(err)
	}
	models, err := service.ListAuthorized(context.Background(), identity.AccessPolicy{Scopes: identity.ScopeGrant{All: true}})
	if err != nil {
		t.Fatal(err)
	}
	if len(models) != 2 || models[0].ID != "vendor/alpha" || models[1].ID != "vendor/zeta" {
		t.Fatalf("models are not stable and sorted: %#v", models)
	}
	models[0].Capabilities.ImageInput = false
	again, err := service.ListAuthorized(context.Background(), identity.AccessPolicy{Scopes: identity.ScopeGrant{All: true}})
	if err != nil || !again[0].Capabilities.ImageInput {
		t.Fatalf("caller mutated configured snapshot: %#v, %v", again, err)
	}
}

func TestNewServiceRejectsAmbiguousOrInvalidConfiguredCatalog(t *testing.T) {
	valid := ConfiguredModel{ID: "vendor/model", OwnedBy: "vendor", CreatedAt: time.Unix(10, 0), Capabilities: Capabilities{TextInput: true, TextOutput: true}, Enabled: true}
	cases := [][]ConfiguredModel{
		nil,
		{{ID: "", OwnedBy: valid.OwnedBy, CreatedAt: valid.CreatedAt, Capabilities: valid.Capabilities, Enabled: true}},
		{{ID: valid.ID, OwnedBy: "", CreatedAt: valid.CreatedAt, Capabilities: valid.Capabilities, Enabled: true}},
		{{ID: valid.ID, OwnedBy: valid.OwnedBy, CreatedAt: time.Time{}, Capabilities: valid.Capabilities, Enabled: true}},
		{{ID: valid.ID, OwnedBy: valid.OwnedBy, CreatedAt: valid.CreatedAt, Enabled: true}},
		{valid, valid},
	}
	for index, models := range cases {
		service, err := NewService(models)
		if service != nil || !errors.Is(err, ErrInvalidConfiguration) {
			t.Fatalf("case %d service=%#v err=%v, want stable fail-closed result", index, service, err)
		}
	}
}

func TestServiceResolvesOnlyEnabledExplicitEndpointPricing(t *testing.T) {
	service, err := NewService([]ConfiguredModel{
		{
			ID: "vendor/chat", OwnedBy: "vendor", CreatedAt: time.Unix(10, 0),
			Capabilities: Capabilities{TextInput: true, TextOutput: true}, Enabled: true,
			Endpoints: EndpointCapabilities{ChatCompletions: true},
			Pricing:   &TokenPricing{InputMicroUSDPerMillionTokens: 150_000, OutputMicroUSDPerMillionTokens: 600_000},
		},
		{
			ID: "vendor/disabled", OwnedBy: "vendor", CreatedAt: time.Unix(20, 0),
			Capabilities: Capabilities{TextInput: true, TextOutput: true}, Enabled: false,
			Endpoints: EndpointCapabilities{ChatCompletions: true},
			Pricing:   &TokenPricing{InputMicroUSDPerMillionTokens: 1, OutputMicroUSDPerMillionTokens: 2},
		},
		{
			ID: "vendor/discovery", OwnedBy: "vendor", CreatedAt: time.Unix(30, 0),
			Capabilities: Capabilities{TextInput: true, TextOutput: true}, Enabled: true,
		},
	})
	if err != nil {
		t.Fatal(err)
	}

	pricing, err := service.ResolveTokenPricing(context.Background(), "vendor/chat", EndpointChatCompletions)
	if err != nil || pricing.InputMicroUSDPerMillionTokens != 150_000 || pricing.OutputMicroUSDPerMillionTokens != 600_000 {
		t.Fatalf("pricing=%#v err=%v", pricing, err)
	}
	for _, test := range []struct {
		model    string
		endpoint Endpoint
	}{
		{"vendor/chat", EndpointResponses},
		{"vendor/disabled", EndpointChatCompletions},
		{"vendor/discovery", EndpointChatCompletions},
		{"vendor/unknown", EndpointChatCompletions},
		{"vendor/chat", Endpoint("unknown")},
	} {
		if _, err := service.ResolveTokenPricing(context.Background(), test.model, test.endpoint); !errors.Is(err, ErrPricingUnavailable) {
			t.Fatalf("ResolveTokenPricing(%q, %q) err=%v", test.model, test.endpoint, err)
		}
	}
}

func TestNewServiceRejectsInvalidPrivatePricingConfiguration(t *testing.T) {
	base := ConfiguredModel{
		ID: "vendor/model", OwnedBy: "vendor", CreatedAt: time.Unix(10, 0),
		Capabilities: Capabilities{TextInput: true, TextOutput: true}, Enabled: true,
		Endpoints: EndpointCapabilities{ChatCompletions: true},
		Pricing:   &TokenPricing{InputMicroUSDPerMillionTokens: 1, OutputMicroUSDPerMillionTokens: 2},
	}
	negativeInput := base
	negativeInput.Pricing = &TokenPricing{InputMicroUSDPerMillionTokens: -1, OutputMicroUSDPerMillionTokens: 2}
	negativeOutput := base
	negativeOutput.Pricing = &TokenPricing{InputMicroUSDPerMillionTokens: 1, OutputMicroUSDPerMillionTokens: -2}
	pricedWithoutEndpoint := base
	pricedWithoutEndpoint.Endpoints = EndpointCapabilities{}
	endpointWithoutPricing := base
	endpointWithoutPricing.Pricing = nil

	for index, configured := range []ConfiguredModel{negativeInput, negativeOutput, pricedWithoutEndpoint, endpointWithoutPricing} {
		if service, err := NewService([]ConfiguredModel{configured}); service != nil || !errors.Is(err, ErrInvalidConfiguration) {
			t.Fatalf("case %d service=%#v err=%v", index, service, err)
		}
	}
}

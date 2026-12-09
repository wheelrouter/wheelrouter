package modelcatalog

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestServiceResolvesExplicitPerSizeImagePrice(t *testing.T) {
	configuredPricing := &ImagePricing{PerImageMicroUSD: map[string]int64{
		"1024x1024": 250_000,
		"1024x1536": 400_000,
	}}
	service, err := NewService([]ConfiguredModel{{
		ID: "vendor/image", OwnedBy: "vendor", CreatedAt: time.Unix(1, 0), Enabled: true,
		Capabilities: Capabilities{TextInput: true, ImageOutput: true},
		Endpoints:    EndpointCapabilities{ImageGeneration: true},
		ImagePricing: configuredPricing,
	}})
	if err != nil {
		t.Fatal(err)
	}

	configuredPricing.PerImageMicroUSD["1024x1024"] = 1
	price, err := service.ResolveImagePriceMicroUSD(context.Background(), "vendor/image", "1024x1024")
	if err != nil || price != 250_000 {
		t.Fatalf("price=%d err=%v", price, err)
	}
	for _, current := range []struct{ model, size string }{
		{"vendor/image", "512x512"},
		{"vendor/image", "01024x1024"},
		{"vendor/unknown", "1024x1024"},
	} {
		if _, err := service.ResolveImagePriceMicroUSD(context.Background(), current.model, current.size); !errors.Is(err, ErrPricingUnavailable) {
			t.Fatalf("ResolveImagePriceMicroUSD(%q, %q) error=%v", current.model, current.size, err)
		}
	}
}

func TestNewServiceRejectsAmbiguousImagePricing(t *testing.T) {
	valid := ConfiguredModel{
		ID: "vendor/image", OwnedBy: "vendor", CreatedAt: time.Unix(1, 0), Enabled: true,
		Capabilities: Capabilities{TextInput: true, ImageOutput: true},
		Endpoints:    EndpointCapabilities{ImageGeneration: true},
		ImagePricing: &ImagePricing{PerImageMicroUSD: map[string]int64{"1024x1024": 100}},
	}
	cases := []ConfiguredModel{
		func() ConfiguredModel { value := valid; value.ImagePricing = nil; return value }(),
		func() ConfiguredModel { value := valid; value.Endpoints.ImageGeneration = false; return value }(),
		func() ConfiguredModel {
			value := valid
			value.ImagePricing = &ImagePricing{PerImageMicroUSD: map[string]int64{}}
			return value
		}(),
		func() ConfiguredModel {
			value := valid
			value.ImagePricing = &ImagePricing{PerImageMicroUSD: map[string]int64{"1024x1024": -1}}
			return value
		}(),
		func() ConfiguredModel {
			value := valid
			value.ImagePricing = &ImagePricing{PerImageMicroUSD: map[string]int64{"01024x1024": 1}}
			return value
		}(),
		func() ConfiguredModel {
			value := valid
			value.Pricing = &TokenPricing{InputMicroUSDPerMillionTokens: 1, OutputMicroUSDPerMillionTokens: 1}
			return value
		}(),
	}
	for index, configured := range cases {
		if service, err := NewService([]ConfiguredModel{configured}); service != nil || !errors.Is(err, ErrInvalidConfiguration) {
			t.Fatalf("case %d service=%#v error=%v", index, service, err)
		}
	}
}

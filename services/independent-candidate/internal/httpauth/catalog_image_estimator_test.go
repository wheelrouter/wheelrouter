package httpauth

import (
	"context"
	"errors"
	"math"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/modelcatalog"
)

func TestCatalogEstimatorPricesImagesPerSizeAndCount(t *testing.T) {
	estimator := imageEstimator(t, map[string]int64{"1024x1024": 250_000, "1024x1536": 400_000})
	body := []byte(`{"model":"vendor/image","prompt":"a routed wheel","size":"1024x1536","n":3}`)
	cost, err := estimator.EstimateCostMicroUSD(context.Background(), CostEstimateInput{
		Endpoint: EndpointImageGeneration, Model: "vendor/image", Body: body,
	})
	if err != nil || cost != 1_200_000 {
		t.Fatalf("cost=%d error=%v", cost, err)
	}
}

func TestCatalogEstimatorAcceptsExplicitFreeImagePrice(t *testing.T) {
	estimator := imageEstimator(t, map[string]int64{"1024x1024": 0})
	body := []byte(`{"model":"vendor/image","prompt":"wheel","size":"1024x1024","n":10}`)
	if cost, err := estimator.EstimateCostMicroUSD(context.Background(), CostEstimateInput{Endpoint: EndpointImageGeneration, Model: "vendor/image", Body: body}); err != nil || cost != 0 {
		t.Fatalf("cost=%d error=%v", cost, err)
	}
}

func TestCatalogEstimatorRejectsUnpriceableImageRequests(t *testing.T) {
	estimator := imageEstimator(t, map[string]int64{"1024x1024": 100})
	cases := []struct {
		name  string
		model string
		body  []byte
	}{
		{"missing price for size", "vendor/image", []byte(`{"model":"vendor/image","prompt":"wheel","size":"1024x1536","n":1}`)},
		{"model mismatch", "vendor/image", []byte(`{"model":"vendor/other","prompt":"wheel","size":"1024x1024","n":1}`)},
		{"unknown field", "vendor/image", []byte(`{"model":"vendor/image","prompt":"wheel","size":"1024x1024","n":1,"quality":"hd"}`)},
		{"duplicate prompt", "vendor/image", []byte(`{"model":"vendor/image","prompt":"wheel","prompt":"route","size":"1024x1024","n":1}`)},
		{"missing prompt", "vendor/image", []byte(`{"model":"vendor/image","size":"1024x1024","n":1}`)},
		{"blank prompt", "vendor/image", []byte(`{"model":"vendor/image","prompt":"  ","size":"1024x1024","n":1}`)},
		{"unsupported size", "vendor/image", []byte(`{"model":"vendor/image","prompt":"wheel","size":"2048x2048","n":1}`)},
		{"fractional count", "vendor/image", []byte(`{"model":"vendor/image","prompt":"wheel","size":"1024x1024","n":1.5}`)},
		{"zero count", "vendor/image", []byte(`{"model":"vendor/image","prompt":"wheel","size":"1024x1024","n":0}`)},
		{"excessive count", "vendor/image", []byte(`{"model":"vendor/image","prompt":"wheel","size":"1024x1024","n":11}`)},
		{"invalid UTF-8", "vendor/image", append([]byte(`{"model":"vendor/image","prompt":"`), append([]byte{0xff}, []byte(`","size":"1024x1024","n":1}`)...)...)},
	}
	for _, current := range cases {
		t.Run(current.name, func(t *testing.T) {
			cost, err := estimator.EstimateCostMicroUSD(context.Background(), CostEstimateInput{Endpoint: EndpointImageGeneration, Model: current.model, Body: current.body})
			if cost != 0 || !errors.Is(err, ErrPricingUnavailable) {
				t.Fatalf("cost=%d error=%v", cost, err)
			}
		})
	}
}

func TestCatalogEstimatorRejectsImagePriceOverflow(t *testing.T) {
	estimator := imageEstimator(t, map[string]int64{"1024x1024": math.MaxInt64})
	body := []byte(`{"model":"vendor/image","prompt":"wheel","size":"1024x1024","n":2}`)
	if cost, err := estimator.EstimateCostMicroUSD(context.Background(), CostEstimateInput{Endpoint: EndpointImageGeneration, Model: "vendor/image", Body: body}); cost != 0 || !errors.Is(err, ErrPricingUnavailable) {
		t.Fatalf("cost=%d error=%v", cost, err)
	}
}

func imageEstimator(t *testing.T, prices map[string]int64) *CatalogRequestCostEstimator {
	t.Helper()
	catalog, err := modelcatalog.NewService([]modelcatalog.ConfiguredModel{{
		ID: "vendor/image", OwnedBy: "vendor", CreatedAt: time.Unix(1, 0), Enabled: true,
		Capabilities: modelcatalog.Capabilities{TextInput: true, ImageOutput: true},
		Endpoints:    modelcatalog.EndpointCapabilities{ImageGeneration: true},
		ImagePricing: &modelcatalog.ImagePricing{PerImageMicroUSD: prices},
	}})
	if err != nil {
		t.Fatal(err)
	}
	estimator, err := NewCatalogRequestCostEstimator(catalog)
	if err != nil {
		t.Fatal(err)
	}
	return estimator
}

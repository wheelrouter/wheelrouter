// Package modelcatalog provides a provider-neutral, configured model catalog.
// A configured entry is an authorization/discovery fact only; it is never
// evidence that an upstream provider is currently available.
package modelcatalog

import (
	"context"
	"errors"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

var (
	ErrInvalidConfiguration = errors.New("invalid model catalog configuration")
	ErrPricingUnavailable   = errors.New("model pricing unavailable")
)

type Availability string

const AvailabilityConfigured Availability = "configured"

type Capabilities struct {
	TextInput   bool `json:"text_input"`
	ImageInput  bool `json:"image_input"`
	TextOutput  bool `json:"text_output"`
	ImageOutput bool `json:"image_output"`
	Tools       bool `json:"tools"`
	Streaming   bool `json:"streaming"`
}

// Endpoint identifies a provider-neutral API surface whose availability is
// explicitly configured. It is not provider-health evidence.
type Endpoint string

const (
	EndpointChatCompletions Endpoint = "chat_completions"
	EndpointResponses       Endpoint = "responses"
	EndpointImageGeneration Endpoint = "image_generation"
)

type EndpointCapabilities struct {
	ChatCompletions bool
	Responses       bool
	ImageGeneration bool
}

// TokenPricing uses integer micro-USD per one million tokens. Keeping both
// the money and denominator explicit avoids floating-point authorization
// decisions. A non-nil zero value represents an explicitly free model.
type TokenPricing struct {
	InputMicroUSDPerMillionTokens  int64
	OutputMicroUSDPerMillionTokens int64
}

// ImagePricing uses integer micro-USD per generated image, keyed by the exact
// requested pixel dimensions. It is deliberately separate from token pricing:
// image authorization must never estimate an image from token rates.
type ImagePricing struct {
	PerImageMicroUSD map[string]int64
}

type ConfiguredModel struct {
	ID           string
	OwnedBy      string
	CreatedAt    time.Time
	Capabilities Capabilities
	Endpoints    EndpointCapabilities
	Pricing      *TokenPricing
	ImagePricing *ImagePricing
	Enabled      bool
}

type Model struct {
	ID           string       `json:"id"`
	Object       string       `json:"object"`
	Created      int64        `json:"created"`
	OwnedBy      string       `json:"owned_by"`
	Capabilities Capabilities `json:"capabilities"`
	Availability Availability `json:"availability"`
}

type Service struct{ configured []ConfiguredModel }

func NewService(configured []ConfiguredModel) (*Service, error) {
	if len(configured) == 0 {
		return nil, ErrInvalidConfiguration
	}
	seen := make(map[string]struct{}, len(configured))
	cloned := make([]ConfiguredModel, len(configured))
	for index, model := range configured {
		if !validName(model.ID) || !validName(model.OwnedBy) || model.CreatedAt.IsZero() || !hasCapabilities(model.Capabilities) {
			return nil, ErrInvalidConfiguration
		}
		if !validPrivateBilling(model) {
			return nil, ErrInvalidConfiguration
		}
		if _, exists := seen[model.ID]; exists {
			return nil, ErrInvalidConfiguration
		}
		seen[model.ID] = struct{}{}
		model.CreatedAt = model.CreatedAt.UTC()
		if model.Pricing != nil {
			pricing := *model.Pricing
			model.Pricing = &pricing
		}
		if model.ImagePricing != nil {
			pricing := ImagePricing{PerImageMicroUSD: make(map[string]int64, len(model.ImagePricing.PerImageMicroUSD))}
			for size, price := range model.ImagePricing.PerImageMicroUSD {
				pricing.PerImageMicroUSD[size] = price
			}
			model.ImagePricing = &pricing
		}
		cloned[index] = model
	}
	sort.Slice(cloned, func(left, right int) bool { return cloned[left].ID < cloned[right].ID })
	return &Service{configured: cloned}, nil
}

// ResolveImagePriceMicroUSD returns the configured per-image price for one
// exact size. Disabled, unknown, endpoint-incompatible and unpriced models
// remain intentionally indistinguishable.
func (service *Service) ResolveImagePriceMicroUSD(_ context.Context, modelID, size string) (int64, error) {
	if service == nil || !validName(modelID) || !validImageSizeName(size) {
		return 0, ErrPricingUnavailable
	}
	index := sort.Search(len(service.configured), func(index int) bool {
		return service.configured[index].ID >= modelID
	})
	if index >= len(service.configured) {
		return 0, ErrPricingUnavailable
	}
	model := service.configured[index]
	if model.ID != modelID || !model.Enabled || !model.Endpoints.ImageGeneration || model.ImagePricing == nil {
		return 0, ErrPricingUnavailable
	}
	price, exists := model.ImagePricing.PerImageMicroUSD[size]
	if !exists {
		return 0, ErrPricingUnavailable
	}
	return price, nil
}

// ResolveTokenPricing returns a value copy of private billing configuration.
// Discovery-only, disabled, unknown and endpoint-incompatible entries are
// intentionally indistinguishable to callers.
func (service *Service) ResolveTokenPricing(_ context.Context, modelID string, endpoint Endpoint) (TokenPricing, error) {
	if service == nil || !validName(modelID) || !validEndpoint(endpoint) {
		return TokenPricing{}, ErrPricingUnavailable
	}
	index := sort.Search(len(service.configured), func(index int) bool {
		return service.configured[index].ID >= modelID
	})
	if index >= len(service.configured) {
		return TokenPricing{}, ErrPricingUnavailable
	}
	model := service.configured[index]
	if model.ID != modelID || !model.Enabled || model.Pricing == nil || !supportsEndpoint(model.Endpoints, endpoint) {
		return TokenPricing{}, ErrPricingUnavailable
	}
	return *model.Pricing, nil
}

func (service *Service) ListAuthorized(_ context.Context, policy identity.AccessPolicy) ([]Model, error) {
	if service == nil || len(service.configured) == 0 {
		return nil, ErrInvalidConfiguration
	}
	var allowlist *identity.ModelAllowlist
	if policy.Restrictions != nil {
		allowlist = policy.Restrictions.ModelAllowlist
	}
	models := make([]Model, 0, len(service.configured))
	for _, configured := range service.configured {
		if !configured.Enabled || (allowlist != nil && !contains(allowlist.Values, configured.ID)) {
			continue
		}
		models = append(models, Model{
			ID: configured.ID, Object: "model", Created: configured.CreatedAt.Unix(), OwnedBy: configured.OwnedBy,
			Capabilities: configured.Capabilities, Availability: AvailabilityConfigured,
		})
	}
	return models, nil
}

func validName(value string) bool {
	return value != "" && len(value) <= 256 && strings.TrimSpace(value) == value
}

func hasCapabilities(value Capabilities) bool {
	return value.TextInput || value.ImageInput || value.TextOutput || value.ImageOutput || value.Tools || value.Streaming
}

func validPrivateBilling(model ConfiguredModel) bool {
	hasTokenEndpoint := model.Endpoints.ChatCompletions || model.Endpoints.Responses
	if hasTokenEndpoint != (model.Pricing != nil) {
		return false
	}
	if model.Pricing != nil && (model.Pricing.InputMicroUSDPerMillionTokens < 0 || model.Pricing.OutputMicroUSDPerMillionTokens < 0) {
		return false
	}
	if model.Endpoints.ImageGeneration != (model.ImagePricing != nil) {
		return false
	}
	if model.ImagePricing != nil {
		if len(model.ImagePricing.PerImageMicroUSD) == 0 {
			return false
		}
		for size, price := range model.ImagePricing.PerImageMicroUSD {
			if !validImageSizeName(size) || price < 0 {
				return false
			}
		}
	}
	return true
}

func validImageSizeName(value string) bool {
	if value == "" || len(value) > 32 || strings.TrimSpace(value) != value || strings.Count(value, "x") != 1 {
		return false
	}
	parts := strings.SplitN(value, "x", 2)
	width, widthErr := strconv.Atoi(parts[0])
	height, heightErr := strconv.Atoi(parts[1])
	return widthErr == nil && heightErr == nil && width > 0 && width <= 16384 && height > 0 && height <= 16384 &&
		strconv.Itoa(width) == parts[0] && strconv.Itoa(height) == parts[1]
}

func validEndpoint(endpoint Endpoint) bool {
	return endpoint == EndpointChatCompletions || endpoint == EndpointResponses || endpoint == EndpointImageGeneration
}

func supportsEndpoint(capabilities EndpointCapabilities, endpoint Endpoint) bool {
	switch endpoint {
	case EndpointChatCompletions:
		return capabilities.ChatCompletions
	case EndpointResponses:
		return capabilities.Responses
	case EndpointImageGeneration:
		return capabilities.ImageGeneration
	default:
		return false
	}
}

func contains(values []string, target string) bool {
	for _, value := range values {
		if value == target {
			return true
		}
	}
	return false
}

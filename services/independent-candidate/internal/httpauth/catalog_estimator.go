package httpauth

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"math"
	"unicode/utf8"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/modelcatalog"
)

const microUSDTokenRateDenominator int64 = 1_000_000

var ErrPricingUnavailable = errors.New("request pricing unavailable")

type privatePricingCatalog interface {
	ResolveTokenPricing(context.Context, string, modelcatalog.Endpoint) (modelcatalog.TokenPricing, error)
	ResolveImagePriceMicroUSD(context.Context, string, string) (int64, error)
}

// CatalogRequestCostEstimator derives an authorization ceiling exclusively
// from trusted catalog terms and the bounded request body. It does no I/O or
// writes and deliberately supports only request shapes with known token caps.
type CatalogRequestCostEstimator struct{ catalog privatePricingCatalog }

func NewCatalogRequestCostEstimator(catalog privatePricingCatalog) (*CatalogRequestCostEstimator, error) {
	if catalog == nil {
		return nil, ErrInvalidConfiguration
	}
	return &CatalogRequestCostEstimator{catalog: catalog}, nil
}

func (estimator *CatalogRequestCostEstimator) EstimateCostMicroUSD(ctx context.Context, input CostEstimateInput) (int64, error) {
	if estimator == nil || estimator.catalog == nil || len(input.Body) == 0 || len(input.Body) > int(maxOpenAIRequestBodyBytes) || !utf8.Valid(input.Body) {
		return 0, ErrPricingUnavailable
	}
	if input.Endpoint == EndpointImageGeneration {
		model, size, count, err := parseImageBillingCeiling(input.Body)
		if err != nil || model != input.Model {
			return 0, ErrPricingUnavailable
		}
		unitPrice, err := estimator.catalog.ResolveImagePriceMicroUSD(ctx, model, size)
		if err != nil {
			return 0, ErrPricingUnavailable
		}
		cost, ok := safeMultiply(int64(count), unitPrice)
		if !ok {
			return 0, ErrPricingUnavailable
		}
		return cost, nil
	}
	var (
		model        string
		outputTokens int64
		endpoint     modelcatalog.Endpoint
		err          error
	)
	switch input.Endpoint {
	case EndpointChatCompletions:
		model, outputTokens, err = parseChatBillingCeiling(input.Body)
		endpoint = modelcatalog.EndpointChatCompletions
	case EndpointResponses:
		model, outputTokens, err = parseResponseBillingCeiling(input.Body)
		endpoint = modelcatalog.EndpointResponses
	default:
		return 0, ErrPricingUnavailable
	}
	if err != nil || model != input.Model {
		return 0, ErrPricingUnavailable
	}
	pricing, err := estimator.catalog.ResolveTokenPricing(ctx, model, endpoint)
	if err != nil {
		return 0, ErrPricingUnavailable
	}
	// Any tokenizer token consumes at least one serialized UTF-8 byte. Using
	// the complete request size is deliberately conservative and also covers
	// role/template overhead without trusting a client-supplied token count.
	return ceilingTokenCost(int64(len(input.Body)), outputTokens, pricing)
}

func parseImageBillingCeiling(body []byte) (string, string, int, error) {
	if err := rejectDuplicateJSONNames(body); err != nil {
		return "", "", 0, ErrPricingUnavailable
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(body, &fields); err != nil || len(fields) != 4 {
		return "", "", 0, ErrPricingUnavailable
	}
	for name := range fields {
		if name != "model" && name != "prompt" && name != "size" && name != "n" {
			return "", "", 0, ErrPricingUnavailable
		}
	}
	var model string
	if err := json.Unmarshal(fields["model"], &model); err != nil || !validModel(model) {
		return "", "", 0, ErrPricingUnavailable
	}
	var prompt string
	if err := json.Unmarshal(fields["prompt"], &prompt); err != nil || !validImageBillingText(prompt) {
		return "", "", 0, ErrPricingUnavailable
	}
	var size string
	if err := json.Unmarshal(fields["size"], &size); err != nil || !validImageBillingSize(size) {
		return "", "", 0, ErrPricingUnavailable
	}
	var count int
	if err := json.Unmarshal(fields["n"], &count); err != nil || count < 1 || count > 10 {
		return "", "", 0, ErrPricingUnavailable
	}
	return model, size, count, nil
}

func validImageBillingText(value string) bool {
	if value == "" || len(value) > 64<<10 || !utf8.ValidString(value) || len(bytes.TrimSpace([]byte(value))) == 0 {
		return false
	}
	for _, char := range value {
		if (char < 0x20 && char != '\n' && char != '\r' && char != '\t') || char == 0x7f {
			return false
		}
	}
	return true
}

func validImageBillingSize(value string) bool {
	switch value {
	case "256x256", "512x512", "1024x1024", "1024x1536", "1536x1024", "1024x1792", "1792x1024":
		return true
	default:
		return false
	}
}

func parseResponseBillingCeiling(body []byte) (string, int64, error) {
	if err := rejectDuplicateJSONNames(body); err != nil {
		return "", 0, ErrPricingUnavailable
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(body, &fields); err != nil {
		return "", 0, ErrPricingUnavailable
	}
	var model string
	if err := json.Unmarshal(fields["model"], &model); err != nil || !validModel(model) {
		return "", 0, ErrPricingUnavailable
	}
	var maxOutputTokens int64
	if err := json.Unmarshal(fields["max_output_tokens"], &maxOutputTokens); err != nil || maxOutputTokens < 1 {
		return "", 0, ErrPricingUnavailable
	}
	var input string
	if err := json.Unmarshal(fields["input"], &input); err != nil || input == "" || len(input) > 64<<10 || !utf8.ValidString(input) {
		return "", 0, ErrPricingUnavailable
	}
	return model, maxOutputTokens, nil
}

type chatBillingMessage struct {
	Role    string          `json:"role"`
	Content json.RawMessage `json:"content"`
}

func parseChatBillingCeiling(body []byte) (string, int64, error) {
	if err := rejectDuplicateJSONNames(body); err != nil {
		return "", 0, ErrPricingUnavailable
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(body, &fields); err != nil {
		return "", 0, ErrPricingUnavailable
	}
	var model string
	if err := json.Unmarshal(fields["model"], &model); err != nil || !validModel(model) {
		return "", 0, ErrPricingUnavailable
	}
	var maxTokens int64
	if err := json.Unmarshal(fields["max_tokens"], &maxTokens); err != nil || maxTokens < 1 {
		return "", 0, ErrPricingUnavailable
	}
	var messages []chatBillingMessage
	if err := json.Unmarshal(fields["messages"], &messages); err != nil || len(messages) == 0 || len(messages) > 128 {
		return "", 0, ErrPricingUnavailable
	}
	for _, message := range messages {
		if !validChatBillingRole(message.Role) {
			return "", 0, ErrPricingUnavailable
		}
		var content string
		if err := json.Unmarshal(message.Content, &content); err != nil || content == "" || len(content) > 64<<10 || !utf8.ValidString(content) {
			return "", 0, ErrPricingUnavailable
		}
	}
	return model, maxTokens, nil
}

func validChatBillingRole(role string) bool {
	return role == "system" || role == "user" || role == "assistant" || role == "tool"
}

func rejectDuplicateJSONNames(body []byte) error {
	decoder := json.NewDecoder(bytes.NewReader(body))
	if err := consumeUniqueJSONValue(decoder); err != nil {
		return err
	}
	return ensureJSONEOF(decoder)
}

func consumeUniqueJSONValue(decoder *json.Decoder) error {
	token, err := decoder.Token()
	if err != nil {
		return err
	}
	delimiter, isDelimiter := token.(json.Delim)
	if !isDelimiter {
		return nil
	}
	switch delimiter {
	case '{':
		seen := make(map[string]struct{})
		for decoder.More() {
			nameToken, err := decoder.Token()
			name, ok := nameToken.(string)
			if err != nil || !ok {
				return ErrPricingUnavailable
			}
			if _, exists := seen[name]; exists {
				return ErrPricingUnavailable
			}
			seen[name] = struct{}{}
			if err := consumeUniqueJSONValue(decoder); err != nil {
				return err
			}
		}
		closing, err := decoder.Token()
		if err != nil || closing != json.Delim('}') {
			return ErrPricingUnavailable
		}
	case '[':
		for decoder.More() {
			if err := consumeUniqueJSONValue(decoder); err != nil {
				return err
			}
		}
		closing, err := decoder.Token()
		if err != nil || closing != json.Delim(']') {
			return ErrPricingUnavailable
		}
	default:
		return ErrPricingUnavailable
	}
	return nil
}

func ceilingTokenCost(inputTokens, outputTokens int64, pricing modelcatalog.TokenPricing) (int64, error) {
	inputCost, ok := safeMultiply(inputTokens, pricing.InputMicroUSDPerMillionTokens)
	if !ok {
		return 0, ErrPricingUnavailable
	}
	outputCost, ok := safeMultiply(outputTokens, pricing.OutputMicroUSDPerMillionTokens)
	if !ok || inputCost > math.MaxInt64-outputCost {
		return 0, ErrPricingUnavailable
	}
	numerator := inputCost + outputCost
	result := numerator / microUSDTokenRateDenominator
	if numerator%microUSDTokenRateDenominator != 0 {
		if result == math.MaxInt64 {
			return 0, ErrPricingUnavailable
		}
		result++
	}
	return result, nil
}

func safeMultiply(left, right int64) (int64, bool) {
	if left < 0 || right < 0 || (left != 0 && right > math.MaxInt64/left) {
		return 0, false
	}
	return left * right, true
}

var _ RequestCostEstimator = (*CatalogRequestCostEstimator)(nil)

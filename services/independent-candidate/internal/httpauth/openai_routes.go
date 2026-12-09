package httpauth

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

const maxOpenAIRequestBodyBytes int64 = 1 << 20

var ErrInvalidOpenAIRequest = errors.New("invalid OpenAI-compatible request")

type OpenAIEndpoint string

const (
	EndpointChatCompletions OpenAIEndpoint = "chat_completions"
	EndpointResponses       OpenAIEndpoint = "responses"
	EndpointImageGeneration OpenAIEndpoint = "image_generation"
)

type CostEstimateInput struct {
	Endpoint OpenAIEndpoint
	Model    string
	Body     []byte
}

// RequestCostEstimator is the trusted, read-only pricing seam. HTTP clients
// cannot submit an estimated cost; an isolated catalog/pricing implementation
// must calculate it from the parsed request. It is intentionally invoked
// before key policy authentication because estimated cost is an authorization
// input. Implementations must not perform provider calls or writes.
type RequestCostEstimator interface {
	EstimateCostMicroUSD(context.Context, CostEstimateInput) (int64, error)
}

type RequestCostEstimatorFunc func(context.Context, CostEstimateInput) (int64, error)

func (estimate RequestCostEstimatorFunc) EstimateCostMicroUSD(ctx context.Context, input CostEstimateInput) (int64, error) {
	return estimate(ctx, input)
}

type OpenAIHandlers struct {
	ChatCompletions http.Handler
	Responses       http.Handler
	ImageGeneration http.Handler
}

type openAIRoute struct {
	endpoint OpenAIEndpoint
	scope    identity.Scope
	handler  http.Handler
}

type openAIProtectedHandler struct {
	routes map[string]openAIRoute
}

// NewProtectedOpenAIHandler assembles protected handlers for the candidate's
// explicitly planned inference paths. It is intentionally separate from
// runtime.NewHandler: constructing this value does not claim that a product
// route, provider, pricing catalog or persistence adapter is operational.
func NewProtectedOpenAIHandler(authenticator APIKeyAuthenticator, estimator RequestCostEstimator, handlers OpenAIHandlers) (http.Handler, error) {
	if authenticator == nil || estimator == nil || handlers.ChatCompletions == nil || handlers.Responses == nil || handlers.ImageGeneration == nil {
		return nil, ErrInvalidConfiguration
	}

	routes := make(map[string]openAIRoute, 6)
	definitions := []struct {
		endpoint OpenAIEndpoint
		scope    string
		handler  http.Handler
		paths    []string
	}{
		{EndpointChatCompletions, "inference:chat", handlers.ChatCompletions, []string{"/v1/chat/completions", "/api/v1/chat/completions"}},
		{EndpointResponses, "inference:responses", handlers.Responses, []string{"/v1/responses", "/api/v1/responses"}},
		{EndpointImageGeneration, "inference:images", handlers.ImageGeneration, []string{"/v1/images/generations", "/api/v1/images/generations"}},
	}
	for _, definition := range definitions {
		scope, err := identity.ParseScope(definition.scope)
		if err != nil {
			return nil, ErrInvalidConfiguration
		}
		for _, path := range definition.paths {
			route := openAIRoute{endpoint: definition.endpoint, scope: scope, handler: definition.handler}
			resolver := contextRequirementsResolver{}
			boundary, err := NewBoundary(resolver, authenticator)
			if err != nil {
				return nil, ErrInvalidConfiguration
			}
			route.handler = prepareOpenAIRequirements(route, estimator, boundary.Wrap(route.handler))
			routes[path] = route
		}
	}
	return &openAIProtectedHandler{routes: routes}, nil
}

func (handler *openAIProtectedHandler) ServeHTTP(w http.ResponseWriter, request *http.Request) {
	setSecurityHeaders(w.Header())
	route, knownPath := handler.routes[request.URL.EscapedPath()]
	if !knownPath {
		http.NotFound(w, request)
		return
	}
	if request.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		writeRouteError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Method not allowed")
		return
	}
	route.handler.ServeHTTP(w, request)
}

type contextRequirementsResolver struct{}

func (contextRequirementsResolver) ResolveRequirements(ctx context.Context, _ RequestDescriptor) (RequestRequirements, error) {
	requirements, ok := requestRequirementsFromContext(ctx)
	if !ok {
		return RequestRequirements{}, ErrInvalidOpenAIRequest
	}
	return requirements, nil
}

type requestRequirementsContextKey struct{}

func withRequestRequirements(ctx context.Context, requirements RequestRequirements) context.Context {
	return context.WithValue(ctx, requestRequirementsContextKey{}, requirements)
}

func requestRequirementsFromContext(ctx context.Context) (RequestRequirements, bool) {
	requirements, ok := ctx.Value(requestRequirementsContextKey{}).(RequestRequirements)
	return requirements, ok
}

// AuthorizedOpenAIRequestFromContext exposes the credential-free identity and
// trusted admission facts installed by NewProtectedOpenAIHandler. Downstream
// execution coordinators can persist attribution and the admitted cost ceiling
// without accepting either value from a provider or HTTP payload.
func AuthorizedOpenAIRequestFromContext(ctx context.Context) (identity.AuthorizedAPIKey, RequestRequirements, bool) {
	if ctx == nil {
		return identity.AuthorizedAPIKey{}, RequestRequirements{}, false
	}
	authorized, authorizedOK := AuthorizedAPIKeyFromContext(ctx)
	requirements, requirementsOK := requestRequirementsFromContext(ctx)
	if !authorizedOK || !requirementsOK {
		return identity.AuthorizedAPIKey{}, RequestRequirements{}, false
	}
	return authorized, requirements, true
}

func prepareOpenAIRequirements(route openAIRoute, estimator RequestCostEstimator, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, request *http.Request) {
		originalBody := request.Body
		if originalBody != nil {
			defer originalBody.Close()
		}
		body, status, err := readOpenAIJSONBody(request)
		if err != nil {
			writeRouteError(w, status, "invalid_request", "Invalid request")
			return
		}
		model, err := parseOpenAIModel(body)
		if err != nil {
			writeRouteError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
			return
		}
		cost, err := estimator.EstimateCostMicroUSD(request.Context(), CostEstimateInput{
			Endpoint: route.endpoint,
			Model:    model,
			Body:     append([]byte(nil), body...),
		})
		if err != nil || cost < 0 {
			writeRouteError(w, http.StatusServiceUnavailable, "pricing_unavailable", "Request pricing unavailable")
			return
		}

		request.Body = io.NopCloser(bytes.NewReader(body))
		request.ContentLength = int64(len(body))
		requirements := RequestRequirements{RequiredScope: route.scope, Model: model, EstimatedCostMicroUSD: cost}
		next.ServeHTTP(w, request.WithContext(withRequestRequirements(request.Context(), requirements)))
	})
}

func readOpenAIJSONBody(request *http.Request) ([]byte, int, error) {
	contentTypes := request.Header.Values("Content-Type")
	if len(contentTypes) != 1 {
		return nil, http.StatusUnsupportedMediaType, ErrInvalidOpenAIRequest
	}
	mediaType, parameters, err := mime.ParseMediaType(contentTypes[0])
	if err != nil || mediaType != "application/json" {
		return nil, http.StatusUnsupportedMediaType, ErrInvalidOpenAIRequest
	}
	if charset, exists := parameters["charset"]; exists && !strings.EqualFold(charset, "utf-8") {
		return nil, http.StatusUnsupportedMediaType, ErrInvalidOpenAIRequest
	}
	for name := range parameters {
		if !strings.EqualFold(name, "charset") {
			return nil, http.StatusUnsupportedMediaType, ErrInvalidOpenAIRequest
		}
	}
	if request.ContentLength > maxOpenAIRequestBodyBytes {
		return nil, http.StatusRequestEntityTooLarge, ErrInvalidOpenAIRequest
	}
	if request.Body == nil {
		return nil, http.StatusBadRequest, ErrInvalidOpenAIRequest
	}
	body, err := io.ReadAll(io.LimitReader(request.Body, maxOpenAIRequestBodyBytes+1))
	if err != nil {
		return nil, http.StatusBadRequest, ErrInvalidOpenAIRequest
	}
	if int64(len(body)) > maxOpenAIRequestBodyBytes {
		return nil, http.StatusRequestEntityTooLarge, ErrInvalidOpenAIRequest
	}
	return body, http.StatusOK, nil
}

func parseOpenAIModel(body []byte) (string, error) {
	decoder := json.NewDecoder(bytes.NewReader(body))
	token, err := decoder.Token()
	if err != nil || token != json.Delim('{') {
		return "", ErrInvalidOpenAIRequest
	}
	seen := make(map[string]struct{})
	model := ""
	for decoder.More() {
		nameToken, err := decoder.Token()
		name, ok := nameToken.(string)
		if err != nil || !ok {
			return "", ErrInvalidOpenAIRequest
		}
		if _, duplicate := seen[name]; duplicate {
			return "", ErrInvalidOpenAIRequest
		}
		seen[name] = struct{}{}
		var value json.RawMessage
		if err := decoder.Decode(&value); err != nil {
			return "", ErrInvalidOpenAIRequest
		}
		if name == "model" {
			if err := json.Unmarshal(value, &model); err != nil {
				return "", ErrInvalidOpenAIRequest
			}
		}
	}
	if token, err = decoder.Token(); err != nil || token != json.Delim('}') {
		return "", ErrInvalidOpenAIRequest
	}
	if err := ensureJSONEOF(decoder); err != nil || !validModel(model) {
		return "", ErrInvalidOpenAIRequest
	}
	return model, nil
}

func ensureJSONEOF(decoder *json.Decoder) error {
	var extra any
	if err := decoder.Decode(&extra); !errors.Is(err, io.EOF) {
		return ErrInvalidOpenAIRequest
	}
	return nil
}

func validModel(model string) bool {
	if model == "" || len(model) > 256 || !utf8.ValidString(model) || strings.TrimSpace(model) != model {
		return false
	}
	for _, char := range model {
		if char < 0x21 || char == 0x7f {
			return false
		}
	}
	return true
}

func writeRouteError(w http.ResponseWriter, status int, code, message string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"error": map[string]string{"code": code, "message": message},
	})
}

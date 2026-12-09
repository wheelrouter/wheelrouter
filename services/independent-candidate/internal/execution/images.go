package execution

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"unicode/utf8"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/httpauth"
)

const (
	maxImageBodyBytes          int64 = 1 << 20
	maxImagePromptBytes              = 64 << 10
	maxImageRevisedPromptBytes       = 64 << 10
	maxImageURLBytes                 = 4096
	maxGeneratedImages               = 10
)

type ImageGenerationRequest struct {
	Model  string `json:"model"`
	Prompt string `json:"prompt"`
	Size   string `json:"size"`
	N      int    `json:"n"`
}

type GeneratedImage struct {
	URL           string `json:"url"`
	RevisedPrompt string `json:"revised_prompt,omitempty"`
}

type ImageGenerationResult struct {
	Created int64            `json:"created"`
	Data    []GeneratedImage `json:"data"`
}

// ImageGenerationProvider receives only the validated provider-neutral input.
// Customer credentials, HTTP headers, routing, retries and settlement remain
// outside this seam.
type ImageGenerationProvider interface {
	Generate(context.Context, ImageGenerationRequest) (ImageGenerationResult, error)
}

type ImageGenerationProviderFunc func(context.Context, ImageGenerationRequest) (ImageGenerationResult, error)

func (generate ImageGenerationProviderFunc) Generate(ctx context.Context, request ImageGenerationRequest) (ImageGenerationResult, error) {
	return generate(ctx, request)
}

type imageGenerationHandler struct{ provider ImageGenerationProvider }

func NewImageGenerationHandler(provider ImageGenerationProvider) (http.Handler, error) {
	if provider == nil {
		return nil, ErrInvalidConfiguration
	}
	return &imageGenerationHandler{provider: provider}, nil
}

func (handler *imageGenerationHandler) ServeHTTP(w http.ResponseWriter, request *http.Request) {
	setHeaders(w.Header())
	if _, ok := httpauth.AuthorizedAPIKeyFromContext(request.Context()); !ok || len(request.Header.Values("Authorization")) != 0 {
		writeError(w, http.StatusUnauthorized, "unauthorized", "Unauthorized")
		return
	}

	input, err := decodeImageGenerationRequest(request.Body)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
		return
	}
	result, err := handler.provider.Generate(request.Context(), input)
	if err != nil {
		if errors.Is(err, context.Canceled) || errors.Is(request.Context().Err(), context.Canceled) {
			writeError(w, http.StatusRequestTimeout, "request_cancelled", "Request cancelled")
			return
		}
		writeError(w, http.StatusBadGateway, "provider_unavailable", "AI provider unavailable")
		return
	}
	if !validImageGenerationResult(result, input.N) {
		writeError(w, http.StatusBadGateway, "invalid_provider_response", "Invalid AI provider response")
		return
	}

	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(result)
}

func decodeImageGenerationRequest(body io.Reader) (ImageGenerationRequest, error) {
	if body == nil {
		return ImageGenerationRequest{}, errors.New("missing body")
	}
	data, err := io.ReadAll(io.LimitReader(body, maxImageBodyBytes+1))
	if err != nil || int64(len(data)) > maxImageBodyBytes || !utf8.Valid(data) {
		return ImageGenerationRequest{}, errors.New("invalid body")
	}

	decoder := json.NewDecoder(bytes.NewReader(data))
	token, err := decoder.Token()
	if err != nil || token != json.Delim('{') {
		return ImageGenerationRequest{}, errors.New("invalid JSON object")
	}
	seen := make(map[string]struct{}, 4)
	var input ImageGenerationRequest
	for decoder.More() {
		nameToken, err := decoder.Token()
		name, ok := nameToken.(string)
		if err != nil || !ok {
			return ImageGenerationRequest{}, errors.New("invalid field name")
		}
		if _, duplicate := seen[name]; duplicate {
			return ImageGenerationRequest{}, errors.New("duplicate field")
		}
		seen[name] = struct{}{}
		switch name {
		case "model":
			err = decoder.Decode(&input.Model)
		case "prompt":
			err = decoder.Decode(&input.Prompt)
		case "size":
			err = decoder.Decode(&input.Size)
		case "n":
			err = decoder.Decode(&input.N)
		default:
			return ImageGenerationRequest{}, errors.New("unknown field")
		}
		if err != nil {
			return ImageGenerationRequest{}, errors.New("invalid field value")
		}
	}
	if token, err = decoder.Token(); err != nil || token != json.Delim('}') {
		return ImageGenerationRequest{}, errors.New("invalid JSON object")
	}
	var trailing any
	if err := decoder.Decode(&trailing); !errors.Is(err, io.EOF) {
		return ImageGenerationRequest{}, errors.New("trailing JSON")
	}
	if len(seen) != 4 || !validModel(input.Model) || !validImageText(input.Prompt, maxImagePromptBytes) {
		return ImageGenerationRequest{}, errors.New("invalid image request")
	}
	if !validImageSize(input.Size) || input.N < 1 || input.N > maxGeneratedImages {
		return ImageGenerationRequest{}, errors.New("invalid image request")
	}
	return input, nil
}

func validImageSize(value string) bool {
	switch value {
	case "256x256", "512x512", "1024x1024", "1024x1536", "1536x1024", "1024x1792", "1792x1024":
		return true
	default:
		return false
	}
}

func validImageText(value string, maximum int) bool {
	if value == "" || len(value) > maximum || !utf8.ValidString(value) || strings.TrimSpace(value) == "" {
		return false
	}
	for _, char := range value {
		if (char < 0x20 && char != '\n' && char != '\r' && char != '\t') || char == 0x7f {
			return false
		}
	}
	return true
}

func validImageGenerationResult(result ImageGenerationResult, expected int) bool {
	if result.Created < 0 || len(result.Data) != expected || len(result.Data) < 1 || len(result.Data) > maxGeneratedImages {
		return false
	}
	for _, image := range result.Data {
		if !validGeneratedImage(image) {
			return false
		}
	}
	return true
}

func validGeneratedImage(image GeneratedImage) bool {
	if image.URL == "" || len(image.URL) > maxImageURLBytes || !utf8.ValidString(image.URL) {
		return false
	}
	parsed, err := url.Parse(image.URL)
	if err != nil || parsed.Scheme != "https" || parsed.Host == "" || parsed.Opaque != "" || parsed.User != nil || parsed.Fragment != "" {
		return false
	}
	for _, char := range image.URL {
		if char < 0x21 || char == 0x7f {
			return false
		}
	}
	return image.RevisedPrompt == "" || validImageText(image.RevisedPrompt, maxImageRevisedPromptBytes)
}

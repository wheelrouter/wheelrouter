package execution

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"unicode/utf8"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/httpauth"
)

const (
	maxResponseInputBytes   = 64 << 10
	maxResponseOutputItems  = 16
	maxResponseContentItems = 16
	maxResponseOutputBytes  = 1 << 20
)

type ResponseRequest struct {
	Model           string `json:"model"`
	Input           string `json:"input"`
	MaxOutputTokens int64  `json:"max_output_tokens"`
	Stream          bool   `json:"stream,omitempty"`
}

type ResponseOutputContent struct {
	Type string `json:"type"`
	Text string `json:"text"`
}

type ResponseOutputItem struct {
	Type    string                  `json:"type"`
	Role    string                  `json:"role"`
	Content []ResponseOutputContent `json:"content"`
}

type ResponseUsage struct {
	InputTokens  int `json:"input_tokens"`
	OutputTokens int `json:"output_tokens"`
	TotalTokens  int `json:"total_tokens"`
}

type ResponseResult struct {
	ID        string               `json:"id"`
	Object    string               `json:"object"`
	CreatedAt int64                `json:"created_at"`
	Model     string               `json:"model"`
	Status    string               `json:"status"`
	Output    []ResponseOutputItem `json:"output"`
	Usage     ResponseUsage        `json:"usage"`
}

type ResponseProvider interface {
	Respond(context.Context, ResponseRequest) (ResponseResult, error)
}

type ResponseProviderFunc func(context.Context, ResponseRequest) (ResponseResult, error)

func (respond ResponseProviderFunc) Respond(ctx context.Context, request ResponseRequest) (ResponseResult, error) {
	return respond(ctx, request)
}

type responseHandler struct{ provider ResponseProvider }

func NewResponseHandler(provider ResponseProvider) (http.Handler, error) {
	if provider == nil {
		return nil, ErrInvalidConfiguration
	}
	return &responseHandler{provider: provider}, nil
}

func (handler *responseHandler) ServeHTTP(w http.ResponseWriter, request *http.Request) {
	setHeaders(w.Header())
	if _, ok := httpauth.AuthorizedAPIKeyFromContext(request.Context()); !ok || request.Header.Get("Authorization") != "" {
		writeError(w, http.StatusUnauthorized, "unauthorized", "Unauthorized")
		return
	}
	input, err := decodeResponseRequest(request.Body)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
		return
	}
	if input.Stream {
		writeError(w, http.StatusBadRequest, "streaming_not_supported", "Streaming is not supported by this endpoint")
		return
	}
	result, err := handler.provider.Respond(request.Context(), input)
	if err != nil {
		if errors.Is(err, context.Canceled) || errors.Is(request.Context().Err(), context.Canceled) {
			writeError(w, http.StatusRequestTimeout, "request_cancelled", "Request cancelled")
			return
		}
		writeError(w, http.StatusBadGateway, "provider_unavailable", "AI provider unavailable")
		return
	}
	if !validResponseResult(result, input.Model) {
		writeError(w, http.StatusBadGateway, "invalid_provider_response", "Invalid AI provider response")
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(result)
}

func decodeResponseRequest(body io.Reader) (ResponseRequest, error) {
	if body == nil {
		return ResponseRequest{}, errors.New("missing body")
	}
	data, err := io.ReadAll(io.LimitReader(body, maxChatBodyBytes+1))
	if err != nil || len(data) == 0 || int64(len(data)) > maxChatBodyBytes {
		return ResponseRequest{}, errors.New("invalid body")
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	opening, err := decoder.Token()
	if err != nil || opening != json.Delim('{') {
		return ResponseRequest{}, errors.New("invalid object")
	}
	fields := make(map[string]json.RawMessage, 4)
	for decoder.More() {
		nameToken, tokenErr := decoder.Token()
		name, ok := nameToken.(string)
		if tokenErr != nil || !ok {
			return ResponseRequest{}, errors.New("invalid field")
		}
		if _, duplicate := fields[name]; duplicate {
			return ResponseRequest{}, errors.New("duplicate field")
		}
		switch name {
		case "model", "input", "max_output_tokens", "stream":
		default:
			return ResponseRequest{}, errors.New("unknown field")
		}
		var value json.RawMessage
		if err := decoder.Decode(&value); err != nil {
			return ResponseRequest{}, errors.New("invalid value")
		}
		fields[name] = value
	}
	closing, err := decoder.Token()
	if err != nil || closing != json.Delim('}') {
		return ResponseRequest{}, errors.New("invalid object")
	}
	var extra any
	if err := decoder.Decode(&extra); !errors.Is(err, io.EOF) {
		return ResponseRequest{}, errors.New("trailing JSON")
	}
	var request ResponseRequest
	if json.Unmarshal(fields["model"], &request.Model) != nil || json.Unmarshal(fields["input"], &request.Input) != nil || json.Unmarshal(fields["max_output_tokens"], &request.MaxOutputTokens) != nil {
		return ResponseRequest{}, errors.New("invalid required field")
	}
	if value, exists := fields["stream"]; exists {
		var stream *bool
		if json.Unmarshal(value, &stream) != nil || stream == nil {
			return ResponseRequest{}, errors.New("invalid stream")
		}
		request.Stream = *stream
	}
	if !validModel(request.Model) || request.Input == "" || len(request.Input) > maxResponseInputBytes || !utf8.ValidString(request.Input) || request.MaxOutputTokens < 1 {
		return ResponseRequest{}, errors.New("invalid request")
	}
	return request, nil
}

func validResponseResult(result ResponseResult, model string) bool {
	if result.ID == "" || len(result.ID) > 256 || !utf8.ValidString(result.ID) || result.Object != "response" || result.CreatedAt < 0 || result.Model != model || result.Status != "completed" || len(result.Output) == 0 || len(result.Output) > maxResponseOutputItems {
		return false
	}
	if result.Usage.InputTokens < 0 || result.Usage.OutputTokens < 0 || result.Usage.TotalTokens != result.Usage.InputTokens+result.Usage.OutputTokens {
		return false
	}
	totalOutputBytes := 0
	for _, item := range result.Output {
		if item.Type != "message" || item.Role != "assistant" || len(item.Content) == 0 || len(item.Content) > maxResponseContentItems {
			return false
		}
		for _, content := range item.Content {
			if content.Type != "output_text" || content.Text == "" || len(content.Text) > maxChatContentBytes || !utf8.ValidString(content.Text) {
				return false
			}
			totalOutputBytes += len(content.Text)
			if totalOutputBytes > maxResponseOutputBytes {
				return false
			}
		}
	}
	return true
}

// ValidateResponseResult lets trusted execution coordinators verify the exact
// response contract before recording an irreversible settlement. HTTP handlers
// perform the same validation again at their serialization boundary.
func ValidateResponseResult(result ResponseResult, model string) bool {
	return validResponseResult(result, model)
}

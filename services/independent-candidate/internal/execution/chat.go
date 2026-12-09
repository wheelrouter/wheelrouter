// Package execution contains provider-neutral inference execution seams for
// the independent candidate. It performs no routing, retry, settlement, or
// provider discovery by itself.
package execution

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/httpauth"
)

const (
	maxChatBodyBytes    int64 = 1 << 20
	maxChatMessages           = 128
	maxChatContentBytes       = 64 << 10
)

var (
	ErrInvalidConfiguration = errors.New("invalid chat execution configuration")
	ErrProviderUnavailable  = errors.New("chat provider unavailable")
)

type ChatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type ChatRequest struct {
	Model     string        `json:"model"`
	Messages  []ChatMessage `json:"messages"`
	MaxTokens int64         `json:"max_tokens"`
	Stream    bool          `json:"stream,omitempty"`
}

type ChatChoice struct {
	Index   int         `json:"index"`
	Message ChatMessage `json:"message"`
}

type ChatUsage struct {
	PromptTokens     int `json:"prompt_tokens"`
	CompletionTokens int `json:"completion_tokens"`
	TotalTokens      int `json:"total_tokens"`
}

type ChatCompletion struct {
	ID      string       `json:"id"`
	Object  string       `json:"object"`
	Created int64        `json:"created"`
	Model   string       `json:"model"`
	Choices []ChatChoice `json:"choices"`
	Usage   ChatUsage    `json:"usage"`
}

// ChatProvider is called exactly once for each admitted request. Implementors
// receive no customer credential, HTTP headers, or mutable identity object.
type ChatProvider interface {
	Complete(context.Context, ChatRequest) (ChatCompletion, error)
}

type ChatProviderFunc func(context.Context, ChatRequest) (ChatCompletion, error)

func (complete ChatProviderFunc) Complete(ctx context.Context, request ChatRequest) (ChatCompletion, error) {
	return complete(ctx, request)
}

type chatHandler struct{ provider ChatProvider }

func NewChatHandler(provider ChatProvider) (http.Handler, error) {
	if provider == nil {
		return nil, ErrInvalidConfiguration
	}
	return &chatHandler{provider: provider}, nil
}

func (handler *chatHandler) ServeHTTP(w http.ResponseWriter, request *http.Request) {
	setHeaders(w.Header())
	if _, ok := httpauth.AuthorizedAPIKeyFromContext(request.Context()); !ok || request.Header.Get("Authorization") != "" {
		writeError(w, http.StatusUnauthorized, "unauthorized", "Unauthorized")
		return
	}
	input, err := decodeChatRequest(request.Body)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
		return
	}
	if input.Stream {
		writeError(w, http.StatusBadRequest, "streaming_not_supported", "Streaming is not supported by this endpoint")
		return
	}
	completion, err := handler.provider.Complete(request.Context(), input)
	if err != nil {
		if errors.Is(err, context.Canceled) || errors.Is(request.Context().Err(), context.Canceled) {
			writeError(w, http.StatusRequestTimeout, "request_cancelled", "Request cancelled")
			return
		}
		writeError(w, http.StatusBadGateway, "provider_unavailable", "AI provider unavailable")
		return
	}
	if !validCompletion(completion, input.Model) {
		writeError(w, http.StatusBadGateway, "invalid_provider_response", "Invalid AI provider response")
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(completion)
}

func decodeChatRequest(body io.Reader) (ChatRequest, error) {
	if body == nil {
		return ChatRequest{}, errors.New("missing body")
	}
	limited := io.LimitReader(body, maxChatBodyBytes+1)
	data, err := io.ReadAll(limited)
	if err != nil || int64(len(data)) > maxChatBodyBytes {
		return ChatRequest{}, errors.New("invalid body")
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	var request ChatRequest
	if err := decoder.Decode(&request); err != nil {
		return ChatRequest{}, err
	}
	var extra any
	if err := decoder.Decode(&extra); !errors.Is(err, io.EOF) {
		return ChatRequest{}, errors.New("trailing JSON")
	}
	if !validModel(request.Model) || request.MaxTokens < 1 || len(request.Messages) == 0 || len(request.Messages) > maxChatMessages {
		return ChatRequest{}, errors.New("invalid request")
	}
	for _, message := range request.Messages {
		if !validMessage(message) {
			return ChatRequest{}, errors.New("invalid message")
		}
	}
	return request, nil
}

func validModel(value string) bool {
	if value == "" || len(value) > 256 || !utf8.ValidString(value) || strings.TrimSpace(value) != value {
		return false
	}
	for _, char := range value {
		if char < 0x21 || char == 0x7f {
			return false
		}
	}
	return true
}

func validMessage(message ChatMessage) bool {
	if message.Content == "" || len(message.Content) > maxChatContentBytes || !utf8.ValidString(message.Content) {
		return false
	}
	switch message.Role {
	case "system", "user", "assistant", "tool":
		return true
	default:
		return false
	}
}

func validCompletion(completion ChatCompletion, model string) bool {
	if completion.ID == "" || len(completion.ID) > 256 || !utf8.ValidString(completion.ID) || completion.Object != "chat.completion" || completion.Created < 0 || completion.Model != model || len(completion.Choices) == 0 || len(completion.Choices) > maxChatMessages {
		return false
	}
	if completion.Usage.PromptTokens < 0 || completion.Usage.CompletionTokens < 0 || completion.Usage.TotalTokens != completion.Usage.PromptTokens+completion.Usage.CompletionTokens {
		return false
	}
	for index, choice := range completion.Choices {
		if choice.Index != index || choice.Message.Role != "assistant" || !validMessage(choice.Message) {
			return false
		}
	}
	return true
}

// ValidateChatCompletion lets trusted execution coordinators verify the exact
// response contract before recording an irreversible settlement. HTTP handlers
// perform the same validation again at their serialization boundary.
func ValidateChatCompletion(completion ChatCompletion, model string) bool {
	return validCompletion(completion, model)
}

func setHeaders(header http.Header) {
	header.Set("Cache-Control", "no-store")
	header.Set("Pragma", "no-cache")
	header.Set("X-Content-Type-Options", "nosniff")
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]any{"error": map[string]string{"code": code, "message": message}})
}

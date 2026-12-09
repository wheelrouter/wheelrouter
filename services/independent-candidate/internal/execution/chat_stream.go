package execution

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"unicode/utf8"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/httpauth"
)

type ChatDelta struct {
	Role    string `json:"role,omitempty"`
	Content string `json:"content,omitempty"`
}

type ChatChunkChoice struct {
	Index        int       `json:"index"`
	Delta        ChatDelta `json:"delta"`
	FinishReason *string   `json:"finish_reason"`
}

type ChatCompletionChunk struct {
	ID      string            `json:"id"`
	Object  string            `json:"object"`
	Created int64             `json:"created"`
	Model   string            `json:"model"`
	Choices []ChatChunkChoice `json:"choices"`
}

// ChatStream is a single provider attempt. Next must observe ctx cancellation;
// io.EOF means a clean end. Close must be safe after any Next result.
type ChatStream interface {
	Next(context.Context) (ChatCompletionChunk, error)
	Close() error
}

type ChatStreamProvider interface {
	Stream(context.Context, ChatRequest) (ChatStream, error)
}

type chatStreamHandler struct{ provider ChatStreamProvider }

func NewChatStreamHandler(provider ChatStreamProvider) (http.Handler, error) {
	if provider == nil {
		return nil, ErrInvalidConfiguration
	}
	return &chatStreamHandler{provider: provider}, nil
}

func (handler *chatStreamHandler) ServeHTTP(w http.ResponseWriter, request *http.Request) {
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
	if !input.Stream {
		writeError(w, http.StatusBadRequest, "streaming_required", "Streaming must be enabled for this endpoint")
		return
	}
	stream, err := handler.provider.Stream(request.Context(), input)
	if err != nil || stream == nil {
		if stream != nil {
			_ = stream.Close()
		}
		writeStreamStartError(w, request, err)
		return
	}
	defer stream.Close()

	wrote := false
	for {
		chunk, nextErr := stream.Next(request.Context())
		if errors.Is(nextErr, io.EOF) {
			if !wrote {
				writeError(w, http.StatusBadGateway, "invalid_provider_response", "Invalid AI provider response")
				return
			}
			_, _ = io.WriteString(w, "data: [DONE]\n\n")
			flush(w)
			return
		}
		if nextErr != nil {
			if !wrote {
				writeStreamStartError(w, request, nextErr)
			}
			return
		}
		if !validChunk(chunk, input.Model) {
			if !wrote {
				writeError(w, http.StatusBadGateway, "invalid_provider_response", "Invalid AI provider response")
			}
			return
		}
		encoded, encodeErr := json.Marshal(chunk)
		if encodeErr != nil {
			if !wrote {
				writeError(w, http.StatusBadGateway, "invalid_provider_response", "Invalid AI provider response")
			}
			return
		}
		if !wrote {
			w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
			w.WriteHeader(http.StatusOK)
			wrote = true
		}
		if _, err := w.Write(append(append([]byte("data: "), encoded...), '\n', '\n')); err != nil {
			return
		}
		flush(w)
	}
}

func writeStreamStartError(w http.ResponseWriter, request *http.Request, err error) {
	if errors.Is(err, context.Canceled) || errors.Is(request.Context().Err(), context.Canceled) {
		writeError(w, http.StatusRequestTimeout, "request_cancelled", "Request cancelled")
		return
	}
	writeError(w, http.StatusBadGateway, "provider_unavailable", "AI provider unavailable")
}

func validChunk(chunk ChatCompletionChunk, model string) bool {
	if chunk.ID == "" || len(chunk.ID) > 256 || !utf8.ValidString(chunk.ID) || chunk.Object != "chat.completion.chunk" || chunk.Created < 0 || chunk.Model != model || len(chunk.Choices) == 0 || len(chunk.Choices) > maxChatMessages {
		return false
	}
	for _, choice := range chunk.Choices {
		if choice.Index < 0 || (choice.Delta.Role != "" && choice.Delta.Role != "assistant") || len(choice.Delta.Content) > maxChatContentBytes || !utf8.ValidString(choice.Delta.Content) {
			return false
		}
		if choice.FinishReason != nil && !utf8.ValidString(*choice.FinishReason) {
			return false
		}
		if choice.Delta.Role == "" && choice.Delta.Content == "" && choice.FinishReason == nil {
			return false
		}
	}
	return true
}

func flush(w http.ResponseWriter) {
	if flusher, ok := w.(http.Flusher); ok {
		flusher.Flush()
	}
}

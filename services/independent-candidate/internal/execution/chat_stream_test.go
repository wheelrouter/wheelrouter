package execution

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/httpauth"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

type streamStep struct {
	chunk ChatCompletionChunk
	err   error
}

type testChatStream struct {
	steps      []streamStep
	index      int
	closed     bool
	cancelSeen bool
}

func (stream *testChatStream) Next(ctx context.Context) (ChatCompletionChunk, error) {
	if ctx.Err() != nil {
		stream.cancelSeen = true
		return ChatCompletionChunk{}, ctx.Err()
	}
	if stream.index >= len(stream.steps) {
		return ChatCompletionChunk{}, io.EOF
	}
	step := stream.steps[stream.index]
	stream.index++
	return step.chunk, step.err
}

func (stream *testChatStream) Close() error { stream.closed = true; return nil }

type testStreamProvider struct {
	stream  ChatStream
	err     error
	calls   int
	request ChatRequest
}

func (provider *testStreamProvider) Stream(_ context.Context, request ChatRequest) (ChatStream, error) {
	provider.calls++
	provider.request = request
	return provider.stream, provider.err
}

func protectedStreamingHandler(t *testing.T, provider ChatStreamProvider) http.Handler {
	t.Helper()
	streaming, err := NewChatStreamHandler(provider)
	if err != nil {
		t.Fatal(err)
	}
	subject, _ := identity.ParseSubjectID("sub_11111111111111111111111111111111")
	key, _ := identity.ParseKeyID("key_22222222222222222222222222222222")
	authenticator := &testAuthenticator{result: identity.AuthorizedAPIKey{ID: key, SubjectID: subject, Policy: identity.AccessPolicy{Scopes: identity.ScopeGrant{All: true}}}}
	handler, err := httpauth.NewProtectedOpenAIHandler(authenticator, httpauth.RequestCostEstimatorFunc(func(context.Context, httpauth.CostEstimateInput) (int64, error) {
		return 5, nil
	}), httpauth.OpenAIHandlers{ChatCompletions: streaming, Responses: http.NotFoundHandler(), ImageGeneration: http.NotFoundHandler()})
	if err != nil {
		t.Fatal(err)
	}
	return handler
}

func TestChatStreamingWritesCanonicalFramesAndDone(t *testing.T) {
	finish := "stop"
	stream := &testChatStream{steps: []streamStep{
		{chunk: testChunk(ChatDelta{Role: "assistant"}, nil)},
		{chunk: testChunk(ChatDelta{Content: "hello"}, nil)},
		{chunk: testChunk(ChatDelta{}, &finish)},
	}}
	provider := &testStreamProvider{stream: stream}
	response := performStreamingRequest(t, protectedStreamingHandler(t, provider), context.Background())
	if response.Code != http.StatusOK || response.Header().Get("Content-Type") != "text/event-stream; charset=utf-8" || provider.calls != 1 || !provider.request.Stream || !stream.closed {
		t.Fatalf("status=%d type=%q calls=%d request=%#v closed=%v", response.Code, response.Header().Get("Content-Type"), provider.calls, provider.request, stream.closed)
	}
	body := response.Body.String()
	if strings.Count(body, "data: {") != 3 || !strings.HasSuffix(body, "data: [DONE]\n\n") {
		t.Fatalf("invalid SSE body: %q", body)
	}
}

func TestChatStreamingCancelsProviderBeforeFirstWrite(t *testing.T) {
	stream := &testChatStream{}
	provider := &testStreamProvider{stream: stream}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	response := performStreamingRequest(t, protectedStreamingHandler(t, provider), ctx)
	if response.Code != http.StatusRequestTimeout || provider.calls != 1 || !stream.cancelSeen || !stream.closed || !strings.Contains(response.Body.String(), "request_cancelled") {
		t.Fatalf("status=%d calls=%d cancel=%v closed=%v body=%s", response.Code, provider.calls, stream.cancelSeen, stream.closed, response.Body.String())
	}
}

func TestChatStreamingDoesNotForgeDoneAfterPartialFailure(t *testing.T) {
	stream := &testChatStream{steps: []streamStep{{chunk: testChunk(ChatDelta{Content: "partial"}, nil)}, {err: errors.New("upstream secret")}}}
	provider := &testStreamProvider{stream: stream}
	response := performStreamingRequest(t, protectedStreamingHandler(t, provider), context.Background())
	if response.Code != http.StatusOK || strings.Contains(response.Body.String(), "[DONE]") || strings.Contains(response.Body.String(), "secret") || !stream.closed {
		t.Fatalf("status=%d body=%q closed=%v", response.Code, response.Body.String(), stream.closed)
	}
}

func TestChatStreamingNormalizesFailureBeforeFirstWrite(t *testing.T) {
	provider := &testStreamProvider{err: errors.New("provider secret")}
	response := performStreamingRequest(t, protectedStreamingHandler(t, provider), context.Background())
	if response.Code != http.StatusBadGateway || !strings.Contains(response.Body.String(), "provider_unavailable") || strings.Contains(response.Body.String(), "secret") || provider.calls != 1 {
		t.Fatalf("status=%d calls=%d body=%q", response.Code, provider.calls, response.Body.String())
	}
}

func TestChatStreamingClosesProviderStreamReturnedWithError(t *testing.T) {
	stream := &testChatStream{}
	provider := &testStreamProvider{stream: stream, err: errors.New("provider secret")}
	response := performStreamingRequest(t, protectedStreamingHandler(t, provider), context.Background())
	if response.Code != http.StatusBadGateway || !stream.closed || provider.calls != 1 || strings.Contains(response.Body.String(), "secret") {
		t.Fatalf("status=%d calls=%d closed=%v body=%q", response.Code, provider.calls, stream.closed, response.Body.String())
	}
}

func TestChatStreamingRejectsInvalidUTF8ChunkBeforeWriting(t *testing.T) {
	stream := &testChatStream{steps: []streamStep{{chunk: testChunk(ChatDelta{Content: string([]byte{0xff})}, nil)}}}
	provider := &testStreamProvider{stream: stream}
	response := performStreamingRequest(t, protectedStreamingHandler(t, provider), context.Background())
	if response.Code != http.StatusBadGateway || !stream.closed || !strings.Contains(response.Body.String(), "invalid_provider_response") || strings.Contains(response.Body.String(), "data:") {
		t.Fatalf("status=%d closed=%v body=%q", response.Code, stream.closed, response.Body.String())
	}
}

func TestChatStreamingRequiresProvider(t *testing.T) {
	if _, err := NewChatStreamHandler(nil); !errors.Is(err, ErrInvalidConfiguration) {
		t.Fatalf("error=%v", err)
	}
}

func performStreamingRequest(t *testing.T, handler http.Handler, ctx context.Context) *httptest.ResponseRecorder {
	t.Helper()
	request := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(`{"model":"openai/test","messages":[{"role":"user","content":"hello"}],"max_tokens":7,"stream":true}`)).WithContext(ctx)
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Authorization", "Bearer wrr_key_22222222222222222222222222222222_secret")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	return response
}

func testChunk(delta ChatDelta, finish *string) ChatCompletionChunk {
	return ChatCompletionChunk{ID: "chatcmpl_test", Object: "chat.completion.chunk", Created: 1, Model: "openai/test", Choices: []ChatChunkChoice{{Index: 0, Delta: delta, FinishReason: finish}}}
}

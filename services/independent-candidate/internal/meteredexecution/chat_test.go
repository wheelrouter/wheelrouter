package meteredexecution

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/execution"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/httpauth"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageledger"
)

func TestChatCoordinatorSettlesStrictMeteredReceipt(t *testing.T) {
	ledger := testLedger(t)
	provider := &testMeteredChatProvider{result: validMeteredResult()}
	coordinator := testCoordinator(t, ledger, sequenceIDs("request_1", "attempt_1", "receipt_1"), provider)

	completion, err := coordinator.Complete(authorizedContext(t, 500), validChatRequest())
	if err != nil || completion.ID != "chatcmpl_1" || provider.calls.Load() != 1 {
		t.Fatalf("completion=%#v error=%v calls=%d", completion, err, provider.calls.Load())
	}
	record, err := ledger.Get(context.Background(), "request_1")
	if err != nil || record.State != usageledger.StateSettled || record.SubjectID != testSubject(t) || record.KeyID != testKey(t) || record.ReservedMicroUSD != 500 {
		t.Fatalf("record=%#v error=%v", record, err)
	}
	want := usageledger.SettlementReceipt{ReceiptID: "receipt_1", AttemptID: "attempt_1", ProviderRequestID: "provider_request_1", InputTokens: 3, OutputTokens: 2, AmountMicroUSD: 100}
	if record.Settlement == nil || *record.Settlement != want || record.Provider != "provider-a" {
		t.Fatalf("settlement=%#v provider=%q", record.Settlement, record.Provider)
	}
}

func TestChatCoordinatorReleasesOnlyDefinitelyUndispatchedFailure(t *testing.T) {
	ledger := testLedger(t)
	provider := &testMeteredChatProvider{}
	coordinator := testCoordinator(t, ledger, &testIDs{values: map[IDKind][]string{IDRequest: {"request_release"}}, errKind: IDAttempt}, provider)

	_, err := coordinator.Complete(authorizedContext(t, 500), validChatRequest())
	if !errors.Is(err, ErrIdentifierUnavailable) || provider.calls.Load() != 0 {
		t.Fatalf("error=%v calls=%d", err, provider.calls.Load())
	}
	record, getErr := ledger.Get(context.Background(), "request_release")
	if getErr != nil || record.State != usageledger.StateReleased {
		t.Fatalf("record=%#v error=%v", record, getErr)
	}
}

func TestChatCoordinatorMarksProviderFailureAndInvalidReceiptAmbiguous(t *testing.T) {
	tests := []struct {
		name     string
		provider *testMeteredChatProvider
		wantErr  error
	}{
		{name: "provider error", provider: &testMeteredChatProvider{err: errors.New("secret upstream failure")}, wantErr: ErrProviderAmbiguous},
		{name: "missing receipt", provider: &testMeteredChatProvider{result: MeteredChatResult{Completion: validMeteredResult().Completion}}, wantErr: ErrInvalidReceipt},
		{name: "mismatched tokens", provider: &testMeteredChatProvider{result: func() MeteredChatResult { result := validMeteredResult(); result.Receipt.OutputTokens++; return result }()}, wantErr: ErrInvalidReceipt},
		{name: "malformed completion", provider: &testMeteredChatProvider{result: func() MeteredChatResult {
			result := validMeteredResult()
			result.Completion.Choices[0].Message.Role = "user"
			return result
		}()}, wantErr: ErrInvalidReceipt},
	}
	for index, current := range tests {
		t.Run(current.name, func(t *testing.T) {
			ledger := testLedger(t)
			requestID := "request_ambiguous_" + string(rune('a'+index))
			coordinator := testCoordinator(t, ledger, sequenceIDs(requestID, "attempt_1", "receipt_1"), current.provider)
			_, err := coordinator.Complete(authorizedContext(t, 500), validChatRequest())
			if !errors.Is(err, current.wantErr) || current.provider.calls.Load() != 1 {
				t.Fatalf("error=%v calls=%d", err, current.provider.calls.Load())
			}
			record, getErr := ledger.Get(context.Background(), requestID)
			if getErr != nil || record.State != usageledger.StatePending || record.AttemptID != "attempt_1" {
				t.Fatalf("record=%#v error=%v", record, getErr)
			}
		})
	}
}

func TestChatCoordinatorCancellationAfterDispatchRemainsAmbiguous(t *testing.T) {
	ledger := testLedger(t)
	ctx, cancel := context.WithCancel(authorizedContext(t, 500))
	provider := &testMeteredChatProvider{complete: func(context.Context, execution.ChatRequest) (MeteredChatResult, error) {
		cancel()
		return MeteredChatResult{}, context.Canceled
	}}
	coordinator := testCoordinator(t, ledger, sequenceIDs("request_cancel", "attempt_cancel", "receipt_cancel"), provider)

	_, err := coordinator.Complete(ctx, validChatRequest())
	if !errors.Is(err, context.Canceled) || !errors.Is(err, ErrProviderAmbiguous) || provider.calls.Load() != 1 {
		t.Fatalf("error=%v calls=%d", err, provider.calls.Load())
	}
	record, getErr := ledger.Get(context.Background(), "request_cancel")
	if getErr != nil || record.State != usageledger.StatePending {
		t.Fatalf("record=%#v error=%v", record, getErr)
	}
}

func TestChatCoordinatorConcurrentDuplicateRequestDispatchesOnce(t *testing.T) {
	ledger := testLedger(t)
	provider := &testMeteredChatProvider{result: validMeteredResult()}
	coordinator := testCoordinator(t, ledger, &testIDs{values: map[IDKind][]string{
		IDRequest: {"request_same", "request_same"},
		IDAttempt: {"attempt_a", "attempt_b"},
		IDReceipt: {"receipt_a", "receipt_b"},
	}, errKind: "none"}, provider)
	ctx := authorizedContext(t, 500)
	start := make(chan struct{})
	errorsOut := make(chan error, 2)
	for range 2 {
		go func() {
			<-start
			_, err := coordinator.Complete(ctx, validChatRequest())
			errorsOut <- err
		}()
	}
	close(start)
	first, second := <-errorsOut, <-errorsOut
	if (first == nil) == (second == nil) || provider.calls.Load() != 1 {
		t.Fatalf("errors=(%v, %v) provider calls=%d", first, second, provider.calls.Load())
	}
	record, err := ledger.Get(context.Background(), "request_same")
	if err != nil || record.State != usageledger.StateSettled {
		t.Fatalf("record=%#v error=%v", record, err)
	}
}

func TestChatCoordinatorSettledRequestIsIdempotentWithoutRedispatch(t *testing.T) {
	ledger := testLedger(t)
	provider := &testMeteredChatProvider{result: validMeteredResult()}
	ids := &testIDs{values: map[IDKind][]string{
		IDRequest: {"request_idempotent", "request_idempotent"},
		IDAttempt: {"attempt_once"},
		IDReceipt: {"receipt_once"},
	}, errKind: "none"}
	coordinator := testCoordinator(t, ledger, ids, provider)
	ctx := authorizedContext(t, 500)
	if _, err := coordinator.Complete(ctx, validChatRequest()); err != nil {
		t.Fatal(err)
	}
	if _, err := coordinator.Complete(ctx, validChatRequest()); !errors.Is(err, ErrAlreadyProcessed) {
		t.Fatalf("repeat error=%v, want already processed", err)
	}
	if provider.calls.Load() != 1 {
		t.Fatalf("provider calls=%d, want one", provider.calls.Load())
	}
}

func TestChatCoordinatorRejectsMissingAuthorizationBeforeLedgerOrProvider(t *testing.T) {
	ledger := testLedger(t)
	provider := &testMeteredChatProvider{result: validMeteredResult()}
	coordinator := testCoordinator(t, ledger, sequenceIDs("request_1", "attempt_1", "receipt_1"), provider)
	if _, err := coordinator.Complete(context.Background(), validChatRequest()); !errors.Is(err, ErrUnauthorized) || provider.calls.Load() != 0 {
		t.Fatalf("error=%v calls=%d", err, provider.calls.Load())
	}
	if _, err := ledger.Get(context.Background(), "request_1"); !errors.Is(err, usageledger.ErrNotFound) {
		t.Fatalf("ledger error=%v, want not found", err)
	}
}

func TestNewChatCoordinatorRejectsIncompleteDependencies(t *testing.T) {
	ledger := testLedger(t)
	ids := sequenceIDs("request_1", "attempt_1", "receipt_1")
	provider := &testMeteredChatProvider{}
	tests := []struct {
		ledger   UsageLedger
		ids      IDGenerator
		provider MeteredChatProvider
		name     string
	}{
		{ids: ids, provider: provider, name: "provider-a"},
		{ledger: ledger, provider: provider, name: "provider-a"},
		{ledger: ledger, ids: ids, name: "provider-a"},
		{ledger: ledger, ids: ids, provider: provider},
	}
	for index, current := range tests {
		coordinator, err := NewChatCoordinator(current.ledger, current.ids, current.provider, current.name)
		if coordinator != nil || !errors.Is(err, ErrInvalidConfiguration) {
			t.Fatalf("case %d coordinator=%#v error=%v", index, coordinator, err)
		}
	}
}

type testMeteredChatProvider struct {
	result   MeteredChatResult
	err      error
	complete func(context.Context, execution.ChatRequest) (MeteredChatResult, error)
	calls    atomic.Int64
}

func (provider *testMeteredChatProvider) CompleteMetered(ctx context.Context, request execution.ChatRequest) (MeteredChatResult, error) {
	provider.calls.Add(1)
	if provider.complete != nil {
		return provider.complete(ctx, request)
	}
	return provider.result, provider.err
}

type testIDs struct {
	mu      sync.Mutex
	values  map[IDKind][]string
	indices map[IDKind]int
	errKind IDKind
}

func sequenceIDs(request, attempt, receipt string) *testIDs {
	return &testIDs{values: map[IDKind][]string{IDRequest: {request}, IDAttempt: {attempt}, IDReceipt: {receipt}}, errKind: "none"}
}

func (ids *testIDs) NewID(kind IDKind) (string, error) {
	ids.mu.Lock()
	defer ids.mu.Unlock()
	if kind == ids.errKind {
		return "", errors.New("entropy unavailable")
	}
	if ids.indices == nil {
		ids.indices = make(map[IDKind]int)
	}
	index := ids.indices[kind]
	if index >= len(ids.values[kind]) {
		return "", errors.New("unexpected identifier request")
	}
	value := ids.values[kind][index]
	ids.indices[kind]++
	return value, nil
}

func testCoordinator(t *testing.T, ledger UsageLedger, ids IDGenerator, provider MeteredChatProvider) *ChatCoordinator {
	t.Helper()
	coordinator, err := NewChatCoordinator(ledger, ids, provider, "provider-a")
	if err != nil {
		t.Fatal(err)
	}
	return coordinator
}

func testLedger(t *testing.T) *usageledger.Ledger {
	t.Helper()
	ledger, err := usageledger.NewLedger(func() time.Time { return time.Unix(1, 0) })
	if err != nil {
		t.Fatal(err)
	}
	return ledger
}

func validChatRequest() execution.ChatRequest {
	return execution.ChatRequest{Model: "openai/test", Messages: []execution.ChatMessage{{Role: "user", Content: "hello"}}, MaxTokens: 8}
}

func validMeteredResult() MeteredChatResult {
	return MeteredChatResult{
		Completion: execution.ChatCompletion{
			ID: "chatcmpl_1", Object: "chat.completion", Created: 1, Model: "openai/test",
			Choices: []execution.ChatChoice{{Index: 0, Message: execution.ChatMessage{Role: "assistant", Content: "ready"}}},
			Usage:   execution.ChatUsage{PromptTokens: 3, CompletionTokens: 2, TotalTokens: 5},
		},
		Receipt: &ProviderUsageReceipt{ProviderRequestID: "provider_request_1", InputTokens: 3, OutputTokens: 2, AmountMicroUSD: 100},
	}
}

func authorizedContext(t *testing.T, estimatedCost int64) context.Context {
	t.Helper()
	var captured context.Context
	authenticator := testAuthenticator{authorized: identity.AuthorizedAPIKey{ID: testKey(t), SubjectID: testSubject(t), Policy: identity.AccessPolicy{Scopes: identity.ScopeGrant{All: true}}}}
	handler, err := httpauth.NewProtectedOpenAIHandler(authenticator, httpauth.RequestCostEstimatorFunc(func(context.Context, httpauth.CostEstimateInput) (int64, error) {
		return estimatedCost, nil
	}), httpauth.OpenAIHandlers{
		ChatCompletions: http.HandlerFunc(func(_ http.ResponseWriter, request *http.Request) { captured = request.Context() }),
		Responses:       http.NotFoundHandler(), ImageGeneration: http.NotFoundHandler(),
	})
	if err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(`{"model":"openai/test"}`))
	request.Header.Set("Authorization", "Bearer test")
	request.Header.Set("Content-Type", "application/json")
	handler.ServeHTTP(httptest.NewRecorder(), request)
	if captured == nil {
		t.Fatal("authorization context was not captured")
	}
	return captured
}

type testAuthenticator struct{ authorized identity.AuthorizedAPIKey }

func (authenticator testAuthenticator) Authenticate(context.Context, string, identity.AuthenticationRequirements) (identity.AuthorizedAPIKey, error) {
	return authenticator.authorized, nil
}

func testSubject(t *testing.T) identity.SubjectID {
	t.Helper()
	value, err := identity.ParseSubjectID("sub_11111111111111111111111111111111")
	if err != nil {
		t.Fatal(err)
	}
	return value
}

func testKey(t *testing.T) identity.KeyID {
	t.Helper()
	value, err := identity.ParseKeyID("key_22222222222222222222222222222222")
	if err != nil {
		t.Fatal(err)
	}
	return value
}

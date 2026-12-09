package meteredexecution

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/execution"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/httpauth"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageledger"
)

func TestResponseCoordinatorDispatchesThenSettlesExactReceipt(t *testing.T) {
	ledger := testLedger(t)
	provider := &testMeteredResponseProvider{}
	provider.respond = func(context.Context, execution.ResponseRequest) (MeteredResponseResult, error) {
		record, err := ledger.Get(context.Background(), "response_request_1")
		if err != nil || record.State != usageledger.StateDispatched || record.AttemptID != "response_attempt_1" {
			t.Fatalf("provider observed record=%#v error=%v", record, err)
		}
		return validMeteredResponseResult(), nil
	}
	coordinator := testResponseCoordinator(t, ledger, sequenceIDs("response_request_1", "response_attempt_1", "response_receipt_1"), provider)

	result, err := coordinator.Respond(authorizedResponseContext(t, 500), validResponseRequest())
	if err != nil || result.ID != "resp_1" || provider.calls.Load() != 1 {
		t.Fatalf("result=%#v error=%v calls=%d", result, err, provider.calls.Load())
	}
	record, err := ledger.Get(context.Background(), "response_request_1")
	if err != nil || record.State != usageledger.StateSettled || record.SubjectID != testSubject(t) || record.KeyID != testKey(t) || record.ReservedMicroUSD != 500 {
		t.Fatalf("record=%#v error=%v", record, err)
	}
	want := usageledger.SettlementReceipt{ReceiptID: "response_receipt_1", AttemptID: "response_attempt_1", ProviderRequestID: "provider_response_1", InputTokens: 4, OutputTokens: 3, AmountMicroUSD: 125}
	if record.Settlement == nil || *record.Settlement != want || record.Provider != "provider-responses" {
		t.Fatalf("settlement=%#v provider=%q", record.Settlement, record.Provider)
	}
}

func TestResponseCoordinatorReleasesOnlyBeforeProviderDispatch(t *testing.T) {
	for _, current := range []struct {
		name   string
		ledger UsageLedger
		ids    IDGenerator
		get    func() (usageledger.Record, error)
	}{
		func() struct {
			name   string
			ledger UsageLedger
			ids    IDGenerator
			get    func() (usageledger.Record, error)
		} {
			ledger := testLedger(t)
			return struct {
				name   string
				ledger UsageLedger
				ids    IDGenerator
				get    func() (usageledger.Record, error)
			}{"attempt ID failure", ledger, &testIDs{values: map[IDKind][]string{IDRequest: {"response_release_id"}}, errKind: IDAttempt}, func() (usageledger.Record, error) {
				return ledger.Get(context.Background(), "response_release_id")
			}}
		}(),
		func() struct {
			name   string
			ledger UsageLedger
			ids    IDGenerator
			get    func() (usageledger.Record, error)
		} {
			ledger := testLedger(t)
			failing := &dispatchFailingLedger{Ledger: ledger}
			return struct {
				name   string
				ledger UsageLedger
				ids    IDGenerator
				get    func() (usageledger.Record, error)
			}{"dispatch rejected before transition", failing, sequenceIDs("response_release_dispatch", "response_attempt", "unused"), func() (usageledger.Record, error) {
				return ledger.Get(context.Background(), "response_release_dispatch")
			}}
		}(),
	} {
		t.Run(current.name, func(t *testing.T) {
			provider := &testMeteredResponseProvider{}
			coordinator := testResponseCoordinator(t, current.ledger, current.ids, provider)
			if _, err := coordinator.Respond(authorizedResponseContext(t, 500), validResponseRequest()); err == nil || provider.calls.Load() != 0 {
				t.Fatalf("error=%v calls=%d", err, provider.calls.Load())
			}
			record, err := current.get()
			if err != nil || record.State != usageledger.StateReleased {
				t.Fatalf("record=%#v error=%v", record, err)
			}
		})
	}
}

type dispatchFailingLedger struct{ *usageledger.Ledger }

func (*dispatchFailingLedger) Dispatch(context.Context, string, usageledger.Dispatch) (usageledger.Record, error) {
	return usageledger.Record{}, errors.New("dispatch not committed")
}

func TestResponseCoordinatorSettleFailureRemainsPending(t *testing.T) {
	ledger := testLedger(t)
	provider := &testMeteredResponseProvider{result: validMeteredResponseResult()}
	coordinator := testResponseCoordinator(t, &settleFailingLedger{Ledger: ledger}, sequenceIDs("response_settle_failure", "attempt_1", "receipt_1"), provider)
	if _, err := coordinator.Respond(authorizedResponseContext(t, 500), validResponseRequest()); !errors.Is(err, ErrLedgerUnavailable) || provider.calls.Load() != 1 {
		t.Fatalf("error=%v calls=%d", err, provider.calls.Load())
	}
	record, err := ledger.Get(context.Background(), "response_settle_failure")
	if err != nil || record.State != usageledger.StatePending || record.AttemptID != "attempt_1" {
		t.Fatalf("record=%#v error=%v", record, err)
	}
}

type settleFailingLedger struct{ *usageledger.Ledger }

func (*settleFailingLedger) Settle(context.Context, string, usageledger.SettlementReceipt) (usageledger.Record, error) {
	return usageledger.Record{}, errors.New("settlement unavailable")
}

func TestResponseCoordinatorKeepsDispatchedFailuresPending(t *testing.T) {
	invalidUTF8 := validMeteredResponseResult()
	invalidUTF8.Response.Output[0].Content[0].Text = string([]byte{0xff})
	cases := []struct {
		name      string
		requestID string
		provider  *testMeteredResponseProvider
		ids       IDGenerator
		wantErr   error
	}{
		{"provider error", "response_pending_provider", &testMeteredResponseProvider{err: errors.New("secret upstream failure")}, sequenceIDs("response_pending_provider", "attempt_1", "receipt_1"), ErrProviderAmbiguous},
		{"cancelled", "response_pending_cancel", &testMeteredResponseProvider{err: context.Canceled}, sequenceIDs("response_pending_cancel", "attempt_1", "receipt_1"), ErrProviderAmbiguous},
		{"missing receipt", "response_pending_missing", &testMeteredResponseProvider{result: MeteredResponseResult{Response: validMeteredResponseResult().Response}}, sequenceIDs("response_pending_missing", "attempt_1", "receipt_1"), ErrInvalidReceipt},
		{"input usage mismatch", "response_pending_input", &testMeteredResponseProvider{result: mutateMeteredResponse(func(result *MeteredResponseResult) { result.Receipt.InputTokens++ })}, sequenceIDs("response_pending_input", "attempt_1", "receipt_1"), ErrInvalidReceipt},
		{"output usage mismatch", "response_pending_output", &testMeteredResponseProvider{result: mutateMeteredResponse(func(result *MeteredResponseResult) { result.Receipt.OutputTokens++ })}, sequenceIDs("response_pending_output", "attempt_1", "receipt_1"), ErrInvalidReceipt},
		{"over reservation", "response_pending_amount", &testMeteredResponseProvider{result: mutateMeteredResponse(func(result *MeteredResponseResult) { result.Receipt.AmountMicroUSD = 501 })}, sequenceIDs("response_pending_amount", "attempt_1", "receipt_1"), ErrInvalidReceipt},
		{"malformed response", "response_pending_result", &testMeteredResponseProvider{result: mutateMeteredResponse(func(result *MeteredResponseResult) { result.Response.Status = "in_progress" })}, sequenceIDs("response_pending_result", "attempt_1", "receipt_1"), ErrInvalidReceipt},
		{"invalid UTF-8 response", "response_pending_utf8", &testMeteredResponseProvider{result: invalidUTF8}, sequenceIDs("response_pending_utf8", "attempt_1", "receipt_1"), ErrInvalidReceipt},
		{"receipt ID failure", "response_pending_receipt_id", &testMeteredResponseProvider{result: validMeteredResponseResult()}, &testIDs{values: map[IDKind][]string{IDRequest: {"response_pending_receipt_id"}, IDAttempt: {"attempt_1"}}, errKind: IDReceipt}, ErrIdentifierUnavailable},
	}
	for _, current := range cases {
		t.Run(current.name, func(t *testing.T) {
			ledger := testLedger(t)
			coordinator := testResponseCoordinator(t, ledger, current.ids, current.provider)
			_, err := coordinator.Respond(authorizedResponseContext(t, 500), validResponseRequest())
			if !errors.Is(err, current.wantErr) || current.provider.calls.Load() != 1 {
				t.Fatalf("error=%v calls=%d", err, current.provider.calls.Load())
			}
			if current.name == "cancelled" && !errors.Is(err, context.Canceled) {
				t.Fatalf("cancellation was not preserved: %v", err)
			}
			record, getErr := ledger.Get(context.Background(), current.requestID)
			if getErr != nil || record.State != usageledger.StatePending || record.AttemptID != "attempt_1" {
				t.Fatalf("record=%#v error=%v", record, getErr)
			}
		})
	}
}

func TestResponseCoordinatorConcurrentDuplicateAndReentryDoNotRedispatch(t *testing.T) {
	ledger := testLedger(t)
	provider := &testMeteredResponseProvider{result: validMeteredResponseResult()}
	ids := &testIDs{values: map[IDKind][]string{
		IDRequest: {"response_same", "response_same", "response_same"},
		IDAttempt: {"response_attempt_a", "response_attempt_b"},
		IDReceipt: {"response_receipt_a", "response_receipt_b"},
	}, errKind: "none"}
	coordinator := testResponseCoordinator(t, ledger, ids, provider)
	ctx := authorizedResponseContext(t, 500)
	start := make(chan struct{})
	errorsOut := make(chan error, 2)
	for range 2 {
		go func() {
			<-start
			_, err := coordinator.Respond(ctx, validResponseRequest())
			errorsOut <- err
		}()
	}
	close(start)
	first, second := <-errorsOut, <-errorsOut
	if (first == nil) == (second == nil) || provider.calls.Load() != 1 {
		t.Fatalf("errors=(%v, %v) calls=%d", first, second, provider.calls.Load())
	}
	if _, err := coordinator.Respond(ctx, validResponseRequest()); !errors.Is(err, ErrAlreadyProcessed) {
		t.Fatalf("reentry error=%v", err)
	}
	if provider.calls.Load() != 1 {
		t.Fatalf("provider calls=%d, want one", provider.calls.Load())
	}
	record, err := ledger.Get(context.Background(), "response_same")
	if err != nil || record.State != usageledger.StateSettled {
		t.Fatalf("record=%#v error=%v", record, err)
	}
}

func TestResponseCoordinatorRejectsUntrustedContextAndIdentifiers(t *testing.T) {
	cases := []struct {
		name string
		ctx  func(*testing.T) context.Context
		ids  IDGenerator
	}{
		{"missing authorization", func(*testing.T) context.Context { return context.Background() }, sequenceIDs("unused", "unused", "unused")},
		{"wrong authorized model", func(t *testing.T) context.Context { return authorizedResponseContext(t, 500) }, sequenceIDs("unused", "unused", "unused")},
		{"invalid request ID", func(t *testing.T) context.Context { return authorizedResponseContext(t, 500) }, sequenceIDs(" bad ", "unused", "unused")},
	}
	for _, current := range cases {
		t.Run(current.name, func(t *testing.T) {
			provider := &testMeteredResponseProvider{result: validMeteredResponseResult()}
			coordinator := testResponseCoordinator(t, testLedger(t), current.ids, provider)
			request := validResponseRequest()
			if current.name == "wrong authorized model" {
				request.Model = "openai/other"
			}
			if _, err := coordinator.Respond(current.ctx(t), request); err == nil || provider.calls.Load() != 0 {
				t.Fatalf("error=%v calls=%d", err, provider.calls.Load())
			}
		})
	}
}

func TestNewResponseCoordinatorRejectsIncompleteDependencies(t *testing.T) {
	ledger := testLedger(t)
	ids := sequenceIDs("request", "attempt", "receipt")
	provider := &testMeteredResponseProvider{}
	for index, current := range []struct {
		ledger   UsageLedger
		ids      IDGenerator
		provider MeteredResponseProvider
		name     string
	}{
		{ids: ids, provider: provider, name: "provider-responses"},
		{ledger: ledger, provider: provider, name: "provider-responses"},
		{ledger: ledger, ids: ids, name: "provider-responses"},
		{ledger: ledger, ids: ids, provider: provider},
	} {
		coordinator, err := NewResponseCoordinator(current.ledger, current.ids, current.provider, current.name)
		if coordinator != nil || !errors.Is(err, ErrInvalidConfiguration) {
			t.Fatalf("case %d coordinator=%#v error=%v", index, coordinator, err)
		}
	}
}

type testMeteredResponseProvider struct {
	result  MeteredResponseResult
	err     error
	respond func(context.Context, execution.ResponseRequest) (MeteredResponseResult, error)
	calls   atomic.Int64
}

func (provider *testMeteredResponseProvider) RespondMetered(ctx context.Context, request execution.ResponseRequest) (MeteredResponseResult, error) {
	provider.calls.Add(1)
	if provider.respond != nil {
		return provider.respond(ctx, request)
	}
	return provider.result, provider.err
}

func testResponseCoordinator(t *testing.T, ledger UsageLedger, ids IDGenerator, provider MeteredResponseProvider) *ResponseCoordinator {
	t.Helper()
	coordinator, err := NewResponseCoordinator(ledger, ids, provider, "provider-responses")
	if err != nil {
		t.Fatal(err)
	}
	return coordinator
}

func validResponseRequest() execution.ResponseRequest {
	return execution.ResponseRequest{Model: "openai/test", Input: "hello", MaxOutputTokens: 8}
}

func validMeteredResponseResult() MeteredResponseResult {
	return MeteredResponseResult{
		Response: execution.ResponseResult{
			ID: "resp_1", Object: "response", CreatedAt: 1, Model: "openai/test", Status: "completed",
			Output: []execution.ResponseOutputItem{{Type: "message", Role: "assistant", Content: []execution.ResponseOutputContent{{Type: "output_text", Text: "ready"}}}},
			Usage:  execution.ResponseUsage{InputTokens: 4, OutputTokens: 3, TotalTokens: 7},
		},
		Receipt: &ProviderUsageReceipt{ProviderRequestID: "provider_response_1", InputTokens: 4, OutputTokens: 3, AmountMicroUSD: 125},
	}
}

func mutateMeteredResponse(mutate func(*MeteredResponseResult)) MeteredResponseResult {
	result := validMeteredResponseResult()
	mutate(&result)
	return result
}

func authorizedResponseContext(t *testing.T, estimatedCost int64) context.Context {
	t.Helper()
	var captured context.Context
	handler, err := httpauth.NewProtectedOpenAIHandler(testAuthenticator{authorized: validAuthorizedKey(t)}, httpauth.RequestCostEstimatorFunc(func(context.Context, httpauth.CostEstimateInput) (int64, error) {
		return estimatedCost, nil
	}), httpauth.OpenAIHandlers{
		ChatCompletions: http.NotFoundHandler(),
		Responses:       http.HandlerFunc(func(_ http.ResponseWriter, request *http.Request) { captured = request.Context() }),
		ImageGeneration: http.NotFoundHandler(),
	})
	if err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequest(http.MethodPost, "/v1/responses", strings.NewReader(`{"model":"openai/test"}`))
	request.Header.Set("Authorization", "Bearer test")
	request.Header.Set("Content-Type", "application/json")
	handler.ServeHTTP(httptest.NewRecorder(), request)
	if captured == nil {
		t.Fatal("authorization context was not captured")
	}
	return captured
}

func validAuthorizedKey(t *testing.T) identity.AuthorizedAPIKey {
	t.Helper()
	return identity.AuthorizedAPIKey{ID: testKey(t), SubjectID: testSubject(t), Policy: identity.AccessPolicy{Scopes: identity.ScopeGrant{All: true}}}
}

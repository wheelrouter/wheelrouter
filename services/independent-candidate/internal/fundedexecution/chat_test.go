package fundedexecution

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

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/creditreservation"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/execution"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/httpauth"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/meteredexecution"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageledger"
)

const (
	testSubject = identity.SubjectID("sub_11111111111111111111111111111111")
	testKey     = identity.KeyID("key_22222222222222222222222222222222")
)

func TestChatCoordinatorFundsSettlesAndPartiallyCapturesInOrder(t *testing.T) {
	trace := &callTrace{}
	credits := &creditStore{trace: trace}
	usage := newUsageStore(t, trace)
	provider := &chatProvider{trace: trace, result: validMeteredResult()}
	coordinator := newCoordinator(t, credits, usage, sequenceIDs("request_success", "attempt_success", "receipt_success"), provider)

	completion, err := coordinator.Complete(authorizedContext(t, 500), validRequest())
	if err != nil || completion.ID != "chatcmpl_funded" || provider.calls.Load() != 1 {
		t.Fatalf("completion=%#v err=%v calls=%d", completion, err, provider.calls.Load())
	}
	if got := trace.values(); strings.Join(got, ",") != "credit.reserve,usage.reserve,usage.dispatch,provider,usage.settle,credit.capture" {
		t.Fatalf("order=%v", got)
	}
	usageRecord := usageRecord(t, usage, "request_success")
	creditHold := credits.get("request_success")
	if usageRecord.State != usageledger.StateSettled || usageRecord.Settlement == nil || usageRecord.Settlement.AmountMicroUSD != 100 {
		t.Fatalf("usage=%#v", usageRecord)
	}
	if creditHold.State != creditreservation.StateCaptured || creditHold.AmountMicroUSD != 500 || creditHold.CapturedAmountMicroUSD != 100 {
		t.Fatalf("credit=%#v", creditHold)
	}
}

func TestChatCoordinatorReleasesBothStoresBeforeDispatch(t *testing.T) {
	for _, test := range []struct {
		name       string
		ids        *idSequence
		configure  func(*usageStore, *creditStore)
		wantErr    error
		wantCredit creditreservation.State
		wantUsage  usageledger.State
	}{
		{name: "attempt identifier", ids: idsFailing(meteredexecution.IDAttempt, "request_attempt"), wantErr: ErrIdentifierUnavailable, wantCredit: creditreservation.StateReleased, wantUsage: usageledger.StateReleased},
		{name: "dispatch rejected", ids: sequenceIDs("request_dispatch", "attempt_dispatch", "receipt_dispatch"), configure: func(usage *usageStore, _ *creditStore) { usage.dispatchErr = errors.New("private usage error") }, wantErr: ErrUsageUnavailable, wantCredit: creditreservation.StateReleased, wantUsage: usageledger.StateReleased},
		{name: "usage release interrupted", ids: idsFailing(meteredexecution.IDAttempt, "request_usage_release"), configure: func(usage *usageStore, _ *creditStore) { usage.releaseErr = errors.New("private release error") }, wantErr: ErrRecoveryRequired, wantCredit: creditreservation.StateReserved, wantUsage: usageledger.StateReserved},
		{name: "credit release interrupted", ids: idsFailing(meteredexecution.IDAttempt, "request_credit_release"), configure: func(_ *usageStore, credits *creditStore) { credits.releaseErr = errors.New("private credit error") }, wantErr: ErrRecoveryRequired, wantCredit: creditreservation.StateReserved, wantUsage: usageledger.StateReleased},
	} {
		t.Run(test.name, func(t *testing.T) {
			credits := &creditStore{}
			usage := newUsageStore(t, nil)
			if test.configure != nil {
				test.configure(usage, credits)
			}
			provider := &chatProvider{result: validMeteredResult()}
			coordinator := newCoordinator(t, credits, usage, test.ids, provider)
			_, err := coordinator.Complete(authorizedContext(t, 500), validRequest())
			if !errors.Is(err, test.wantErr) || provider.calls.Load() != 0 {
				t.Fatalf("err=%v calls=%d", err, provider.calls.Load())
			}
			if hold := credits.get(test.ids.values[meteredexecution.IDRequest][0]); hold.State != test.wantCredit {
				t.Fatalf("credit=%#v want=%s", hold, test.wantCredit)
			}
			record := usageRecord(t, usage, test.ids.values[meteredexecution.IDRequest][0])
			if record.State != test.wantUsage {
				t.Fatalf("usage=%#v", record)
			}
		})
	}
}

func TestChatCoordinatorRetainsHoldAtEveryAmbiguousBoundary(t *testing.T) {
	tests := []struct {
		name      string
		ids       *idSequence
		configure func(*usageStore, *creditStore, *chatProvider)
		wantUsage usageledger.State
		wantCalls int64
		wantErr   error
	}{
		{name: "usage reserve unknown", ids: sequenceIDs("request_usage_reserve", "attempt_1", "receipt_1"), configure: func(usage *usageStore, _ *creditStore, _ *chatProvider) {
			usage.reserveErr = errors.New("private reserve")
		}, wantUsage: "", wantCalls: 0, wantErr: ErrRecoveryRequired},
		{name: "dispatch may have committed", ids: sequenceIDs("request_dispatch_commit", "attempt_1", "receipt_1"), configure: func(usage *usageStore, _ *creditStore, _ *chatProvider) { usage.dispatchCommitThenErr = true }, wantUsage: usageledger.StatePending, wantCalls: 0, wantErr: ErrRecoveryRequired},
		{name: "provider error", ids: sequenceIDs("request_provider", "attempt_1", "receipt_1"), configure: func(_ *usageStore, _ *creditStore, provider *chatProvider) {
			provider.err = errors.New("private upstream")
		}, wantUsage: usageledger.StatePending, wantCalls: 1, wantErr: ErrProviderAmbiguous},
		{name: "invalid receipt", ids: sequenceIDs("request_receipt_invalid", "attempt_1", "receipt_1"), configure: func(_ *usageStore, _ *creditStore, provider *chatProvider) {
			provider.result.Receipt.AmountMicroUSD = 0
		}, wantUsage: usageledger.StatePending, wantCalls: 1, wantErr: ErrInvalidReceipt},
		{name: "receipt identifier", ids: idsFailing(meteredexecution.IDReceipt, "request_receipt_id", "attempt_1"), wantUsage: usageledger.StatePending, wantCalls: 1, wantErr: ErrIdentifierUnavailable},
		{name: "usage settle before commit", ids: sequenceIDs("request_settle", "attempt_1", "receipt_1"), configure: func(usage *usageStore, _ *creditStore, _ *chatProvider) {
			usage.settleErr = errors.New("private settle")
		}, wantUsage: usageledger.StatePending, wantCalls: 1, wantErr: ErrRecoveryRequired},
		{name: "usage settle acknowledgement lost", ids: sequenceIDs("request_settle_committed", "attempt_1", "receipt_1"), configure: func(usage *usageStore, _ *creditStore, _ *chatProvider) {
			usage.settleCommitThenErr = true
		}, wantUsage: usageledger.StateSettled, wantCalls: 1, wantErr: ErrRecoveryRequired},
		{name: "credit capture after usage settled", ids: sequenceIDs("request_capture", "attempt_1", "receipt_1"), configure: func(_ *usageStore, credits *creditStore, _ *chatProvider) {
			credits.captureErr = errors.New("private capture")
		}, wantUsage: usageledger.StateSettled, wantCalls: 1, wantErr: ErrRecoveryRequired},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			credits := &creditStore{}
			usage := newUsageStore(t, nil)
			provider := &chatProvider{result: validMeteredResult()}
			if test.configure != nil {
				test.configure(usage, credits, provider)
			}
			coordinator := newCoordinator(t, credits, usage, test.ids, provider)
			_, err := coordinator.Complete(authorizedContext(t, 500), validRequest())
			if !errors.Is(err, test.wantErr) || strings.Contains(err.Error(), "private") || provider.calls.Load() != test.wantCalls {
				t.Fatalf("err=%v calls=%d", err, provider.calls.Load())
			}
			requestID := test.ids.values[meteredexecution.IDRequest][0]
			if hold := credits.get(requestID); hold.State != creditreservation.StateReserved {
				t.Fatalf("credit=%#v", hold)
			}
			record, getErr := usage.ledger.Get(context.Background(), requestID)
			if test.wantUsage == "" {
				if !errors.Is(getErr, usageledger.ErrNotFound) {
					t.Fatalf("usage=%#v err=%v", record, getErr)
				}
			} else if getErr != nil || record.State != test.wantUsage {
				t.Fatalf("usage=%#v err=%v want=%s", record, getErr, test.wantUsage)
			}
		})
	}
}

func TestChatCoordinatorCreditFailureStopsBeforeUsageAndProvider(t *testing.T) {
	for _, test := range []struct {
		name string
		err  error
		want error
	}{
		{name: "insufficient", err: creditreservation.ErrInsufficientCredit, want: ErrInsufficientCredit},
		{name: "private failure", err: errors.New("private credit database"), want: ErrCreditUnavailable},
	} {
		t.Run(test.name, func(t *testing.T) {
			credits := &creditStore{reserveErr: test.err}
			usage := newUsageStore(t, nil)
			provider := &chatProvider{result: validMeteredResult()}
			coordinator := newCoordinator(t, credits, usage, sequenceIDs("request_credit", "attempt_1", "receipt_1"), provider)
			_, err := coordinator.Complete(authorizedContext(t, 500), validRequest())
			if !errors.Is(err, test.want) || strings.Contains(err.Error(), "private") || provider.calls.Load() != 0 {
				t.Fatalf("err=%v calls=%d", err, provider.calls.Load())
			}
			if _, getErr := usage.ledger.Get(context.Background(), "request_credit"); !errors.Is(getErr, usageledger.ErrNotFound) {
				t.Fatalf("usage err=%v", getErr)
			}
		})
	}
}

func TestChatCoordinatorRejectsUnavailableTrustedRequestIdentityBeforePersistence(t *testing.T) {
	credits := &creditStore{}
	usage := newUsageStore(t, nil)
	provider := &chatProvider{result: validMeteredResult()}
	ids := idsFailing(meteredexecution.IDRequest)
	coordinator := newCoordinator(t, credits, usage, ids, provider)
	_, err := coordinator.Complete(authorizedContext(t, 500), validRequest())
	if !errors.Is(err, ErrIdentifierUnavailable) || strings.Contains(err.Error(), "private") || credits.reserveCalls != 0 || provider.calls.Load() != 0 {
		t.Fatalf("err=%v reserves=%d provider=%d", err, credits.reserveCalls, provider.calls.Load())
	}
}

func TestChatCoordinatorConcurrentAndSequentialReplayNeverRedispatch(t *testing.T) {
	credits := &creditStore{}
	usage := newUsageStore(t, nil)
	provider := &chatProvider{result: validMeteredResult()}
	ids := &idSequence{values: map[meteredexecution.IDKind][]string{
		meteredexecution.IDRequest: {"request_same", "request_same", "request_same"},
		meteredexecution.IDAttempt: {"attempt_a", "attempt_b"},
		meteredexecution.IDReceipt: {"receipt_a", "receipt_b"},
	}}
	coordinator := newCoordinator(t, credits, usage, ids, provider)
	ctx := authorizedContext(t, 500)
	start := make(chan struct{})
	errorsOut := make(chan error, 2)
	for range 2 {
		go func() {
			<-start
			_, err := coordinator.Complete(ctx, validRequest())
			errorsOut <- err
		}()
	}
	close(start)
	first, second := <-errorsOut, <-errorsOut
	if (first == nil) == (second == nil) || provider.calls.Load() != 1 {
		t.Fatalf("errors=(%v,%v) calls=%d", first, second, provider.calls.Load())
	}
	if _, err := coordinator.Complete(ctx, validRequest()); !errors.Is(err, ErrAlreadyProcessed) || provider.calls.Load() != 1 {
		t.Fatalf("replay err=%v calls=%d", err, provider.calls.Load())
	}
	if usageRecord(t, usage, "request_same").State != usageledger.StateSettled || credits.get("request_same").State != creditreservation.StateCaptured {
		t.Fatal("successful execution was not finalized")
	}
}

func TestChatCoordinatorRejectsMissingAuthorityAndDependencies(t *testing.T) {
	credits := &creditStore{}
	usage := newUsageStore(t, nil)
	provider := &chatProvider{result: validMeteredResult()}
	ids := sequenceIDs("request_1", "attempt_1", "receipt_1")
	coordinator := newCoordinator(t, credits, usage, ids, provider)
	if _, err := coordinator.Complete(context.Background(), validRequest()); !errors.Is(err, ErrUnauthorized) || provider.calls.Load() != 0 || credits.reserveCalls != 0 {
		t.Fatalf("err=%v provider=%d reserves=%d", err, provider.calls.Load(), credits.reserveCalls)
	}
	for _, current := range []struct {
		credits  CreditReservations
		usage    meteredexecution.UsageLedger
		requests RequestIdentityResolver
		ids      meteredexecution.IDGenerator
		provider meteredexecution.MeteredChatProvider
		name     string
	}{
		{usage: usage, requests: ids, ids: ids, provider: provider, name: "provider-a"},
		{credits: credits, requests: ids, ids: ids, provider: provider, name: "provider-a"},
		{credits: credits, usage: usage, ids: ids, provider: provider, name: "provider-a"},
		{credits: credits, usage: usage, requests: ids, provider: provider, name: "provider-a"},
		{credits: credits, usage: usage, requests: ids, ids: ids, name: "provider-a"},
		{credits: credits, usage: usage, requests: ids, ids: ids, provider: provider},
	} {
		if value, err := NewChatCoordinator(current.credits, current.usage, current.requests, current.ids, current.provider, current.name); value != nil || !errors.Is(err, ErrInvalidConfiguration) {
			t.Fatalf("coordinator=%#v err=%v", value, err)
		}
	}
}

type callTrace struct {
	mu    sync.Mutex
	calls []string
}

func (trace *callTrace) add(value string) {
	if trace == nil {
		return
	}
	trace.mu.Lock()
	defer trace.mu.Unlock()
	trace.calls = append(trace.calls, value)
}
func (trace *callTrace) values() []string {
	trace.mu.Lock()
	defer trace.mu.Unlock()
	return append([]string(nil), trace.calls...)
}

type creditStore struct {
	mu                                 sync.Mutex
	reservation                        creditreservation.Reservation
	reserveErr, captureErr, releaseErr error
	reserveCalls                       int
	trace                              *callTrace
}

func (store *creditStore) Reserve(_ context.Context, command creditreservation.ReserveCommand) (creditreservation.Reservation, error) {
	store.mu.Lock()
	defer store.mu.Unlock()
	store.trace.add("credit.reserve")
	store.reserveCalls++
	if store.reserveErr != nil {
		return creditreservation.Reservation{}, store.reserveErr
	}
	if store.reservation.ReservationID == "" {
		store.reservation = creditreservation.Reservation{
			ReservationID: command.ReservationID, SubjectID: command.SubjectID, AmountMicroUSD: command.AmountMicroUSD,
			ReserveReference: command.ExternalReference, State: creditreservation.StateReserved,
			CreatedAt: time.Unix(1, 0).UTC(), UpdatedAt: time.Unix(1, 0).UTC(),
		}
	}
	return store.reservation, nil
}
func (store *creditStore) Capture(_ context.Context, command creditreservation.TerminalCommand) (creditreservation.Reservation, error) {
	store.mu.Lock()
	defer store.mu.Unlock()
	store.trace.add("credit.capture")
	if store.captureErr != nil {
		return creditreservation.Reservation{}, store.captureErr
	}
	store.reservation.State = creditreservation.StateCaptured
	store.reservation.TerminalReference = command.ExternalReference
	store.reservation.CapturedAmountMicroUSD = command.ActualAmountMicroUSD
	store.reservation.CapturedCreditEventID = 1
	store.reservation.UpdatedAt = time.Unix(2, 0).UTC()
	return store.reservation, nil
}
func (store *creditStore) Release(_ context.Context, command creditreservation.TerminalCommand) (creditreservation.Reservation, error) {
	store.mu.Lock()
	defer store.mu.Unlock()
	store.trace.add("credit.release")
	if store.releaseErr != nil {
		return creditreservation.Reservation{}, store.releaseErr
	}
	store.reservation.State = creditreservation.StateReleased
	store.reservation.TerminalReference = command.ExternalReference
	store.reservation.UpdatedAt = time.Unix(2, 0).UTC()
	return store.reservation, nil
}
func (store *creditStore) get(requestID string) creditreservation.Reservation {
	store.mu.Lock()
	defer store.mu.Unlock()
	if store.reservation.ReservationID != requestID {
		return creditreservation.Reservation{}
	}
	return store.reservation
}

type usageStore struct {
	ledger                *usageledger.Ledger
	trace                 *callTrace
	reserveErr            error
	dispatchErr           error
	dispatchCommitThenErr bool
	releaseErr            error
	settleErr             error
	settleCommitThenErr   bool
}

func newUsageStore(t *testing.T, trace *callTrace) *usageStore {
	t.Helper()
	ledger, err := usageledger.NewLedger(func() time.Time { return time.Unix(1, 0).UTC() })
	if err != nil {
		t.Fatal(err)
	}
	return &usageStore{ledger: ledger, trace: trace}
}
func (store *usageStore) Reserve(ctx context.Context, value usageledger.Reservation) (usageledger.Record, error) {
	store.trace.add("usage.reserve")
	if store.reserveErr != nil {
		return usageledger.Record{}, store.reserveErr
	}
	return store.ledger.Reserve(ctx, value)
}
func (store *usageStore) Dispatch(ctx context.Context, requestID string, value usageledger.Dispatch) (usageledger.Record, error) {
	store.trace.add("usage.dispatch")
	if store.dispatchCommitThenErr {
		_, _ = store.ledger.Dispatch(ctx, requestID, value)
		return usageledger.Record{}, errors.New("dispatch acknowledgement lost")
	}
	if store.dispatchErr != nil {
		return usageledger.Record{}, store.dispatchErr
	}
	return store.ledger.Dispatch(ctx, requestID, value)
}
func (store *usageStore) Release(ctx context.Context, requestID string) (usageledger.Record, error) {
	store.trace.add("usage.release")
	if store.releaseErr != nil {
		return usageledger.Record{}, store.releaseErr
	}
	return store.ledger.Release(ctx, requestID)
}
func (store *usageStore) MarkAmbiguous(ctx context.Context, requestID, attemptID string) (usageledger.Record, error) {
	store.trace.add("usage.pending")
	return store.ledger.MarkAmbiguous(ctx, requestID, attemptID)
}
func (store *usageStore) Settle(ctx context.Context, requestID string, receipt usageledger.SettlementReceipt) (usageledger.Record, error) {
	store.trace.add("usage.settle")
	if store.settleErr != nil {
		return usageledger.Record{}, store.settleErr
	}
	if store.settleCommitThenErr {
		_, _ = store.ledger.Settle(ctx, requestID, receipt)
		return usageledger.Record{}, errors.New("settlement acknowledgement lost")
	}
	return store.ledger.Settle(ctx, requestID, receipt)
}

type chatProvider struct {
	result meteredexecution.MeteredChatResult
	err    error
	calls  atomic.Int64
	trace  *callTrace
}

func (provider *chatProvider) CompleteMetered(context.Context, execution.ChatRequest) (meteredexecution.MeteredChatResult, error) {
	provider.calls.Add(1)
	provider.trace.add("provider")
	return provider.result, provider.err
}

type idSequence struct {
	mu      sync.Mutex
	values  map[meteredexecution.IDKind][]string
	indices map[meteredexecution.IDKind]int
	errKind meteredexecution.IDKind
}

func sequenceIDs(requestID, attemptID, receiptID string) *idSequence {
	return &idSequence{values: map[meteredexecution.IDKind][]string{
		meteredexecution.IDRequest: {requestID}, meteredexecution.IDAttempt: {attemptID}, meteredexecution.IDReceipt: {receiptID},
	}}
}
func idsFailing(kind meteredexecution.IDKind, values ...string) *idSequence {
	ids := &idSequence{values: make(map[meteredexecution.IDKind][]string), errKind: kind}
	if len(values) > 0 {
		ids.values[meteredexecution.IDRequest] = []string{values[0]}
	}
	if len(values) > 1 {
		ids.values[meteredexecution.IDAttempt] = []string{values[1]}
	}
	return ids
}
func (ids *idSequence) NewID(kind meteredexecution.IDKind) (string, error) {
	ids.mu.Lock()
	defer ids.mu.Unlock()
	if kind == ids.errKind {
		return "", errors.New("private entropy failure")
	}
	if ids.indices == nil {
		ids.indices = make(map[meteredexecution.IDKind]int)
	}
	index := ids.indices[kind]
	if index >= len(ids.values[kind]) {
		return "", errors.New("identifier exhausted")
	}
	ids.indices[kind]++
	return ids.values[kind][index], nil
}

func (ids *idSequence) ResolveRequestID(ctx context.Context) (string, error) {
	if ctx == nil || ctx.Err() != nil {
		return "", errors.New("invalid context")
	}
	return ids.NewID(meteredexecution.IDRequest)
}

func newCoordinator(t *testing.T, credits CreditReservations, usage meteredexecution.UsageLedger, ids *idSequence, provider meteredexecution.MeteredChatProvider) *ChatCoordinator {
	t.Helper()
	coordinator, err := NewChatCoordinator(credits, usage, ids, ids, provider, "provider-a")
	if err != nil {
		t.Fatal(err)
	}
	return coordinator
}

func validRequest() execution.ChatRequest {
	return execution.ChatRequest{Model: "openai/test", Messages: []execution.ChatMessage{{Role: "user", Content: "hello"}}, MaxTokens: 8}
}

func validMeteredResult() meteredexecution.MeteredChatResult {
	return meteredexecution.MeteredChatResult{
		Completion: execution.ChatCompletion{
			ID: "chatcmpl_funded", Object: "chat.completion", Created: 1, Model: "openai/test",
			Choices: []execution.ChatChoice{{Index: 0, Message: execution.ChatMessage{Role: "assistant", Content: "ready"}}},
			Usage:   execution.ChatUsage{PromptTokens: 3, CompletionTokens: 2, TotalTokens: 5},
		},
		Receipt: &meteredexecution.ProviderUsageReceipt{ProviderRequestID: "provider_request_1", InputTokens: 3, OutputTokens: 2, AmountMicroUSD: 100},
	}
}

func authorizedContext(t *testing.T, estimatedCost int64) context.Context {
	t.Helper()
	var captured context.Context
	handler, err := httpauth.NewProtectedOpenAIHandler(authenticatorStub{}, httpauth.RequestCostEstimatorFunc(func(context.Context, httpauth.CostEstimateInput) (int64, error) {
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

type authenticatorStub struct{}

func (authenticatorStub) Authenticate(context.Context, string, identity.AuthenticationRequirements) (identity.AuthorizedAPIKey, error) {
	return identity.AuthorizedAPIKey{ID: testKey, SubjectID: testSubject, Policy: identity.AccessPolicy{Scopes: identity.ScopeGrant{All: true}}}, nil
}

func usageRecord(t *testing.T, store *usageStore, requestID string) usageledger.Record {
	t.Helper()
	record, err := store.ledger.Get(context.Background(), requestID)
	if err != nil {
		t.Fatal(err)
	}
	return record
}

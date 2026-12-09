package usageledger

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

func TestUsageLifecycleReserveDispatchSettle(t *testing.T) {
	ledger := newTestLedger(t)
	reservation := testReservation(t)
	record, err := ledger.Reserve(context.Background(), reservation)
	if err != nil || record.State != StateReserved || record.ReservedMicroUSD != 500 {
		t.Fatalf("reserve record=%#v err=%v", record, err)
	}
	record, err = ledger.Dispatch(context.Background(), reservation.RequestID, Dispatch{AttemptID: "attempt_1", Provider: "provider-a"})
	if err != nil || record.State != StateDispatched || record.AttemptID != "attempt_1" {
		t.Fatalf("dispatch record=%#v err=%v", record, err)
	}
	receipt := SettlementReceipt{ReceiptID: "receipt_1", AttemptID: "attempt_1", ProviderRequestID: "provider_request_1", InputTokens: 10, OutputTokens: 4, AmountMicroUSD: 120}
	record, err = ledger.Settle(context.Background(), reservation.RequestID, receipt)
	if err != nil || record.State != StateSettled || record.Settlement == nil || *record.Settlement != receipt {
		t.Fatalf("settle record=%#v err=%v", record, err)
	}
	if record.ReservedMicroUSD != 500 {
		t.Fatalf("settlement mutated reservation: %#v", record)
	}
}

func TestUsageLifecyclePreDispatchRelease(t *testing.T) {
	ledger := newTestLedger(t)
	reservation := testReservation(t)
	if _, err := ledger.Reserve(context.Background(), reservation); err != nil {
		t.Fatal(err)
	}
	record, err := ledger.Release(context.Background(), reservation.RequestID)
	if err != nil || record.State != StateReleased {
		t.Fatalf("release record=%#v err=%v", record, err)
	}
	if _, err := ledger.Dispatch(context.Background(), reservation.RequestID, Dispatch{AttemptID: "attempt_1", Provider: "provider-a"}); !errors.Is(err, ErrInvalidTransition) {
		t.Fatalf("dispatch after release err=%v", err)
	}
	if _, err := ledger.Settle(context.Background(), reservation.RequestID, SettlementReceipt{ReceiptID: "receipt_1", AttemptID: "attempt_1"}); !errors.Is(err, ErrInvalidTransition) {
		t.Fatalf("settle after release err=%v", err)
	}
}

func TestUsageLifecycleAmbiguousRemainsPendingUntilReceipt(t *testing.T) {
	ledger := newTestLedger(t)
	reservation := testReservation(t)
	_, _ = ledger.Reserve(context.Background(), reservation)
	_, _ = ledger.Dispatch(context.Background(), reservation.RequestID, Dispatch{AttemptID: "attempt_1", Provider: "provider-a"})
	record, err := ledger.MarkAmbiguous(context.Background(), reservation.RequestID, "attempt_1")
	if err != nil || record.State != StatePending {
		t.Fatalf("pending record=%#v err=%v", record, err)
	}
	if _, err := ledger.Release(context.Background(), reservation.RequestID); !errors.Is(err, ErrInvalidTransition) {
		t.Fatalf("pending request released: %v", err)
	}
	receipt := SettlementReceipt{ReceiptID: "receipt_1", AttemptID: "attempt_1", AmountMicroUSD: 0}
	record, err = ledger.Settle(context.Background(), reservation.RequestID, receipt)
	if err != nil || record.State != StateSettled {
		t.Fatalf("pending settlement record=%#v err=%v", record, err)
	}
}

func TestUsageLifecycleIdempotencyAndConflicts(t *testing.T) {
	ledger := newTestLedger(t)
	reservation := testReservation(t)
	first, err := ledger.Reserve(context.Background(), reservation)
	if err != nil {
		t.Fatal(err)
	}
	again, err := ledger.Reserve(context.Background(), reservation)
	if err != nil || again != first {
		t.Fatalf("duplicate reserve record=%#v err=%v", again, err)
	}
	conflicting := reservation
	conflicting.ReservedMicroUSD++
	if _, err := ledger.Reserve(context.Background(), conflicting); !errors.Is(err, ErrConflict) {
		t.Fatalf("conflicting reserve err=%v", err)
	}
	dispatch := Dispatch{AttemptID: "attempt_1", Provider: "provider-a"}
	first, err = ledger.Dispatch(context.Background(), reservation.RequestID, dispatch)
	if err != nil {
		t.Fatal(err)
	}
	again, err = ledger.Dispatch(context.Background(), reservation.RequestID, dispatch)
	if err != nil || again != first {
		t.Fatalf("duplicate dispatch record=%#v err=%v", again, err)
	}
	if _, err := ledger.Dispatch(context.Background(), reservation.RequestID, Dispatch{AttemptID: "attempt_2", Provider: "provider-a"}); !errors.Is(err, ErrConflict) {
		t.Fatalf("conflicting dispatch err=%v", err)
	}
	receipt := SettlementReceipt{ReceiptID: "receipt_1", AttemptID: dispatch.AttemptID, ProviderRequestID: "provider_request_1", InputTokens: 3, OutputTokens: 2, AmountMicroUSD: 400}
	first, err = ledger.Settle(context.Background(), reservation.RequestID, receipt)
	if err != nil {
		t.Fatal(err)
	}
	again, err = ledger.Settle(context.Background(), reservation.RequestID, receipt)
	if err != nil || again.State != StateSettled || again.Settlement == nil || *again.Settlement != receipt || first.State != again.State || first.UpdatedAt != again.UpdatedAt {
		t.Fatalf("duplicate receipt record=%#v err=%v", again, err)
	}
	otherReceipt := receipt
	otherReceipt.AmountMicroUSD++
	if _, err := ledger.Settle(context.Background(), reservation.RequestID, otherReceipt); !errors.Is(err, ErrConflict) {
		t.Fatalf("conflicting receipt err=%v", err)
	}
}

func TestUsageLifecycleRejectsInvalidInputsAndTransitions(t *testing.T) {
	ledger := newTestLedger(t)
	valid := testReservation(t)
	invalidReservations := []Reservation{
		{},
		{RequestID: valid.RequestID, SubjectID: valid.SubjectID, KeyID: valid.KeyID, Model: valid.Model, ReservedMicroUSD: -1},
		{RequestID: " request ", SubjectID: valid.SubjectID, KeyID: valid.KeyID, Model: valid.Model, ReservedMicroUSD: 1},
	}
	for index, reservation := range invalidReservations {
		if _, err := ledger.Reserve(context.Background(), reservation); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("invalid reservation %d err=%v", index, err)
		}
	}
	if _, err := ledger.Reserve(context.Background(), valid); err != nil {
		t.Fatal(err)
	}
	if _, err := ledger.Settle(context.Background(), valid.RequestID, SettlementReceipt{ReceiptID: "receipt_1", AttemptID: "attempt_1"}); !errors.Is(err, ErrInvalidTransition) {
		t.Fatalf("settled before dispatch err=%v", err)
	}
	if _, err := ledger.Dispatch(context.Background(), valid.RequestID, Dispatch{}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("invalid dispatch err=%v", err)
	}
	if _, err := ledger.Dispatch(context.Background(), valid.RequestID, Dispatch{AttemptID: "attempt_1", Provider: "provider-a"}); err != nil {
		t.Fatal(err)
	}
	invalidReceipts := []SettlementReceipt{
		{},
		{ReceiptID: "receipt_1", AttemptID: "wrong", AmountMicroUSD: 1},
		{ReceiptID: "receipt_1", AttemptID: "attempt_1", InputTokens: -1},
		{ReceiptID: "receipt_1", AttemptID: "attempt_1", AmountMicroUSD: 501},
	}
	for index, receipt := range invalidReceipts {
		if _, err := ledger.Settle(context.Background(), valid.RequestID, receipt); !errors.Is(err, ErrInvalidInput) && !errors.Is(err, ErrConflict) {
			t.Fatalf("invalid receipt %d err=%v", index, err)
		}
	}
	cancelled, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := ledger.Get(cancelled, valid.RequestID); !errors.Is(err, context.Canceled) {
		t.Fatalf("cancelled get err=%v", err)
	}
	if _, err := ledger.Get(context.Background(), "missing"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("missing get err=%v", err)
	}
}

func TestUsageLifecycleConcurrentDuplicateReceiptSettlesOnce(t *testing.T) {
	ledger := newTestLedger(t)
	reservation := testReservation(t)
	_, _ = ledger.Reserve(context.Background(), reservation)
	_, _ = ledger.Dispatch(context.Background(), reservation.RequestID, Dispatch{AttemptID: "attempt_1", Provider: "provider-a"})
	receipt := SettlementReceipt{ReceiptID: "receipt_1", AttemptID: "attempt_1", InputTokens: 10, OutputTokens: 20, AmountMicroUSD: 300}

	const workers = 64
	var successes atomic.Int64
	var wait sync.WaitGroup
	wait.Add(workers)
	for range workers {
		go func() {
			defer wait.Done()
			record, err := ledger.Settle(context.Background(), reservation.RequestID, receipt)
			if err == nil && record.State == StateSettled {
				successes.Add(1)
			}
		}()
	}
	wait.Wait()
	if successes.Load() != workers {
		t.Fatalf("idempotent successes=%d want=%d", successes.Load(), workers)
	}
	record, err := ledger.Get(context.Background(), reservation.RequestID)
	if err != nil || record.Settlement == nil || *record.Settlement != receipt {
		t.Fatalf("record=%#v err=%v", record, err)
	}
}

func TestUsageLifecycleConcurrentConflictingReceiptsHaveOneWinner(t *testing.T) {
	ledger := newTestLedger(t)
	reservation := testReservation(t)
	_, _ = ledger.Reserve(context.Background(), reservation)
	_, _ = ledger.Dispatch(context.Background(), reservation.RequestID, Dispatch{AttemptID: "attempt_1", Provider: "provider-a"})

	const workers = 64
	var successes atomic.Int64
	var wait sync.WaitGroup
	wait.Add(workers)
	for index := range workers {
		go func(index int) {
			defer wait.Done()
			receipt := SettlementReceipt{ReceiptID: fmt.Sprintf("receipt_%d", index), AttemptID: "attempt_1", AmountMicroUSD: int64(index)}
			if _, err := ledger.Settle(context.Background(), reservation.RequestID, receipt); err == nil {
				successes.Add(1)
			} else if !errors.Is(err, ErrConflict) {
				t.Errorf("unexpected settle error: %v", err)
			}
		}(index)
	}
	wait.Wait()
	if successes.Load() != 1 {
		t.Fatalf("settlement winners=%d want=1", successes.Load())
	}
}

func TestUsageLifecycleConcurrentDispatchOrReleaseHasOneTransition(t *testing.T) {
	ledger := newTestLedger(t)
	reservation := testReservation(t)
	_, _ = ledger.Reserve(context.Background(), reservation)
	start := make(chan struct{})
	results := make(chan error, 2)
	go func() { <-start; _, err := ledger.Release(context.Background(), reservation.RequestID); results <- err }()
	go func() {
		<-start
		_, err := ledger.Dispatch(context.Background(), reservation.RequestID, Dispatch{AttemptID: "attempt_1", Provider: "provider-a"})
		results <- err
	}()
	close(start)
	first, second := <-results, <-results
	if (first == nil) == (second == nil) {
		t.Fatalf("transition errors=(%v,%v), want exactly one success", first, second)
	}
	record, err := ledger.Get(context.Background(), reservation.RequestID)
	if err != nil || (record.State != StateReleased && record.State != StateDispatched) {
		t.Fatalf("record=%#v err=%v", record, err)
	}
}

func newTestLedger(t *testing.T) *Ledger {
	t.Helper()
	next := time.Unix(1_800_000_000, 0).UTC()
	ledger, err := NewLedger(func() time.Time { return next })
	if err != nil {
		t.Fatal(err)
	}
	return ledger
}

func testReservation(t *testing.T) Reservation {
	t.Helper()
	subject, err := identity.ParseSubjectID("sub_11111111111111111111111111111111")
	if err != nil {
		t.Fatal(err)
	}
	key, err := identity.ParseKeyID("key_22222222222222222222222222222222")
	if err != nil {
		t.Fatal(err)
	}
	return Reservation{RequestID: "request_1", SubjectID: subject, KeyID: key, Model: "vendor/model", ReservedMicroUSD: 500}
}

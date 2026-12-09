package persistence

import (
	"context"
	"errors"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/creditledger"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/paymentorder"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestPostgresPaymentOrderLifecycle(t *testing.T) {
	raw, ok := os.LookupEnv(candidateTestDatabaseEnv)
	if !ok || strings.TrimSpace(raw) == "" {
		t.Skip(candidateTestDatabaseEnv + " is not set")
	}
	name, e := validateCandidateTestDatabaseURL(raw)
	if e != nil {
		t.Fatal(e)
	}
	f, e := NewPostgresConnectionFactory(candidateIntegrationResources(t, raw), PostgresPoolConfig{MaxOpenConnections: 24, MaxIdleConnections: 12, PingTimeout: 5 * time.Second})
	if e != nil {
		t.Fatal(e)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 40*time.Second)
	defer cancel()
	db, e := f.Open(ctx)
	if e != nil {
		t.Fatal(e)
	}
	assertConnectedDatabase(t, ctx, db, name)
	resetCandidateSchema(t, ctx, db, name)
	t.Cleanup(func() {
		defer db.Close()
		c, x := context.WithTimeout(context.Background(), 10*time.Second)
		defer x()
		resetCandidateSchema(t, c, db, name)
	})
	runner, _ := NewMigrationRunner(db)
	if e = runner.Run(ctx); e != nil {
		t.Fatal(e)
	}
	subjects := createCreditSubjectService(t, db)
	owner, e := subjects.Create(ctx)
	if e != nil {
		t.Fatal(e)
	}
	repo, _ := NewPostgresPaymentOrderRepository(db)
	service, _ := paymentorder.NewService(repo)
	create := paymentorder.CreateCommand{OrderID: "ord_1", SubjectID: owner.ID, AmountMicroUSD: 700, CustomerReference: "checkout-secret", IdempotencyKey: "create-secret"}
	concurrentPaymentCreate(t, ctx, service, create)
	changed := create
	changed.AmountMicroUSD++
	if _, e = service.Create(ctx, changed); !errors.Is(e, paymentorder.ErrConflict) {
		t.Fatalf("changed create=%v", e)
	}
	fulfill := paymentorder.OutcomeCommand{OrderID: create.OrderID, SubjectID: owner.ID, Provider: "testpay", ProviderEventID: "evt-secret", ProviderReference: "charge-secret"}
	concurrentPaymentFulfill(t, ctx, service, fulfill)
	creditRepo, _ := NewPostgresCustomerCreditRepository(db)
	credits, _ := creditledger.NewService(creditRepo)
	if b, e := credits.Balance(ctx, owner.ID); e != nil || b != 700 {
		t.Fatalf("balance=%d err=%v", b, e)
	}
	var grants int
	if e = db.QueryRowContext(ctx, `SELECT count(*) FROM independent_candidate_identity.customer_credit_events WHERE subject_id=$1 AND event_kind='grant'`, owner.ID).Scan(&grants); e != nil || grants != 1 {
		t.Fatalf("grants=%d err=%v", grants, e)
	}
	changedOutcome := fulfill
	changedOutcome.ProviderReference = "different"
	if _, e = service.Fulfill(ctx, changedOutcome); !errors.Is(e, paymentorder.ErrConflict) {
		t.Fatalf("changed webhook=%v", e)
	}
	if _, e = service.Fail(ctx, fulfill); !errors.Is(e, paymentorder.ErrInvalidTransition) {
		t.Fatalf("fail fulfilled=%v", e)
	}
	other, e := subjects.Create(ctx)
	if e != nil {
		t.Fatal(e)
	}
	if _, e = service.Get(ctx, other.ID, create.OrderID); !errors.Is(e, paymentorder.ErrNotFound) {
		t.Fatalf("cross subject=%v", e)
	}
	race := paymentorder.CreateCommand{OrderID: "ord_race", SubjectID: owner.ID, AmountMicroUSD: 300, CustomerReference: "race-ref", IdempotencyKey: "race-idem"}
	if _, e = service.Create(ctx, race); e != nil {
		t.Fatal(e)
	}
	concurrentPaymentTerminalWinner(t, ctx, service, race)
	if _, e = db.ExecContext(ctx, `DELETE FROM independent_candidate_identity.payment_orders WHERE subject_id=$1 AND order_id=$2`, owner.ID, create.OrderID); e == nil {
		t.Fatal("terminal delete allowed")
	}
}
func concurrentPaymentCreate(t *testing.T, ctx context.Context, s *paymentorder.Service, c paymentorder.CreateCommand) {
	t.Helper()
	const n = 20
	var ok atomic.Int64
	var w sync.WaitGroup
	w.Add(n)
	for range n {
		go func() {
			defer w.Done()
			if _, e := s.Create(ctx, c); e == nil {
				ok.Add(1)
			} else {
				t.Errorf("create=%v", e)
			}
		}()
	}
	w.Wait()
	if ok.Load() != n {
		t.Fatalf("creates=%d", ok.Load())
	}
}
func concurrentPaymentFulfill(t *testing.T, ctx context.Context, s *paymentorder.Service, c paymentorder.OutcomeCommand) {
	t.Helper()
	const n = 20
	var ok atomic.Int64
	var w sync.WaitGroup
	w.Add(n)
	for range n {
		go func() {
			defer w.Done()
			if _, e := s.Fulfill(ctx, c); e == nil {
				ok.Add(1)
			} else {
				t.Errorf("fulfill=%v", e)
			}
		}()
	}
	w.Wait()
	if ok.Load() != n {
		t.Fatalf("fulfills=%d", ok.Load())
	}
}
func concurrentPaymentTerminalWinner(t *testing.T, ctx context.Context, s *paymentorder.Service, c paymentorder.CreateCommand) {
	t.Helper()
	start := make(chan struct{})
	results := make(chan error, 2)
	go func() {
		<-start
		_, e := s.Fulfill(ctx, paymentorder.OutcomeCommand{OrderID: c.OrderID, SubjectID: c.SubjectID, Provider: "testpay", ProviderEventID: "race-evt-fulfill", ProviderReference: "race-ref-fulfill"})
		results <- e
	}()
	go func() {
		<-start
		_, e := s.Fail(ctx, paymentorder.OutcomeCommand{OrderID: c.OrderID, SubjectID: c.SubjectID, Provider: "testpay", ProviderEventID: "race-evt-fail", ProviderReference: "race-ref-fail"})
		results <- e
	}()
	close(start)
	success, invalid := 0, 0
	for range 2 {
		e := <-results
		if e == nil {
			success++
		} else if errors.Is(e, paymentorder.ErrInvalidTransition) {
			invalid++
		} else {
			t.Fatalf("race=%v", e)
		}
	}
	if success != 1 || invalid != 1 {
		t.Fatalf("success=%d invalid=%d", success, invalid)
	}
}

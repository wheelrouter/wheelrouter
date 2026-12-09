package persistence

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/creditledger"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/creditreservation"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

func TestPostgresCreditReservationLifecycle(t *testing.T) {
	raw, exists := os.LookupEnv(candidateTestDatabaseEnv)
	if !exists || strings.TrimSpace(raw) == "" {
		t.Skip(candidateTestDatabaseEnv + " is not set")
	}
	databaseName, err := validateCandidateTestDatabaseURL(raw)
	if err != nil {
		t.Fatalf("%s rejected: %v", candidateTestDatabaseEnv, err)
	}
	resources := candidateIntegrationResources(t, raw)
	factory, err := NewPostgresConnectionFactory(resources, PostgresPoolConfig{MaxOpenConnections: 30, MaxIdleConnections: 15, PingTimeout: 5 * time.Second})
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	database, err := factory.Open(ctx)
	if err != nil {
		t.Fatal(err)
	}
	assertConnectedDatabase(t, ctx, database, databaseName)
	resetCandidateSchema(t, ctx, database, databaseName)
	t.Cleanup(func() {
		defer database.Close()
		cleanup, stop := context.WithTimeout(context.Background(), 10*time.Second)
		defer stop()
		resetCandidateSchema(t, cleanup, database, databaseName)
	})
	runner, _ := NewMigrationRunner(database)
	if err := runner.Run(ctx); err != nil {
		t.Fatal(err)
	}

	subjects := createCreditSubjectService(t, database)
	owner, err := subjects.Create(ctx)
	if err != nil {
		t.Fatal(err)
	}
	creditRepository, _ := NewPostgresCustomerCreditRepository(database)
	credits, _ := creditledger.NewService(creditRepository)
	if _, err := credits.Apply(ctx, creditledger.Command{SubjectID: owner.ID, Kind: creditledger.EventGrant, AmountMicroUSD: 1000, ExternalReference: "reservation_grant", IdempotencyKey: "reservation_grant_idem"}); err != nil {
		t.Fatal(err)
	}
	repository, err := NewPostgresCreditReservationRepository(database)
	if err != nil {
		t.Fatal(err)
	}
	reservations, err := creditreservation.NewService(repository)
	if err != nil {
		t.Fatal(err)
	}

	first := creditreservation.ReserveCommand{ReservationID: "rsv_exact", SubjectID: owner.ID, AmountMicroUSD: 100, ExternalReference: "reserve_exact", IdempotencyKey: "reserve_exact_idem"}
	assertConcurrentReservationIdempotency(t, ctx, reservations, first)
	changed := first
	changed.AmountMicroUSD++
	if _, err := reservations.Reserve(ctx, changed); !errors.Is(err, creditreservation.ErrConflict) {
		t.Fatalf("changed reserve idempotency err=%v", err)
	}
	changed = first
	changed.ReservationID, changed.IdempotencyKey = "rsv_other", "reserve_other_idem"
	if _, err := reservations.Reserve(ctx, changed); !errors.Is(err, creditreservation.ErrConflict) {
		t.Fatalf("duplicate reserve reference err=%v", err)
	}

	reservedIDs := assertConcurrentReservationsDoNotOverdraw(t, ctx, reservations, owner.ID)
	if available, err := reservations.Available(ctx, owner.ID); err != nil || available != 0 {
		t.Fatalf("fully reserved available=%d err=%v", available, err)
	}

	release := creditreservation.TerminalCommand{ReservationID: first.ReservationID, SubjectID: owner.ID, ExternalReference: "release_exact", IdempotencyKey: "release_exact_idem"}
	if result, err := reservations.Release(ctx, release); err != nil || result.State != creditreservation.StateReleased {
		t.Fatalf("release=%#v err=%v", result, err)
	}
	if _, err := reservations.Release(ctx, release); err != nil {
		t.Fatalf("exact release retry err=%v", err)
	}
	if available, err := reservations.Available(ctx, owner.ID); err != nil || available != 100 {
		t.Fatalf("released available=%d err=%v", available, err)
	}
	if _, err := reservations.Capture(ctx, creditreservation.TerminalCommand{ReservationID: first.ReservationID, SubjectID: owner.ID, ExternalReference: "late_capture", IdempotencyKey: "late_capture_idem", ActualAmountMicroUSD: 1}); !errors.Is(err, creditreservation.ErrInvalidTransition) {
		t.Fatalf("capture after release err=%v", err)
	}

	captureID := reservedIDs[0]
	if _, err := reservations.Capture(ctx, creditreservation.TerminalCommand{ReservationID: reservedIDs[1], SubjectID: owner.ID, ExternalReference: "capture_too_large", IdempotencyKey: "capture_too_large_idem", ActualAmountMicroUSD: 101}); !errors.Is(err, creditreservation.ErrInvalidInput) {
		t.Fatalf("over-cap capture err=%v", err)
	}
	capture := creditreservation.TerminalCommand{ReservationID: captureID, SubjectID: owner.ID, ExternalReference: "capture_exact", IdempotencyKey: "capture_exact_idem", ActualAmountMicroUSD: 50}
	assertConcurrentCaptureIdempotency(t, ctx, reservations, capture)
	if result, err := reservations.Capture(ctx, capture); err != nil || result.AmountMicroUSD != 100 || result.CapturedAmountMicroUSD != 50 {
		t.Fatalf("partial capture result=%#v err=%v", result, err)
	}
	changedCapture := capture
	changedCapture.ActualAmountMicroUSD = 49
	if _, err := reservations.Capture(ctx, changedCapture); !errors.Is(err, creditreservation.ErrConflict) {
		t.Fatalf("changed capture idempotency err=%v", err)
	}
	if _, err := reservations.Capture(ctx, capture); err != nil {
		t.Fatalf("exact capture retry err=%v", err)
	}
	if available, err := reservations.Available(ctx, owner.ID); err != nil || available != 150 {
		t.Fatalf("captured available=%d err=%v", available, err)
	}
	if balance, err := credits.Balance(ctx, owner.ID); err != nil || balance != 950 {
		t.Fatalf("capture ledger balance=%d err=%v", balance, err)
	}
	assertConcurrentTerminalSingleWinner(t, ctx, reservations, owner.ID, reservedIDs[1])

	other, err := subjects.Create(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := reservations.Get(ctx, other.ID, captureID); !errors.Is(err, creditreservation.ErrNotFound) {
		t.Fatalf("cross-subject get err=%v", err)
	}
	if _, err := credits.Apply(ctx, creditledger.Command{SubjectID: other.ID, Kind: creditledger.EventGrant, AmountMicroUSD: 100, ExternalReference: "other_grant", IdempotencyKey: "other_grant_idem"}); err != nil {
		t.Fatal(err)
	}
	otherReserve := first
	otherReserve.SubjectID, otherReserve.ReservationID = other.ID, "rsv_other_subject"
	if _, err := reservations.Reserve(ctx, otherReserve); err != nil {
		t.Fatalf("subject-scoped reserve identities err=%v", err)
	}
	assertDirectReservationGuards(t, ctx, database, owner.ID, captureID)
}

func assertConcurrentReservationIdempotency(t *testing.T, ctx context.Context, service *creditreservation.Service, command creditreservation.ReserveCommand) {
	t.Helper()
	const workers = 24
	var successes atomic.Int64
	var wait sync.WaitGroup
	wait.Add(workers)
	for range workers {
		go func() {
			defer wait.Done()
			result, err := service.Reserve(ctx, command)
			if err == nil && result.ReservationID == command.ReservationID {
				successes.Add(1)
			} else if err != nil {
				t.Errorf("idempotent reserve err=%v", err)
			}
		}()
	}
	wait.Wait()
	if successes.Load() != workers {
		t.Fatalf("idempotent reserve successes=%d", successes.Load())
	}
}

func assertConcurrentReservationsDoNotOverdraw(t *testing.T, ctx context.Context, service *creditreservation.Service, subjectID identity.SubjectID) []string {
	t.Helper()
	const workers = 18
	var successes, insufficient atomic.Int64
	var wait sync.WaitGroup
	reservedIDs := make(chan string, workers)
	wait.Add(workers)
	for index := range workers {
		go func(index int) {
			defer wait.Done()
			_, err := service.Reserve(ctx, creditreservation.ReserveCommand{ReservationID: fmt.Sprintf("rsv_concurrent_%d", index), SubjectID: subjectID, AmountMicroUSD: 100, ExternalReference: fmt.Sprintf("reserve_concurrent_%d", index), IdempotencyKey: fmt.Sprintf("reserve_concurrent_idem_%d", index)})
			switch {
			case err == nil:
				successes.Add(1)
				reservedIDs <- fmt.Sprintf("rsv_concurrent_%d", index)
			case errors.Is(err, creditreservation.ErrInsufficientCredit):
				insufficient.Add(1)
			default:
				t.Errorf("concurrent reserve err=%v", err)
			}
		}(index)
	}
	wait.Wait()
	close(reservedIDs)
	// The pre-existing 100 micro-USD hold leaves room for nine new holds.
	if successes.Load() != 9 || insufficient.Load() != 9 {
		t.Fatalf("reserve results successes=%d insufficient=%d", successes.Load(), insufficient.Load())
	}
	result := make([]string, 0, successes.Load())
	for id := range reservedIDs {
		result = append(result, id)
	}
	return result
}

func assertConcurrentCaptureIdempotency(t *testing.T, ctx context.Context, service *creditreservation.Service, command creditreservation.TerminalCommand) {
	t.Helper()
	const workers = 16
	var successes atomic.Int64
	var wait sync.WaitGroup
	wait.Add(workers)
	for range workers {
		go func() {
			defer wait.Done()
			result, err := service.Capture(ctx, command)
			if err == nil && result.State == creditreservation.StateCaptured {
				successes.Add(1)
			} else if err != nil {
				t.Errorf("idempotent capture err=%v", err)
			}
		}()
	}
	wait.Wait()
	if successes.Load() != workers {
		t.Fatalf("idempotent capture successes=%d", successes.Load())
	}
}

func assertConcurrentTerminalSingleWinner(t *testing.T, ctx context.Context, service *creditreservation.Service, subjectID identity.SubjectID, reservationID string) {
	t.Helper()
	start := make(chan struct{})
	results := make(chan error, 2)
	go func() {
		<-start
		_, err := service.Capture(ctx, creditreservation.TerminalCommand{ReservationID: reservationID, SubjectID: subjectID, ExternalReference: "terminal_race_capture", IdempotencyKey: "terminal_race_capture_idem", ActualAmountMicroUSD: 30})
		results <- err
	}()
	go func() {
		<-start
		_, err := service.Release(ctx, creditreservation.TerminalCommand{ReservationID: reservationID, SubjectID: subjectID, ExternalReference: "terminal_race_release", IdempotencyKey: "terminal_race_release_idem"})
		results <- err
	}()
	close(start)
	var successes, invalid int
	for range 2 {
		err := <-results
		if err == nil {
			successes++
		} else if errors.Is(err, creditreservation.ErrInvalidTransition) {
			invalid++
		} else {
			t.Fatalf("terminal race err=%v", err)
		}
	}
	if successes != 1 || invalid != 1 {
		t.Fatalf("terminal race successes=%d invalid=%d", successes, invalid)
	}
}

func assertDirectReservationGuards(t *testing.T, ctx context.Context, database *sql.DB, subjectID identity.SubjectID, terminalReservationID string) {
	t.Helper()
	if _, err := database.ExecContext(ctx, `DELETE FROM independent_candidate_identity.credit_reservations WHERE subject_id = $1 AND reservation_id = $2`, subjectID, terminalReservationID); err == nil {
		t.Fatal("database allowed terminal reservation delete")
	}
	if _, err := database.ExecContext(ctx, `UPDATE independent_candidate_identity.credit_reservations SET terminal_reference = 'changed' WHERE subject_id = $1 AND reservation_id = $2`, subjectID, terminalReservationID); err == nil {
		t.Fatal("database allowed terminal reservation update")
	}
	digestA, digestB := bytes.Repeat([]byte{7}, 32), bytes.Repeat([]byte{8}, 32)
	if _, err := database.ExecContext(ctx, `INSERT INTO independent_candidate_identity.credit_reservations (reservation_id, subject_id, amount_micro_usd, reserve_reference, reserve_idempotency_digest, reserve_request_digest) VALUES ('rsv_direct_overdraw', $1, 10000, 'direct_overdraw', $2, $3)`, subjectID, digestA, digestB); err == nil {
		t.Fatal("database allowed direct over-reservation")
	}
}

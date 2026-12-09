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
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

func TestPostgresCustomerCreditLifecycle(t *testing.T) {
	raw, exists := os.LookupEnv(candidateTestDatabaseEnv)
	if !exists || strings.TrimSpace(raw) == "" {
		t.Skip(candidateTestDatabaseEnv + " is not set")
	}
	databaseName, err := validateCandidateTestDatabaseURL(raw)
	if err != nil {
		t.Fatalf("%s rejected: %v", candidateTestDatabaseEnv, err)
	}
	resources := candidateIntegrationResources(t, raw)
	factory, err := NewPostgresConnectionFactory(resources, PostgresPoolConfig{MaxOpenConnections: 24, MaxIdleConnections: 12, PingTimeout: 5 * time.Second})
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	database, err := factory.Open(ctx)
	if err != nil {
		t.Fatal(err)
	}
	assertConnectedDatabase(t, ctx, database, databaseName)
	resetCandidateSchema(t, ctx, database, databaseName)
	t.Cleanup(func() {
		defer database.Close()
		cleanup, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		resetCandidateSchema(t, cleanup, database, databaseName)
	})
	runner, err := NewMigrationRunner(database)
	if err != nil {
		t.Fatal(err)
	}
	if err := runner.Run(ctx); err != nil {
		t.Fatal(err)
	}

	repository, err := NewPostgresCustomerCreditRepository(database)
	if err != nil {
		t.Fatal(err)
	}
	credits, err := creditledger.NewService(repository)
	if err != nil {
		t.Fatal(err)
	}
	subjects := createCreditSubjectService(t, database)
	owner, err := subjects.Create(ctx)
	if err != nil {
		t.Fatal(err)
	}
	grant := creditledger.Command{
		SubjectID: owner.ID, Kind: creditledger.EventGrant, AmountMicroUSD: 1000,
		ExternalReference: "external_grant_1", IdempotencyKey: "idempotency_grant_1",
	}
	grantEventID := assertConcurrentCreditGrantIdempotency(t, ctx, credits, grant)
	if balance, err := credits.Balance(ctx, owner.ID); err != nil || balance != 1000 {
		t.Fatalf("grant balance=%d err=%v", balance, err)
	}
	conflicting := grant
	conflicting.AmountMicroUSD++
	if _, err := credits.Apply(ctx, conflicting); !errors.Is(err, creditledger.ErrConflict) {
		t.Fatalf("conflicting idempotency err=%v", err)
	}
	conflicting = grant
	conflicting.IdempotencyKey = "idempotency_grant_conflict"
	if _, err := credits.Apply(ctx, conflicting); !errors.Is(err, creditledger.ErrConflict) {
		t.Fatalf("conflicting external reference err=%v", err)
	}

	assertConcurrentCreditDebitsDoNotOverdraw(t, ctx, credits, owner.ID)
	if balance, err := credits.Balance(ctx, owner.ID); err != nil || balance != 0 {
		t.Fatalf("debit balance=%d err=%v", balance, err)
	}
	var eventCount int
	if err := database.QueryRowContext(ctx, `SELECT count(*) FROM independent_candidate_identity.customer_credit_events WHERE subject_id = $1`, owner.ID).Scan(&eventCount); err != nil || eventCount != 11 {
		t.Fatalf("event count=%d err=%v", eventCount, err)
	}
	if _, err := database.ExecContext(ctx, `UPDATE independent_candidate_identity.customer_credit_events SET amount_micro_usd = 1 WHERE event_id = $1`, grantEventID); err == nil {
		t.Fatal("database allowed credit event update")
	}
	if _, err := database.ExecContext(ctx, `DELETE FROM independent_candidate_identity.customer_credit_events WHERE event_id = $1`, grantEventID); err == nil {
		t.Fatal("database allowed credit event delete")
	}

	other, err := subjects.Create(ctx)
	if err != nil {
		t.Fatal(err)
	}
	sameExternalIdentity := grant
	sameExternalIdentity.SubjectID = other.ID
	if result, err := credits.Apply(ctx, sameExternalIdentity); err != nil || result.BalanceMicroUSD != 1000 {
		t.Fatalf("subject-scoped identity result=%#v err=%v", result, err)
	}
	if balance, err := credits.Balance(ctx, owner.ID); err != nil || balance != 0 {
		t.Fatalf("other subject changed owner balance=%d err=%v", balance, err)
	}
	assertDirectCreditOverdraftRejected(t, ctx, database, other.ID)
	if _, err := subjects.Disable(ctx, other.ID); err != nil {
		t.Fatal(err)
	}
	disabledGrant := grant
	disabledGrant.SubjectID, disabledGrant.ExternalReference, disabledGrant.IdempotencyKey = other.ID, "disabled_grant", "disabled_idempotency"
	if _, err := credits.Apply(ctx, disabledGrant); !errors.Is(err, creditledger.ErrSubjectUnavailable) {
		t.Fatalf("disabled subject grant err=%v", err)
	}
}

func createCreditSubjectService(t *testing.T, database *sql.DB) *identity.SubjectService {
	t.Helper()
	repository, err := NewPostgresSubjectRepository(database)
	if err != nil {
		t.Fatal(err)
	}
	service, err := identity.NewSubjectService(repository)
	if err != nil {
		t.Fatal(err)
	}
	return service
}

func assertConcurrentCreditGrantIdempotency(t *testing.T, ctx context.Context, credits *creditledger.Service, grant creditledger.Command) int64 {
	t.Helper()
	const workers = 32
	var successes atomic.Int64
	eventIDs := make(chan int64, workers)
	var wait sync.WaitGroup
	wait.Add(workers)
	for range workers {
		go func() {
			defer wait.Done()
			result, err := credits.Apply(ctx, grant)
			if err == nil && result.BalanceMicroUSD == grant.AmountMicroUSD {
				successes.Add(1)
				eventIDs <- result.Event.ID
			}
		}()
	}
	wait.Wait()
	close(eventIDs)
	if successes.Load() != workers {
		t.Fatalf("idempotent grant successes=%d want=%d", successes.Load(), workers)
	}
	var eventID int64
	for current := range eventIDs {
		if eventID == 0 {
			eventID = current
		} else if current != eventID {
			t.Fatalf("idempotent grant event ids differ: %d/%d", eventID, current)
		}
	}
	return eventID
}

func assertConcurrentCreditDebitsDoNotOverdraw(t *testing.T, ctx context.Context, credits *creditledger.Service, subjectID identity.SubjectID) {
	t.Helper()
	const workers = 20
	var successes, insufficient atomic.Int64
	var wait sync.WaitGroup
	wait.Add(workers)
	for index := range workers {
		go func(index int) {
			defer wait.Done()
			_, err := credits.Apply(ctx, creditledger.Command{
				SubjectID: subjectID, Kind: creditledger.EventDebit, AmountMicroUSD: 100,
				ExternalReference: fmt.Sprintf("external_debit_%d", index), IdempotencyKey: fmt.Sprintf("idempotency_debit_%d", index),
			})
			switch {
			case err == nil:
				successes.Add(1)
			case errors.Is(err, creditledger.ErrInsufficientCredit):
				insufficient.Add(1)
			default:
				t.Errorf("concurrent debit err=%v", err)
			}
		}(index)
	}
	wait.Wait()
	if successes.Load() != 10 || insufficient.Load() != 10 {
		t.Fatalf("debit results successes=%d insufficient=%d", successes.Load(), insufficient.Load())
	}
}

func assertDirectCreditOverdraftRejected(t *testing.T, ctx context.Context, database *sql.DB, subjectID identity.SubjectID) {
	t.Helper()
	digest := bytes.Repeat([]byte{1}, 32)
	requestDigest := bytes.Repeat([]byte{2}, 32)
	if _, err := database.ExecContext(ctx, `
INSERT INTO independent_candidate_identity.customer_credit_events
    (subject_id, event_kind, amount_micro_usd, external_reference, idempotency_digest, request_digest)
VALUES ($1, 'debit', 1001, 'direct_overdraft', $2, $3)`, subjectID, digest, requestDigest); err == nil {
		t.Fatal("database allowed direct credit overdraft")
	}
}

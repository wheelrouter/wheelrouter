package persistence

import (
	"context"
	"errors"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageledger"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usagerecovery"
)

func TestPostgresUsageRecoveryLifecycle(t *testing.T) {
	raw, exists := os.LookupEnv(candidateTestDatabaseEnv)
	if !exists || strings.TrimSpace(raw) == "" {
		t.Skip(candidateTestDatabaseEnv + " is not set")
	}
	databaseName, err := validateCandidateTestDatabaseURL(raw)
	if err != nil {
		t.Fatalf("%s rejected: %v", candidateTestDatabaseEnv, err)
	}
	resources := candidateIntegrationResources(t, raw)
	factory, err := NewPostgresConnectionFactory(resources, PostgresPoolConfig{MaxOpenConnections: 16, MaxIdleConnections: 8, PingTimeout: 5 * time.Second})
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

	ledgerRepository, err := NewPostgresUsageLedgerRepository(database)
	if err != nil {
		t.Fatal(err)
	}
	ledger, err := usageledger.NewService(ledgerRepository)
	if err != nil {
		t.Fatal(err)
	}
	base := createUsageLedgerOwner(t, ctx, database)
	makePending := func(requestID, attemptID string, reserved int64) {
		t.Helper()
		reservation := base
		reservation.RequestID, reservation.ReservedMicroUSD = requestID, reserved
		if _, err := ledger.Reserve(ctx, reservation); err != nil {
			t.Fatal(err)
		}
		if _, err := ledger.Dispatch(ctx, requestID, usageledger.Dispatch{AttemptID: attemptID, Provider: "provider-never-replayed"}); err != nil {
			t.Fatal(err)
		}
		if _, err := ledger.MarkAmbiguous(ctx, requestID, attemptID); err != nil {
			t.Fatal(err)
		}
	}

	makePending("request_operator_settle", "attempt_operator_settle", 900)
	makePending("request_operator_release", "attempt_operator_release", 500)
	repository, err := NewPostgresUsageRecoveryRepository(database)
	if err != nil {
		t.Fatal(err)
	}
	decidedAt := time.Now().UTC().Add(time.Second).Truncate(time.Microsecond)
	service, err := usagerecovery.NewService(repository, func() time.Time { return decidedAt })
	if err != nil {
		t.Fatal(err)
	}

	settle := usagerecovery.Command{
		DecisionID: "decision_operator_settle", RequestID: "request_operator_settle", AttemptID: "attempt_operator_settle",
		OperatorID: "operator_incident_commander", ReasonCode: "verified_provider_receipt", Kind: usagerecovery.DecisionSettle,
		Settlement: &usagerecovery.Settlement{ReceiptID: "receipt_operator_settle", ProviderRequestID: "provider_request_settle", InputTokens: 10, OutputTokens: 5, ActualMicroUSD: 700},
	}
	assertConcurrentExactUsageRecovery(t, service, settle, decidedAt)
	settled, err := ledgerRepository.Get(ctx, settle.RequestID)
	if err != nil || settled.State != usageledger.StateSettled || settled.Settlement == nil || settled.Settlement.AmountMicroUSD != 700 {
		t.Fatalf("settled record=%#v err=%v", settled, err)
	}

	releaseA := usagerecovery.Command{DecisionID: "decision_operator_release_a", RequestID: "request_operator_release", AttemptID: "attempt_operator_release", OperatorID: "operator_a", ReasonCode: "verified_no_usage", Kind: usagerecovery.DecisionRelease}
	releaseB := releaseA
	releaseB.DecisionID, releaseB.OperatorID = "decision_operator_release_b", "operator_b"
	winner := assertConcurrentConflictingUsageRecovery(t, service, releaseA, releaseB)
	repeated, err := service.Resolve(ctx, winner)
	if err != nil || repeated.DecisionID != winner.DecisionID || !repeated.DecidedAt.Equal(decidedAt) {
		t.Fatalf("idempotent release=%#v err=%v", repeated, err)
	}
	released, err := ledgerRepository.Get(ctx, releaseA.RequestID)
	if err != nil || released.State != usageledger.StateReleased || released.AttemptID != releaseA.AttemptID || released.Provider != "provider-never-replayed" {
		t.Fatalf("released record=%#v err=%v", released, err)
	}

	makePending("request_operator_overage", "attempt_operator_overage", 100)
	overage := usagerecovery.Command{
		DecisionID: "decision_operator_overage", RequestID: "request_operator_overage", AttemptID: "attempt_operator_overage",
		OperatorID: "operator_a", ReasonCode: "provider_receipt", Kind: usagerecovery.DecisionSettle,
		Settlement: &usagerecovery.Settlement{ReceiptID: "receipt_operator_overage", InputTokens: 1, OutputTokens: 1, ActualMicroUSD: 101},
	}
	if _, err := service.Resolve(ctx, overage); !errors.Is(err, usagerecovery.ErrConflict) {
		t.Fatalf("over-reservation settlement err=%v", err)
	}
	stillPending, err := ledgerRepository.Get(ctx, overage.RequestID)
	if err != nil || stillPending.State != usageledger.StatePending {
		t.Fatalf("overage target=%#v err=%v", stillPending, err)
	}
	if _, err := database.ExecContext(ctx, `
UPDATE independent_candidate_identity.usage_ledger_records
SET state = 'released', updated_at = CURRENT_TIMESTAMP, version = version + 1
WHERE request_id = $1`, overage.RequestID); err == nil {
		t.Fatal("database allowed pending release without immutable operator attribution")
	}

	reserved := base
	reserved.RequestID = "request_operator_reserved"
	if _, err := ledger.Reserve(ctx, reserved); err != nil {
		t.Fatal(err)
	}
	if _, err := service.Resolve(ctx, usagerecovery.Command{
		DecisionID: "decision_operator_reserved", RequestID: reserved.RequestID, AttemptID: "attempt_not_dispatched",
		OperatorID: "operator_a", ReasonCode: "verified_no_usage", Kind: usagerecovery.DecisionRelease,
	}); !errors.Is(err, usagerecovery.ErrInvalidTransition) {
		t.Fatalf("non-pending recovery err=%v", err)
	}

	var decisions int
	if err := database.QueryRowContext(ctx, `SELECT count(*) FROM independent_candidate_identity.usage_operator_decisions`).Scan(&decisions); err != nil || decisions != 2 {
		t.Fatalf("decision count=%d err=%v", decisions, err)
	}
	if _, err := database.ExecContext(ctx, `UPDATE independent_candidate_identity.usage_operator_decisions SET reason_code = 'rewritten' WHERE request_id = $1`, releaseA.RequestID); err == nil {
		t.Fatal("database allowed immutable operator decision update")
	}
	if _, err := database.ExecContext(ctx, `DELETE FROM independent_candidate_identity.usage_operator_decisions WHERE request_id = $1`, releaseA.RequestID); err == nil {
		t.Fatal("database allowed immutable operator decision deletion")
	}
	for _, forbidden := range []string{"authorization", "raw_auth", "secret", "credential"} {
		var count int
		if err := database.QueryRowContext(ctx, `
SELECT count(*) FROM information_schema.columns
WHERE table_schema = 'independent_candidate_identity'
  AND table_name = 'usage_operator_decisions'
  AND lower(column_name) LIKE '%' || $1 || '%'`, forbidden).Scan(&count); err != nil || count != 0 {
			t.Fatalf("forbidden decision column %q count=%d err=%v", forbidden, count, err)
		}
	}
}

func assertConcurrentExactUsageRecovery(t *testing.T, service *usagerecovery.Service, command usagerecovery.Command, decidedAt time.Time) {
	t.Helper()
	const workers = 8
	results := make(chan usagerecovery.Decision, workers)
	errorsChannel := make(chan error, workers)
	var group sync.WaitGroup
	for index := 0; index < workers; index++ {
		group.Add(1)
		go func() {
			defer group.Done()
			decision, err := service.Resolve(context.Background(), command)
			results <- decision
			errorsChannel <- err
		}()
	}
	group.Wait()
	close(results)
	close(errorsChannel)
	for err := range errorsChannel {
		if err != nil {
			t.Errorf("exact concurrent recovery err=%v", err)
		}
	}
	for decision := range results {
		if decision.DecisionID != command.DecisionID || !decision.DecidedAt.Equal(decidedAt) {
			t.Errorf("decision=%#v", decision)
		}
	}
}

func assertConcurrentConflictingUsageRecovery(t *testing.T, service *usagerecovery.Service, left, right usagerecovery.Command) usagerecovery.Command {
	t.Helper()
	commands := []usagerecovery.Command{left, right}
	type result struct {
		command  usagerecovery.Command
		decision usagerecovery.Decision
		err      error
	}
	results := make(chan result, len(commands))
	var group sync.WaitGroup
	for _, command := range commands {
		command := command
		group.Add(1)
		go func() {
			defer group.Done()
			decision, err := service.Resolve(context.Background(), command)
			results <- result{command: command, decision: decision, err: err}
		}()
	}
	group.Wait()
	close(results)
	var winner usagerecovery.Command
	successes, conflicts := 0, 0
	for result := range results {
		switch {
		case result.err == nil:
			successes++
			winner = result.command
		case errors.Is(result.err, usagerecovery.ErrConflict):
			conflicts++
		default:
			t.Errorf("unexpected recovery err=%v", result.err)
		}
	}
	if successes != 1 || conflicts != 1 {
		t.Fatalf("successes=%d conflicts=%d", successes, conflicts)
	}
	return winner
}

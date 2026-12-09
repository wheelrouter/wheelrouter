package persistence

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/sessionauth"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/sessionhttp"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageaudit"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usagehttp"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageledger"
)

func TestPostgresUsageLedgerLifecycle(t *testing.T) {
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

	reservation := createUsageLedgerOwner(t, ctx, database)
	repository, err := NewPostgresUsageLedgerRepository(database)
	if err != nil {
		t.Fatal(err)
	}
	service, err := usageledger.NewService(repository)
	if err != nil {
		t.Fatal(err)
	}
	assertConcurrentUsageReserve(t, ctx, service, reservation)
	conflicting := reservation
	conflicting.ReservedMicroUSD++
	if _, err := service.Reserve(ctx, conflicting); !errors.Is(err, usageledger.ErrConflict) {
		t.Fatalf("conflicting reserve err=%v", err)
	}

	dispatch := usageledger.Dispatch{AttemptID: "attempt_ledger_1", Provider: "provider-a"}
	if _, err := service.Dispatch(ctx, reservation.RequestID, dispatch); err != nil {
		t.Fatal(err)
	}
	if _, err := service.MarkAmbiguous(ctx, reservation.RequestID, dispatch.AttemptID); err != nil {
		t.Fatal(err)
	}
	receipt := usageledger.SettlementReceipt{
		ReceiptID: "receipt_ledger_1", AttemptID: dispatch.AttemptID, ProviderRequestID: "provider_request_1",
		InputTokens: 100, OutputTokens: 20, AmountMicroUSD: 450,
	}
	assertConcurrentUsageSettlement(t, ctx, service, reservation.RequestID, receipt)

	freshRepository, err := NewPostgresUsageLedgerRepository(database)
	if err != nil {
		t.Fatal(err)
	}
	record, err := freshRepository.Get(ctx, reservation.RequestID)
	if err != nil || record.State != usageledger.StateSettled || record.Settlement == nil || *record.Settlement != receipt {
		t.Fatalf("durable record=%#v err=%v", record, err)
	}
	if _, err := database.ExecContext(ctx, `UPDATE independent_candidate_identity.usage_ledger_records SET settled_micro_usd = 1 WHERE request_id = $1`, reservation.RequestID); err == nil {
		t.Fatal("database allowed terminal financial history overwrite")
	}
	assertUsageReceiptCannotMoveBetweenRequests(t, ctx, service, reservation, receipt)

	assertConcurrentUsageReceiptConflict(t, ctx, service, reservation)
	assertConcurrentUsageDispatchRelease(t, ctx, service, reservation)
	assertUsageOwnerReads(t, ctx, database, repository, service, reservation)
	assertPendingUsageAudit(t, ctx, database, reservation)
}

func assertPendingUsageAudit(t *testing.T, ctx context.Context, database *sql.DB, owner usageledger.Reservation) {
	t.Helper()
	asOf := time.Now().UTC().Truncate(time.Microsecond)
	oldPending, newPending := asOf.Add(-2*time.Hour), asOf.Add(-5*time.Minute)
	for _, fixture := range []struct {
		requestID    string
		pendingSince time.Time
	}{
		{requestID: "request_audit_old", pendingSince: oldPending},
		{requestID: "request_audit_new", pendingSince: newPending},
	} {
		if _, err := database.ExecContext(ctx, `
INSERT INTO independent_candidate_identity.usage_ledger_records
    (request_id, subject_id, key_id, model, reserved_micro_usd, state, attempt_id, provider, created_at, updated_at)
VALUES ($1, $2, $3, 'vendor/audit-model', 700, 'pending', $4, 'private-provider', $5, $5)`,
			fixture.requestID, string(owner.SubjectID), string(owner.KeyID), "attempt_"+fixture.requestID, fixture.pendingSince,
		); err != nil {
			t.Fatal(err)
		}
	}
	reader, err := NewPostgresUsageAuditReader(database)
	if err != nil {
		t.Fatal(err)
	}
	audit, err := usageaudit.NewService(reader, 30*time.Minute, func() time.Time { return asOf })
	if err != nil {
		t.Fatal(err)
	}
	first, err := audit.List(ctx, usageaudit.Query{Limit: 1})
	if err != nil || len(first.Entries) != 1 || first.Entries[0].RequestID != "request_audit_old" ||
		first.Entries[0].Action != usageaudit.ActionManualReview || first.Next == nil || first.Summary.ManualReview != 1 {
		t.Fatalf("first pending audit page=%#v err=%v", first, err)
	}
	second, err := audit.List(ctx, usageaudit.Query{Limit: 1, After: first.Next})
	if err != nil || len(second.Entries) != 1 || second.Entries[0].RequestID != "request_audit_new" ||
		second.Entries[0].Action != usageaudit.ActionWait || second.Summary.Wait != 1 || second.Next != nil {
		t.Fatalf("second pending audit page=%#v err=%v", second, err)
	}
	var unchanged int
	if err := database.QueryRowContext(ctx, `
SELECT count(*) FROM independent_candidate_identity.usage_ledger_records
WHERE state = 'pending' AND provider = 'private-provider' AND receipt_id IS NULL`,
	).Scan(&unchanged); err != nil || unchanged != 2 {
		t.Fatalf("audit mutated pending rows count=%d err=%v", unchanged, err)
	}
}

func assertUsageOwnerReads(t *testing.T, ctx context.Context, database *sql.DB, repository *PostgresUsageLedgerRepository, service *usageledger.Service, owner usageledger.Reservation) {
	t.Helper()
	foreign := createUsageLedgerOwner(t, ctx, database)
	foreign.RequestID = "request_ledger_foreign"
	if _, err := service.Reserve(ctx, foreign); err != nil {
		t.Fatal(err)
	}
	if _, err := repository.GetBySubject(ctx, owner.SubjectID, foreign.RequestID); !errors.Is(err, usageledger.ErrNotFound) {
		t.Fatalf("cross-subject detail err=%v", err)
	}
	foreignRecord, err := repository.GetBySubject(ctx, foreign.SubjectID, foreign.RequestID)
	if err != nil || foreignRecord.SubjectID != foreign.SubjectID {
		t.Fatalf("owned detail=%#v err=%v", foreignRecord, err)
	}
	first, err := repository.ListBySubject(ctx, owner.SubjectID, usageledger.ListQuery{Limit: 1})
	if err != nil || len(first.Records) != 1 || first.Next == nil || first.Records[0].SubjectID != owner.SubjectID {
		t.Fatalf("first owner page=%#v err=%v", first, err)
	}
	second, err := repository.ListBySubject(ctx, owner.SubjectID, usageledger.ListQuery{Limit: 1, After: first.Next})
	if err != nil || len(second.Records) != 1 || second.Records[0].SubjectID != owner.SubjectID || second.Records[0].RequestID == first.Records[0].RequestID {
		t.Fatalf("second owner page=%#v err=%v", second, err)
	}
	foreignPage, err := repository.ListBySubject(ctx, foreign.SubjectID, usageledger.ListQuery{Limit: usageledger.MaximumListLimit})
	if err != nil || len(foreignPage.Records) != 1 || foreignPage.Records[0].RequestID != foreign.RequestID || foreignPage.Next != nil {
		t.Fatalf("foreign owner page=%#v err=%v", foreignPage, err)
	}
	assertUsageHTTPUsesDatabaseSessionOwner(t, ctx, database, repository, owner.SubjectID, foreign.RequestID)
}

func assertUsageHTTPUsesDatabaseSessionOwner(t *testing.T, ctx context.Context, database *sql.DB, repository *PostgresUsageLedgerRepository, owner identity.SubjectID, foreignRequestID string) {
	t.Helper()
	sessionRepository, err := NewPostgresSessionRepository(database)
	if err != nil {
		t.Fatal(err)
	}
	sessions, err := identity.NewSessionService(sessionRepository)
	if err != nil {
		t.Fatal(err)
	}
	created, err := sessions.Create(ctx, owner, time.Now().UTC().Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	usageHandler, err := usagehttp.NewHandler(sessionauth.ContextResolver{}, repository)
	if err != nil {
		t.Fatal(err)
	}
	boundary, err := sessionauth.NewBoundary(sessions, sessionauth.RequestPolicy{TrustedOrigins: []string{"https://console.wheelrouter.example"}})
	if err != nil {
		t.Fatal(err)
	}
	handler := boundary.Wrap(usageHandler)
	request := httptest.NewRequest(http.MethodGet, usagehttp.CollectionPath+"?limit=1", nil)
	request.Header.Set("Cookie", sessionhttp.CookieName+"="+created.Plaintext)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK || strings.Contains(response.Body.String(), "subject_id") || strings.Contains(response.Body.String(), "key_id") || strings.Contains(response.Body.String(), "provider_request_id") {
		t.Fatalf("unsafe usage list status=%d body=%q", response.Code, response.Body.String())
	}
	request = httptest.NewRequest(http.MethodGet, usagehttp.CollectionPath+"/"+foreignRequestID, nil)
	request.Header.Set("Cookie", sessionhttp.CookieName+"="+created.Plaintext)
	response = httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusNotFound || strings.Contains(response.Body.String(), foreignRequestID) {
		t.Fatalf("cross-owner HTTP detail status=%d body=%q", response.Code, response.Body.String())
	}
}

func assertUsageReceiptCannotMoveBetweenRequests(t *testing.T, ctx context.Context, service *usageledger.Service, base usageledger.Reservation, used usageledger.SettlementReceipt) {
	t.Helper()
	reservation := base
	reservation.RequestID = "request_ledger_reused_receipt"
	if _, err := service.Reserve(ctx, reservation); err != nil {
		t.Fatal(err)
	}
	dispatch := usageledger.Dispatch{AttemptID: "attempt_ledger_reused_receipt", Provider: "provider-a"}
	if _, err := service.Dispatch(ctx, reservation.RequestID, dispatch); err != nil {
		t.Fatal(err)
	}
	used.AttemptID = dispatch.AttemptID
	if _, err := service.Settle(ctx, reservation.RequestID, used); !errors.Is(err, usageledger.ErrConflict) {
		t.Fatalf("reused receipt err=%v", err)
	}
	record, err := service.Get(ctx, reservation.RequestID)
	if err != nil || record.State != usageledger.StateDispatched || record.Settlement != nil {
		t.Fatalf("reused receipt changed record=%#v err=%v", record, err)
	}
}

func createUsageLedgerOwner(t *testing.T, ctx context.Context, database *sql.DB) usageledger.Reservation {
	t.Helper()
	subjectRepository, err := NewPostgresSubjectRepository(database)
	if err != nil {
		t.Fatal(err)
	}
	subjects, err := identity.NewSubjectService(subjectRepository)
	if err != nil {
		t.Fatal(err)
	}
	subject, err := subjects.Create(ctx)
	if err != nil {
		t.Fatal(err)
	}
	keyRepository, err := NewPostgresAPIKeyRepository(database)
	if err != nil {
		t.Fatal(err)
	}
	keys, err := identity.NewAPIKeyService(keyRepository)
	if err != nil {
		t.Fatal(err)
	}
	scope, err := identity.ParseScope("inference:chat")
	if err != nil {
		t.Fatal(err)
	}
	key, err := keys.Create(ctx, subject.ID, identity.AccessPolicy{Scopes: identity.ScopeGrant{Values: []identity.Scope{scope}}})
	if err != nil {
		t.Fatal(err)
	}
	return usageledger.Reservation{RequestID: "request_ledger_1", SubjectID: subject.ID, KeyID: key.Key.ID, Model: "vendor/model", ReservedMicroUSD: 500}
}

func assertConcurrentUsageReserve(t *testing.T, ctx context.Context, service *usageledger.Service, reservation usageledger.Reservation) {
	t.Helper()
	const workers = 32
	var successes atomic.Int64
	var wait sync.WaitGroup
	wait.Add(workers)
	for range workers {
		go func() {
			defer wait.Done()
			record, err := service.Reserve(ctx, reservation)
			if err == nil && record.State == usageledger.StateReserved {
				successes.Add(1)
			}
		}()
	}
	wait.Wait()
	if successes.Load() != workers {
		t.Fatalf("idempotent reserve successes=%d want=%d", successes.Load(), workers)
	}
}

func assertConcurrentUsageSettlement(t *testing.T, ctx context.Context, service *usageledger.Service, requestID string, receipt usageledger.SettlementReceipt) {
	t.Helper()
	const workers = 32
	var successes atomic.Int64
	var wait sync.WaitGroup
	wait.Add(workers)
	for range workers {
		go func() {
			defer wait.Done()
			record, err := service.Settle(ctx, requestID, receipt)
			if err == nil && record.State == usageledger.StateSettled {
				successes.Add(1)
			}
		}()
	}
	wait.Wait()
	if successes.Load() != workers {
		t.Fatalf("idempotent settlement successes=%d want=%d", successes.Load(), workers)
	}
}

func assertConcurrentUsageReceiptConflict(t *testing.T, ctx context.Context, service *usageledger.Service, base usageledger.Reservation) {
	t.Helper()
	reservation := base
	reservation.RequestID = "request_ledger_conflict"
	_, _ = service.Reserve(ctx, reservation)
	dispatch := usageledger.Dispatch{AttemptID: "attempt_ledger_conflict", Provider: "provider-a"}
	_, _ = service.Dispatch(ctx, reservation.RequestID, dispatch)
	const workers = 32
	var winners atomic.Int64
	var wait sync.WaitGroup
	wait.Add(workers)
	for index := range workers {
		go func(index int) {
			defer wait.Done()
			_, err := service.Settle(ctx, reservation.RequestID, usageledger.SettlementReceipt{
				ReceiptID: fmt.Sprintf("receipt_conflict_%d", index), AttemptID: dispatch.AttemptID, AmountMicroUSD: int64(index),
			})
			if err == nil {
				winners.Add(1)
			} else if !errors.Is(err, usageledger.ErrConflict) {
				t.Errorf("conflicting receipt err=%v", err)
			}
		}(index)
	}
	wait.Wait()
	if winners.Load() != 1 {
		t.Fatalf("conflicting settlement winners=%d want=1", winners.Load())
	}
}

func assertConcurrentUsageDispatchRelease(t *testing.T, ctx context.Context, service *usageledger.Service, base usageledger.Reservation) {
	t.Helper()
	reservation := base
	reservation.RequestID = "request_ledger_transition"
	_, _ = service.Reserve(ctx, reservation)
	start := make(chan struct{})
	results := make(chan error, 2)
	go func() { <-start; _, err := service.Release(ctx, reservation.RequestID); results <- err }()
	go func() {
		<-start
		_, err := service.Dispatch(ctx, reservation.RequestID, usageledger.Dispatch{AttemptID: "attempt_transition", Provider: "provider-a"})
		results <- err
	}()
	close(start)
	first, second := <-results, <-results
	if (first == nil) == (second == nil) {
		t.Fatalf("transition errors=(%v,%v), want one winner", first, second)
	}
}

package persistence

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"errors"
	"fmt"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/registration"
)

type registrationCall struct {
	query string
	args  []any
}

type fakeRegistrationDatabase struct {
	transaction *fakeRegistrationTransaction
	err         error
	begins      int
}

func (database *fakeRegistrationDatabase) BeginRegistration(context.Context) (registrationTransaction, error) {
	database.begins++
	if database.err != nil {
		return nil, database.err
	}
	return database.transaction, nil
}

type fakeRegistrationTransaction struct {
	mu                sync.Mutex
	calls             []registrationCall
	receipt           *fakeRegistrationRow
	credential        *fakeRegistrationRow
	execErrorContains string
	rowsAffected      int64
	commitError       error
	commits           int
	rollbacks         int
}

func (transaction *fakeRegistrationTransaction) ExecContext(_ context.Context, query string, args ...any) (sql.Result, error) {
	transaction.mu.Lock()
	defer transaction.mu.Unlock()
	transaction.calls = append(transaction.calls, registrationCall{query: query, args: append([]any(nil), args...)})
	if transaction.execErrorContains != "" && strings.Contains(query, transaction.execErrorContains) {
		return nil, errors.New("postgres://secret/private")
	}
	rows := transaction.rowsAffected
	if rows == 0 {
		rows = 1
	}
	return fakeRegistrationResult(rows), nil
}

func (transaction *fakeRegistrationTransaction) QueryRowContext(_ context.Context, query string, args ...any) rowScanner {
	transaction.mu.Lock()
	defer transaction.mu.Unlock()
	transaction.calls = append(transaction.calls, registrationCall{query: query, args: append([]any(nil), args...)})
	if strings.Contains(query, "registration_receipts") {
		if transaction.receipt == nil {
			return fakeRegistrationRow{err: sql.ErrNoRows}
		}
		return *transaction.receipt
	}
	if strings.Contains(query, "registration_credentials") {
		if transaction.credential == nil {
			return fakeRegistrationRow{err: sql.ErrNoRows}
		}
		return *transaction.credential
	}
	return fakeRegistrationRow{err: errors.New("unexpected query")}
}

func (transaction *fakeRegistrationTransaction) Commit() error {
	transaction.mu.Lock()
	defer transaction.mu.Unlock()
	transaction.commits++
	return transaction.commitError
}

func (transaction *fakeRegistrationTransaction) Rollback() error {
	transaction.mu.Lock()
	defer transaction.mu.Unlock()
	transaction.rollbacks++
	return nil
}

type fakeRegistrationRow struct {
	values []any
	err    error
}

func (row fakeRegistrationRow) Scan(destinations ...any) error {
	if row.err != nil {
		return row.err
	}
	if len(destinations) != len(row.values) {
		return fmt.Errorf("scan destination mismatch")
	}
	for index, destination := range destinations {
		switch target := destination.(type) {
		case *[]byte:
			value, ok := row.values[index].([]byte)
			if !ok {
				return fmt.Errorf("scan bytea mismatch")
			}
			*target = append([]byte(nil), value...)
		case *string:
			value, ok := row.values[index].(string)
			if !ok {
				return fmt.Errorf("scan string mismatch")
			}
			*target = value
		case *time.Time:
			value, ok := row.values[index].(time.Time)
			if !ok {
				return fmt.Errorf("scan time mismatch")
			}
			*target = value
		case *sql.NullTime:
			if row.values[index] == nil {
				*target = sql.NullTime{}
				continue
			}
			value, ok := row.values[index].(time.Time)
			if !ok {
				return fmt.Errorf("scan nullable time mismatch")
			}
			*target = sql.NullTime{Time: value, Valid: true}
		default:
			return fmt.Errorf("unsupported scan destination")
		}
	}
	return nil
}

type fakeRegistrationResult int64

func (fakeRegistrationResult) LastInsertId() (int64, error) { return 0, errors.New("unsupported") }
func (result fakeRegistrationResult) RowsAffected() (int64, error) {
	return int64(result), nil
}

func repositoryAttempt(t *testing.T) registration.Attempt {
	t.Helper()
	id, err := identity.ParseSubjectID("sub_42424242424242424242424242424242")
	if err != nil {
		t.Fatal(err)
	}
	registeredAt := time.Date(2026, 9, 22, 8, 0, 0, 0, time.UTC)
	return registration.Attempt{
		CredentialDigest:  sha256.Sum256([]byte("one-time-credential")),
		IdempotencyDigest: sha256.Sum256([]byte("idempotency-key")),
		RequestDigest:     sha256.Sum256([]byte("request-fingerprint")),
		Subject:           identity.Subject{ID: id, Status: identity.SubjectActive, CreatedAt: registeredAt},
		RegisteredAt:      registeredAt,
	}
}

func TestPostgresRegistrationCreatesSubjectConsumesCredentialAndRecordsReceiptInOneTransaction(t *testing.T) {
	attempt := repositoryAttempt(t)
	transaction := &fakeRegistrationTransaction{
		credential: &fakeRegistrationRow{values: []any{attempt.CredentialDigest[:]}},
	}
	database := &fakeRegistrationDatabase{transaction: transaction}
	repository, err := newPostgresRegistrationRepository(database)
	if err != nil {
		t.Fatal(err)
	}

	summary, err := repository.Register(context.Background(), attempt)
	if err != nil {
		t.Fatal(err)
	}
	if summary.ID != attempt.Subject.ID || summary.Status != identity.SubjectActive || !summary.CreatedAt.Equal(attempt.RegisteredAt) {
		t.Fatalf("summary = %#v", summary)
	}
	if database.begins != 1 || transaction.commits != 1 || transaction.rollbacks != 1 {
		t.Fatalf("transaction lifecycle: begins=%d commits=%d rollbacks=%d", database.begins, transaction.commits, transaction.rollbacks)
	}
	if len(transaction.calls) != 6 {
		t.Fatalf("calls = %d: %#v", len(transaction.calls), transaction.calls)
	}
	wantFragments := []string{
		"pg_advisory_xact_lock", "registration_receipts", "registration_credentials",
		"INSERT INTO independent_candidate_identity.subjects", "UPDATE independent_candidate_identity.registration_credentials",
		"INSERT INTO independent_candidate_identity.registration_receipts",
	}
	for index, fragment := range wantFragments {
		if !strings.Contains(transaction.calls[index].query, fragment) {
			t.Fatalf("call %d is not %q: %s", index, fragment, transaction.calls[index].query)
		}
		assertRegistrationSQLBoundary(t, transaction.calls[index])
	}
}

func TestPostgresRegistrationReplaysOriginalSummaryAfterSubjectLifecycleChanges(t *testing.T) {
	attempt := repositoryAttempt(t)
	transaction := &fakeRegistrationTransaction{receipt: &fakeRegistrationRow{values: []any{
		attempt.RequestDigest[:], string(attempt.Subject.ID), attempt.Subject.CreatedAt,
	}}}
	repository, _ := newPostgresRegistrationRepository(&fakeRegistrationDatabase{transaction: transaction})
	summary, err := repository.Register(context.Background(), attempt)
	if err != nil || summary.ID != attempt.Subject.ID {
		t.Fatalf("summary=%#v error=%v", summary, err)
	}
	if len(transaction.calls) != 2 || transaction.commits != 1 {
		t.Fatalf("replay mutated state: calls=%d commits=%d", len(transaction.calls), transaction.commits)
	}
	if strings.Contains(strings.ToLower(transaction.calls[1].query), "join") || strings.Contains(strings.ToLower(transaction.calls[1].query), "subject.status") {
		t.Fatalf("replay depends on mutable subject lifecycle: %s", transaction.calls[1].query)
	}
}

func TestPostgresRegistrationReceiptLookupReplaysBeforeSubjectGeneration(t *testing.T) {
	attempt := repositoryAttempt(t)
	transaction := &fakeRegistrationTransaction{receipt: &fakeRegistrationRow{values: []any{
		attempt.RequestDigest[:], string(attempt.Subject.ID), attempt.Subject.CreatedAt,
	}}}
	repository, _ := newPostgresRegistrationRepository(&fakeRegistrationDatabase{transaction: transaction})
	summary, found, err := repository.FindReceipt(context.Background(), registration.RequestKey{
		IdempotencyDigest: attempt.IdempotencyDigest, RequestDigest: attempt.RequestDigest,
	})
	if err != nil || !found || summary.ID != attempt.Subject.ID || summary.Status != identity.SubjectActive {
		t.Fatalf("summary=%#v found=%v error=%v", summary, found, err)
	}
	if len(transaction.calls) != 2 || transaction.commits != 1 || transaction.rollbacks != 1 {
		t.Fatalf("lookup lifecycle: calls=%d commits=%d rollbacks=%d", len(transaction.calls), transaction.commits, transaction.rollbacks)
	}
}

func TestPostgresRegistrationRejectsConflictingReplayBeforeCredentialLookup(t *testing.T) {
	attempt := repositoryAttempt(t)
	different := sha256.Sum256([]byte("different request"))
	transaction := &fakeRegistrationTransaction{receipt: &fakeRegistrationRow{values: []any{
		different[:], string(attempt.Subject.ID), attempt.Subject.CreatedAt,
	}}}
	repository, _ := newPostgresRegistrationRepository(&fakeRegistrationDatabase{transaction: transaction})
	if _, err := repository.Register(context.Background(), attempt); err != registration.ErrConflict {
		t.Fatalf("error = %v", err)
	}
	if len(transaction.calls) != 2 || transaction.commits != 0 || transaction.rollbacks != 1 {
		t.Fatalf("conflict reached mutation: calls=%d commits=%d rollbacks=%d", len(transaction.calls), transaction.commits, transaction.rollbacks)
	}
}

func TestPostgresRegistrationRejectsMissingOrConsumedCredentialWithoutCreatingSubject(t *testing.T) {
	attempt := repositoryAttempt(t)
	transaction := &fakeRegistrationTransaction{}
	repository, _ := newPostgresRegistrationRepository(&fakeRegistrationDatabase{transaction: transaction})
	if _, err := repository.Register(context.Background(), attempt); err != registration.ErrRejected {
		t.Fatalf("error = %v", err)
	}
	if len(transaction.calls) != 3 || transaction.commits != 0 || transaction.rollbacks != 1 {
		t.Fatalf("rejection reached mutation: calls=%d commits=%d rollbacks=%d", len(transaction.calls), transaction.commits, transaction.rollbacks)
	}
}

func TestPostgresRegistrationFailsClosedAndRedactsBackendErrors(t *testing.T) {
	attempt := repositoryAttempt(t)
	transaction := &fakeRegistrationTransaction{
		credential:        &fakeRegistrationRow{values: []any{attempt.CredentialDigest[:]}},
		execErrorContains: "INSERT INTO independent_candidate_identity.registration_receipts",
	}
	repository, _ := newPostgresRegistrationRepository(&fakeRegistrationDatabase{transaction: transaction})
	_, err := repository.Register(context.Background(), attempt)
	if err != registration.ErrUnavailable || strings.Contains(err.Error(), "postgres") || strings.Contains(err.Error(), "secret") {
		t.Fatalf("error = %v", err)
	}
	if transaction.commits != 0 || transaction.rollbacks != 1 {
		t.Fatalf("failed transaction committed: commits=%d rollbacks=%d", transaction.commits, transaction.rollbacks)
	}
}

func TestPostgresRegistrationRejectsInvalidAttemptBeforeOpeningTransaction(t *testing.T) {
	database := &fakeRegistrationDatabase{transaction: &fakeRegistrationTransaction{}}
	repository, _ := newPostgresRegistrationRepository(database)
	if _, err := repository.Register(context.Background(), registration.Attempt{}); err != registration.ErrInvalid {
		t.Fatalf("error = %v", err)
	}
	if database.begins != 0 {
		t.Fatal("invalid attempt opened a transaction")
	}
}

func TestNewPostgresRegistrationRepositoryRejectsNilDependencies(t *testing.T) {
	if _, err := NewPostgresRegistrationRepository(nil); err != registration.ErrInvalid {
		t.Fatalf("public constructor error = %v", err)
	}
	if _, err := newPostgresRegistrationRepository(nil); err != registration.ErrInvalid {
		t.Fatalf("internal constructor error = %v", err)
	}
}

func assertRegistrationSQLBoundary(t *testing.T, call registrationCall) {
	t.Helper()
	lower := strings.ToLower(call.query)
	for _, forbidden := range []string{" public.", " auth.", " wheelrouter.", " sub2api."} {
		if strings.Contains(lower, forbidden) {
			t.Fatalf("registration SQL crossed boundary with %q: %s", forbidden, call.query)
		}
	}
	for _, argument := range call.args {
		value := reflect.ValueOf(argument)
		if value.IsValid() && value.Kind() == reflect.String {
			text := value.String()
			if strings.Contains(text, "one-time-credential") || strings.Contains(text, "idempotency-key") {
				t.Fatalf("registration SQL received plaintext authority: %#v", call.args)
			}
		}
	}
}

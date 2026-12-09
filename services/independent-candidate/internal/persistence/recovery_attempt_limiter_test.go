package persistence

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/recoveryhttp"
)

type recoveryAttemptTransactionStub struct {
	exists      bool
	partitions  int64
	attempts    int64
	expiresAt   time.Time
	queryIndex  int
	queries     []string
	execQueries []string
	execErrAt   int
	queryErrAt  int
	commitErr   error
	committed   bool
	rolledBack  bool
}

func (transaction *recoveryAttemptTransactionStub) ExecContext(_ context.Context, query string, _ ...any) (sql.Result, error) {
	transaction.execQueries = append(transaction.execQueries, query)
	if transaction.execErrAt == len(transaction.execQueries) {
		return nil, errors.New("postgres://private:password@host/db")
	}
	return resultStub{rows: 1}, nil
}

func (transaction *recoveryAttemptTransactionStub) QueryRowContext(_ context.Context, query string, _ ...any) rowScanner {
	transaction.queryIndex++
	transaction.queries = append(transaction.queries, query)
	if transaction.queryErrAt == transaction.queryIndex {
		return recoveryAttemptRowStub{err: errors.New("postgres://private:password@host/db")}
	}
	if transaction.queryIndex == 1 {
		return recoveryAttemptRowStub{values: []any{transaction.exists, transaction.partitions}}
	}
	return recoveryAttemptRowStub{values: []any{transaction.attempts, transaction.expiresAt}}
}

func (transaction *recoveryAttemptTransactionStub) Commit() error {
	transaction.committed = transaction.commitErr == nil
	return transaction.commitErr
}

func (transaction *recoveryAttemptTransactionStub) Rollback() error {
	transaction.rolledBack = true
	return nil
}

type recoveryAttemptRowStub struct {
	values []any
	err    error
}

func (row recoveryAttemptRowStub) Scan(destinations ...any) error {
	if row.err != nil {
		return row.err
	}
	if len(destinations) != len(row.values) {
		return errors.New("unexpected scan arity")
	}
	for index, destination := range destinations {
		switch typed := destination.(type) {
		case *bool:
			*typed = row.values[index].(bool)
		case *int64:
			*typed = row.values[index].(int64)
		case *time.Time:
			*typed = row.values[index].(time.Time)
		default:
			return errors.New("unsupported scan destination")
		}
	}
	return nil
}

func newRecoveryAttemptLimiterForTest(t *testing.T, transaction *recoveryAttemptTransactionStub, limit, maxPartitions int, window time.Duration) *PostgresRecoveryAttemptLimiter {
	t.Helper()
	limiter, err := newPostgresRecoveryAttemptLimiter(&sql.DB{}, func(context.Context) (sessionCreationTransaction, error) {
		return transaction, nil
	}, limit, window, maxPartitions)
	if err != nil {
		t.Fatal(err)
	}
	return limiter
}

func TestPostgresRecoveryAttemptLimiterSerializesCleanupCapacityAndIncrement(t *testing.T) {
	now := time.Date(2026, 9, 22, 16, 0, 0, 0, time.UTC)
	transaction := &recoveryAttemptTransactionStub{
		exists: true, partitions: 100, attempts: 2, expiresAt: now.Add(time.Minute),
	}
	limiter := newRecoveryAttemptLimiterForTest(t, transaction, 3, 100, time.Minute)
	partition := sha256.Sum256([]byte("trusted-partition"))
	decision, err := limiter.AllowRecoveryAttempt(context.Background(), partition, now)
	if err != nil || !decision.Allowed || decision.RetryAfter != 0 {
		t.Fatalf("decision=%#v error=%v", decision, err)
	}
	if !transaction.committed || !transaction.rolledBack || len(transaction.execQueries) != 2 || len(transaction.queries) != 2 {
		t.Fatalf("transaction lifecycle: committed=%v rolled=%v exec=%d query=%d", transaction.committed, transaction.rolledBack, len(transaction.execQueries), len(transaction.queries))
	}
	for _, required := range []struct {
		query string
		part  string
	}{
		{transaction.execQueries[0], "pg_advisory_xact_lock"},
		{transaction.execQueries[1], "window_expires_at <= $1"},
		{transaction.queries[0], "SELECT count(*)"},
		{transaction.queries[1], "ON CONFLICT (partition_digest) DO UPDATE"},
		{transaction.queries[1], "LEAST("},
		{transaction.queries[1], "attempt_window.attempts + 1"},
	} {
		if !strings.Contains(required.query, required.part) {
			t.Fatalf("query missing %q: %s", required.part, required.query)
		}
	}
}

func TestPostgresRecoveryAttemptLimiterDeniesWithBoundedCounter(t *testing.T) {
	now := time.Date(2026, 9, 22, 16, 0, 0, 0, time.UTC)
	transaction := &recoveryAttemptTransactionStub{exists: true, partitions: 1, attempts: 4, expiresAt: now.Add(45 * time.Second)}
	limiter := newRecoveryAttemptLimiterForTest(t, transaction, 3, 100, time.Minute)
	decision, err := limiter.AllowRecoveryAttempt(context.Background(), sha256.Sum256([]byte("partition")), now)
	if err != nil || decision.Allowed || decision.RetryAfter != 45*time.Second || !transaction.committed {
		t.Fatalf("decision=%#v error=%v committed=%v", decision, err, transaction.committed)
	}
}

func TestPostgresRecoveryAttemptLimiterCapacityFailsBeforeUpsert(t *testing.T) {
	transaction := &recoveryAttemptTransactionStub{exists: false, partitions: 2}
	limiter := newRecoveryAttemptLimiterForTest(t, transaction, 3, 2, time.Minute)
	_, err := limiter.AllowRecoveryAttempt(context.Background(), sha256.Sum256([]byte("new-partition")), time.Now().UTC())
	if !errors.Is(err, recoveryhttp.ErrLimiterCapacity) || transaction.committed || len(transaction.queries) != 1 {
		t.Fatalf("error=%v committed=%v queries=%d", err, transaction.committed, len(transaction.queries))
	}
}

func TestPostgresRecoveryAttemptLimiterFailsClosedWithoutLeakingDatabaseErrors(t *testing.T) {
	now := time.Date(2026, 9, 22, 16, 0, 0, 0, time.UTC)
	tests := []*recoveryAttemptTransactionStub{
		{execErrAt: 1},
		{execErrAt: 2},
		{queryErrAt: 1},
		{exists: true, partitions: 1, queryErrAt: 2},
		{exists: true, partitions: 1, attempts: 1, expiresAt: now.Add(time.Minute), commitErr: errors.New("private commit error")},
		{exists: true, partitions: 1, attempts: 0, expiresAt: now.Add(time.Minute)},
	}
	for index, transaction := range tests {
		limiter := newRecoveryAttemptLimiterForTest(t, transaction, 3, 100, time.Minute)
		_, err := limiter.AllowRecoveryAttempt(context.Background(), sha256.Sum256([]byte("partition")), now)
		if !errors.Is(err, ErrRecoveryAttemptLimiterUnavailable) || strings.Contains(err.Error(), "private") || !transaction.rolledBack {
			t.Fatalf("case %d error=%v rolled=%v", index, err, transaction.rolledBack)
		}
	}

	limiter := newRecoveryAttemptLimiterForTest(t, &recoveryAttemptTransactionStub{}, 3, 100, time.Minute)
	cancelled, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := limiter.AllowRecoveryAttempt(cancelled, sha256.Sum256([]byte("partition")), now); !errors.Is(err, ErrRecoveryAttemptLimiterUnavailable) {
		t.Fatalf("cancelled error=%v", err)
	}
}

func TestPostgresRecoveryAttemptLimiterRejectsInvalidConfiguration(t *testing.T) {
	for _, construct := range []func() error{
		func() error { _, err := NewPostgresRecoveryAttemptLimiter(nil, 1, time.Minute, 1); return err },
		func() error {
			_, err := newPostgresRecoveryAttemptLimiter(&sql.DB{}, nil, 1, time.Minute, 1)
			return err
		},
		func() error {
			_, err := newPostgresRecoveryAttemptLimiter(&sql.DB{}, func(context.Context) (sessionCreationTransaction, error) { return nil, nil }, 0, time.Minute, 1)
			return err
		},
	} {
		if err := construct(); !errors.Is(err, recoveryhttp.ErrInvalidConfiguration) {
			t.Fatalf("constructor error=%v", err)
		}
	}
}

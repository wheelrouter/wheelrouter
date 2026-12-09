package persistence

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"errors"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/recoveryhttp"
)

const recoveryAttemptAdvisoryLock int64 = 0x5245434C494D4954 // "RECLIMIT"

var ErrRecoveryAttemptLimiterUnavailable = errors.New("recovery attempt limiter unavailable")

const lockRecoveryAttemptCapacitySQL = `SELECT pg_advisory_xact_lock($1)`

const deleteExpiredRecoveryAttemptWindowsSQL = `
DELETE FROM independent_candidate_identity.recovery_attempt_windows
WHERE window_expires_at <= $1`

const inspectRecoveryAttemptCapacitySQL = `
SELECT
    EXISTS (
        SELECT 1
        FROM independent_candidate_identity.recovery_attempt_windows
        WHERE partition_digest = $1
    ),
    (SELECT count(*) FROM independent_candidate_identity.recovery_attempt_windows)`

const upsertRecoveryAttemptWindowSQL = `
INSERT INTO independent_candidate_identity.recovery_attempt_windows AS attempt_window
    (partition_digest, window_started_at, window_expires_at, attempts, updated_at)
VALUES ($1, $2, $3, 1, $2)
ON CONFLICT (partition_digest) DO UPDATE
SET attempts = LEAST(
        attempt_window.attempts + 1,
        $4
    ),
    updated_at = $2
RETURNING attempts, window_expires_at`

type PostgresRecoveryAttemptLimiter struct {
	db               *sql.DB
	beginTransaction sessionTransactionFactory
	limit            int64
	window           time.Duration
	maxPartitions    int64
}

var _ recoveryhttp.AttemptLimiter = (*PostgresRecoveryAttemptLimiter)(nil)

func NewPostgresRecoveryAttemptLimiter(db *sql.DB, limit int, window time.Duration, maxPartitions int) (*PostgresRecoveryAttemptLimiter, error) {
	if db == nil {
		return nil, recoveryhttp.ErrInvalidConfiguration
	}
	return newPostgresRecoveryAttemptLimiter(db, func(ctx context.Context) (sessionCreationTransaction, error) {
		transaction, err := db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
		if err != nil {
			return nil, err
		}
		return sqlSessionCreationTransaction{transaction: transaction}, nil
	}, limit, window, maxPartitions)
}

func newPostgresRecoveryAttemptLimiter(db *sql.DB, begin sessionTransactionFactory, limit int, window time.Duration, maxPartitions int) (*PostgresRecoveryAttemptLimiter, error) {
	if db == nil || begin == nil || limit < 1 || window < time.Second || window > 24*time.Hour || maxPartitions < 1 {
		return nil, recoveryhttp.ErrInvalidConfiguration
	}
	return &PostgresRecoveryAttemptLimiter{
		db: db, beginTransaction: begin, limit: int64(limit), window: window, maxPartitions: int64(maxPartitions),
	}, nil
}

func (limiter *PostgresRecoveryAttemptLimiter) AllowRecoveryAttempt(ctx context.Context, partition [sha256.Size]byte, now time.Time) (recoveryhttp.LimitDecision, error) {
	if limiter == nil || ctx == nil || ctx.Err() != nil || partition == ([sha256.Size]byte{}) || now.IsZero() {
		return recoveryhttp.LimitDecision{}, ErrRecoveryAttemptLimiterUnavailable
	}
	now = now.UTC().Truncate(time.Microsecond)
	transaction, err := limiter.beginTransaction(ctx)
	if err != nil {
		return recoveryhttp.LimitDecision{}, ErrRecoveryAttemptLimiterUnavailable
	}
	defer func() { _ = transaction.Rollback() }()

	if _, err := transaction.ExecContext(ctx, lockRecoveryAttemptCapacitySQL, recoveryAttemptAdvisoryLock); err != nil {
		return recoveryhttp.LimitDecision{}, ErrRecoveryAttemptLimiterUnavailable
	}
	if _, err := transaction.ExecContext(ctx, deleteExpiredRecoveryAttemptWindowsSQL, now); err != nil {
		return recoveryhttp.LimitDecision{}, ErrRecoveryAttemptLimiterUnavailable
	}
	var exists bool
	var partitions int64
	if err := transaction.QueryRowContext(ctx, inspectRecoveryAttemptCapacitySQL, partition[:]).Scan(&exists, &partitions); err != nil || partitions < 0 {
		return recoveryhttp.LimitDecision{}, ErrRecoveryAttemptLimiterUnavailable
	}
	if !exists && partitions >= limiter.maxPartitions {
		return recoveryhttp.LimitDecision{}, recoveryhttp.ErrLimiterCapacity
	}

	var attempts int64
	var expiresAt time.Time
	if err := transaction.QueryRowContext(ctx, upsertRecoveryAttemptWindowSQL,
		partition[:], now, now.Add(limiter.window), limiter.limit+1,
	).Scan(&attempts, &expiresAt); err != nil {
		return recoveryhttp.LimitDecision{}, ErrRecoveryAttemptLimiterUnavailable
	}
	expiresAt = expiresAt.UTC()
	if attempts < 1 || attempts > limiter.limit+1 || !expiresAt.After(now) || expiresAt.After(now.Add(limiter.window)) {
		return recoveryhttp.LimitDecision{}, ErrRecoveryAttemptLimiterUnavailable
	}
	if err := transaction.Commit(); err != nil {
		return recoveryhttp.LimitDecision{}, ErrRecoveryAttemptLimiterUnavailable
	}
	if attempts <= limiter.limit {
		return recoveryhttp.LimitDecision{Allowed: true}, nil
	}
	return recoveryhttp.LimitDecision{RetryAfter: expiresAt.Sub(now)}, nil
}

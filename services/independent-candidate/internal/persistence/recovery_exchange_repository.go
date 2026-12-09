package persistence

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"errors"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

const lockRecoveryCredentialForExchangeSQL = `
SELECT recovery.subject_id
FROM independent_candidate_identity.account_recovery_credentials AS recovery
JOIN independent_candidate_identity.subjects AS subject ON subject.id = recovery.subject_id
WHERE recovery.token_digest = $1
  AND recovery.status = 'available' AND recovery.consumed_at IS NULL
  AND recovery.created_at <= $2 AND recovery.expires_at > $2
  AND subject.status = 'active' AND subject.disabled_at IS NULL
FOR UPDATE OF recovery, subject`

const consumeLockedRecoveryCredentialSQL = `
UPDATE independent_candidate_identity.account_recovery_credentials
SET status = 'consumed', consumed_at = $2, version = version + 1
WHERE token_digest = $1 AND status = 'available' AND consumed_at IS NULL`

// PostgresRecoveryExchangeRepository keeps credential consumption, old
// session revocation, and replacement-session insertion in one transaction.
// There is intentionally no compensating action outside that transaction.
type PostgresRecoveryExchangeRepository struct {
	db               *sql.DB
	beginTransaction sessionTransactionFactory
}

var _ identity.RecoveryExchangeRepository = (*PostgresRecoveryExchangeRepository)(nil)

func NewPostgresRecoveryExchangeRepository(db *sql.DB) (*PostgresRecoveryExchangeRepository, error) {
	if db == nil {
		return nil, identity.ErrInvalid
	}
	return newPostgresRecoveryExchangeRepository(db, func(ctx context.Context) (sessionCreationTransaction, error) {
		transaction, err := db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
		if err != nil {
			return nil, err
		}
		return sqlSessionCreationTransaction{transaction: transaction}, nil
	})
}

func newPostgresRecoveryExchangeRepository(db *sql.DB, begin sessionTransactionFactory) (*PostgresRecoveryExchangeRepository, error) {
	if db == nil || begin == nil {
		return nil, identity.ErrInvalid
	}
	return &PostgresRecoveryExchangeRepository{db: db, beginTransaction: begin}, nil
}

func (repository *PostgresRecoveryExchangeRepository) ExchangeRecoveryForSession(ctx context.Context, digest [sha256.Size]byte, candidate identity.RecoverySessionCandidate, now time.Time) (identity.Session, error) {
	if digest == ([sha256.Size]byte{}) || now.IsZero() || !validRecoverySessionCandidate(candidate) {
		return identity.Session{}, identity.ErrInvalid
	}
	transaction, err := repository.beginTransaction(ctx)
	if err != nil {
		return identity.Session{}, ErrRepositoryUnavailable
	}
	defer func() { _ = transaction.Rollback() }()

	var rawSubjectID string
	if err := transaction.QueryRowContext(ctx, lockRecoveryCredentialForExchangeSQL, digest[:], now.UTC()).Scan(&rawSubjectID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return identity.Session{}, identity.ErrRepositoryNotFound
		}
		return identity.Session{}, ErrRepositoryUnavailable
	}
	subjectID, err := identity.ParseSubjectID(rawSubjectID)
	if err != nil {
		return identity.Session{}, ErrRepositoryUnavailable
	}

	if err := execExactlyOne(ctx, transaction, consumeLockedRecoveryCredentialSQL, digest[:], now.UTC()); err != nil {
		return identity.Session{}, err
	}
	if _, err := transaction.ExecContext(ctx, revokeAllSessionsBySubjectSQL, rawSubjectID, now.UTC()); err != nil {
		return identity.Session{}, ErrRepositoryUnavailable
	}
	session := candidate.SessionFor(subjectID)
	if err := execExactlyOne(ctx, transaction, insertSessionSQL,
		string(session.ID), rawSubjectID, session.Prefix, session.TokenDigest[:], string(session.Status),
		session.CreatedAt.UTC(), session.ExpiresAt.UTC(), nil,
	); err != nil {
		return identity.Session{}, err
	}
	if err := transaction.Commit(); err != nil {
		return identity.Session{}, ErrRepositoryUnavailable
	}
	return session, nil
}

func execExactlyOne(ctx context.Context, transaction sessionCreationTransaction, query string, arguments ...any) error {
	result, err := transaction.ExecContext(ctx, query, arguments...)
	if err != nil {
		return ErrRepositoryUnavailable
	}
	rows, err := result.RowsAffected()
	if err != nil || rows != 1 {
		return ErrRepositoryUnavailable
	}
	return nil
}

func validRecoverySessionCandidate(candidate identity.RecoverySessionCandidate) bool {
	session := candidate.SessionFor(identity.SubjectID("sub_00000000000000000000000000000000"))
	return validPersistedSession(session) && session.Status == identity.SessionActive && session.RevokedAt == nil
}

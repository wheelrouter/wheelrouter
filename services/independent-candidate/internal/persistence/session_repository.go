package persistence

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"errors"
	"strings"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

const sessionColumns = `id, subject_id, prefix, token_digest, status, created_at, expires_at, revoked_at`
const joinedSessionColumns = `session.id, session.subject_id, session.prefix, session.token_digest, session.status, session.created_at, session.expires_at, session.revoked_at`

const maxActiveSessionsPerSubject = 32

const lockActiveSessionSubjectSQL = `
SELECT id
FROM independent_candidate_identity.subjects
WHERE id = $1 AND status = 'active' AND disabled_at IS NULL
FOR UPDATE`

const countActiveSessionsBySubjectSQL = `
SELECT count(*)
FROM independent_candidate_identity.sessions
WHERE subject_id = $1
  AND status = 'active' AND revoked_at IS NULL
  AND expires_at > CURRENT_TIMESTAMP`

const insertSessionSQL = `
INSERT INTO independent_candidate_identity.sessions
	    (id, subject_id, prefix, token_digest, status, created_at, expires_at, revoked_at, version)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0)`

const findActiveSessionByTokenDigestSQL = `
SELECT ` + joinedSessionColumns + `
FROM independent_candidate_identity.sessions AS session
JOIN independent_candidate_identity.subjects AS subject ON subject.id = session.subject_id
WHERE session.token_digest = $1
  AND session.status = 'active' AND session.revoked_at IS NULL
  AND session.expires_at > $2
  AND subject.status = 'active' AND subject.disabled_at IS NULL`

const revokeSessionBySubjectAndIDSQL = `
UPDATE independent_candidate_identity.sessions
SET status = 'revoked',
    revoked_at = CASE WHEN status = 'active' THEN $3 ELSE revoked_at END,
    version = CASE WHEN status = 'active' THEN version + 1 ELSE version END
WHERE subject_id = $1 AND id = $2
  AND status IN ('active', 'revoked')
  AND $3 >= created_at
RETURNING ` + sessionColumns

// revokeAllSessionsBySubjectSQL is one atomic statement. It changes only
// active rows, so retries and concurrent calls cannot overwrite first revoke
// timestamps fixed by this or single-session revocation.
const revokeAllSessionsBySubjectSQL = `
UPDATE independent_candidate_identity.sessions
SET status = 'revoked',
    revoked_at = $2,
    version = version + 1
WHERE subject_id = $1
  AND status = 'active'
  AND $2 >= created_at`

type sessionCreationTransaction interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
	QueryRowContext(context.Context, string, ...any) rowScanner
	Commit() error
	Rollback() error
}

type sessionTransactionFactory func(context.Context) (sessionCreationTransaction, error)

type sqlSessionCreationTransaction struct{ transaction *sql.Tx }

func (transaction sqlSessionCreationTransaction) ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error) {
	return transaction.transaction.ExecContext(ctx, query, args...)
}

func (transaction sqlSessionCreationTransaction) QueryRowContext(ctx context.Context, query string, args ...any) rowScanner {
	return transaction.transaction.QueryRowContext(ctx, query, args...)
}

func (transaction sqlSessionCreationTransaction) Commit() error {
	return transaction.transaction.Commit()
}

func (transaction sqlSessionCreationTransaction) Rollback() error {
	return transaction.transaction.Rollback()
}

type PostgresSessionRepository struct {
	db               *sql.DB
	beginTransaction sessionTransactionFactory
}

var _ identity.SessionRepository = (*PostgresSessionRepository)(nil)

func NewPostgresSessionRepository(db *sql.DB) (*PostgresSessionRepository, error) {
	if db == nil {
		return nil, identity.ErrInvalid
	}
	return newPostgresSessionRepository(db, func(ctx context.Context) (sessionCreationTransaction, error) {
		transaction, err := db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
		if err != nil {
			return nil, err
		}
		return sqlSessionCreationTransaction{transaction: transaction}, nil
	})

}

func newPostgresSessionRepository(db *sql.DB, begin sessionTransactionFactory) (*PostgresSessionRepository, error) {
	if db == nil || begin == nil {
		return nil, identity.ErrInvalid
	}
	return &PostgresSessionRepository{db: db, beginTransaction: begin}, nil
}

func (repository *PostgresSessionRepository) Create(ctx context.Context, session identity.Session) error {
	if !validPersistedSession(session) {
		return identity.ErrInvalid
	}
	transaction, err := repository.beginTransaction(ctx)
	if err != nil {
		return ErrRepositoryUnavailable
	}
	defer func() { _ = transaction.Rollback() }()

	var lockedSubjectID string
	if err := transaction.QueryRowContext(ctx, lockActiveSessionSubjectSQL, string(session.SubjectID)).Scan(&lockedSubjectID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return identity.ErrRepositoryNotFound
		}
		return ErrRepositoryUnavailable
	}
	if lockedSubjectID != string(session.SubjectID) {
		return ErrRepositoryUnavailable
	}

	var activeCount int
	if err := transaction.QueryRowContext(ctx, countActiveSessionsBySubjectSQL, string(session.SubjectID)).Scan(&activeCount); err != nil || activeCount < 0 {
		return ErrRepositoryUnavailable
	}
	if activeCount >= maxActiveSessionsPerSubject {
		return identity.ErrSessionLimitReached
	}

	result, err := transaction.ExecContext(ctx, insertSessionSQL,
		string(session.ID), string(session.SubjectID), session.Prefix, session.TokenDigest[:],
		string(session.Status), session.CreatedAt.UTC(), session.ExpiresAt.UTC(), utcTimePointer(session.RevokedAt),
	)
	if err != nil {
		return ErrRepositoryUnavailable
	}
	rowsAffected, err := result.RowsAffected()
	if err != nil {
		return ErrRepositoryUnavailable
	}
	if rowsAffected != 1 {
		return ErrRepositoryUnavailable
	}
	if err := transaction.Commit(); err != nil {
		return ErrRepositoryUnavailable
	}
	return nil
}

func (repository *PostgresSessionRepository) FindActiveByTokenDigest(ctx context.Context, digest [sha256.Size]byte, now time.Time) (identity.Session, error) {
	if digest == ([sha256.Size]byte{}) || now.IsZero() {
		return identity.Session{}, identity.ErrRepositoryNotFound
	}
	return scanSession(repository.db.QueryRowContext(ctx, findActiveSessionByTokenDigestSQL, digest[:], now.UTC()))
}

func (repository *PostgresSessionRepository) RevokeBySubjectAndID(ctx context.Context, subjectID identity.SubjectID, sessionID identity.SessionID, now time.Time) (identity.Session, error) {
	if _, err := identity.ParseSubjectID(string(subjectID)); err != nil || now.IsZero() {
		return identity.Session{}, identity.ErrInvalid
	}
	if _, err := identity.ParseSessionID(string(sessionID)); err != nil {
		return identity.Session{}, identity.ErrInvalid
	}
	return scanSession(repository.db.QueryRowContext(ctx, revokeSessionBySubjectAndIDSQL, string(subjectID), string(sessionID), now.UTC()))
}

func (repository *PostgresSessionRepository) RevokeAllBySubject(ctx context.Context, subjectID identity.SubjectID, now time.Time) error {
	if _, err := identity.ParseSubjectID(string(subjectID)); err != nil || now.IsZero() {
		return identity.ErrInvalid
	}
	if _, err := repository.db.ExecContext(ctx, revokeAllSessionsBySubjectSQL, string(subjectID), now.UTC()); err != nil {
		return ErrRepositoryUnavailable
	}
	return nil
}

func scanSession(row rowScanner) (identity.Session, error) {
	var (
		id, subjectID, prefix, status string
		digest                        []byte
		createdAt, expiresAt          time.Time
		revokedAt                     sql.NullTime
	)
	if err := row.Scan(&id, &subjectID, &prefix, &digest, &status, &createdAt, &expiresAt, &revokedAt); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return identity.Session{}, identity.ErrRepositoryNotFound
		}
		return identity.Session{}, ErrRepositoryUnavailable
	}
	parsedID, err := identity.ParseSessionID(id)
	if err != nil {
		return identity.Session{}, ErrRepositoryUnavailable
	}
	parsedSubjectID, err := identity.ParseSubjectID(subjectID)
	if err != nil || len(digest) != sha256.Size {
		return identity.Session{}, ErrRepositoryUnavailable
	}
	session := identity.Session{
		ID: parsedID, SubjectID: parsedSubjectID, Prefix: prefix, Status: identity.SessionStatus(status),
		CreatedAt: createdAt.UTC(), ExpiresAt: expiresAt.UTC(),
	}
	copy(session.TokenDigest[:], digest)
	if revokedAt.Valid {
		value := revokedAt.Time.UTC()
		session.RevokedAt = &value
	}
	if !validPersistedSession(session) {
		return identity.Session{}, ErrRepositoryUnavailable
	}
	return session, nil
}

func validPersistedSession(session identity.Session) bool {
	if _, err := identity.ParseSessionID(string(session.ID)); err != nil {
		return false
	}
	if _, err := identity.ParseSubjectID(string(session.SubjectID)); err != nil {
		return false
	}
	if len(session.Prefix) != 16 || !strings.HasPrefix(session.Prefix, "wrs_ses_") || session.TokenDigest == ([sha256.Size]byte{}) || session.CreatedAt.IsZero() || !session.ExpiresAt.After(session.CreatedAt) {
		return false
	}
	switch session.Status {
	case identity.SessionActive:
		return session.RevokedAt == nil
	case identity.SessionRevoked:
		return session.RevokedAt != nil && !session.RevokedAt.Before(session.CreatedAt)
	default:
		return false
	}
}

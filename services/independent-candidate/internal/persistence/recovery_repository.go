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

const recoveryCredentialColumns = `recovery.subject_id, recovery.prefix, recovery.token_digest, recovery.status, recovery.created_at, recovery.expires_at, recovery.consumed_at`

const insertRecoveryCredentialSQL = `
INSERT INTO independent_candidate_identity.account_recovery_credentials
    (subject_id, prefix, token_digest, status, created_at, expires_at, consumed_at, version)
SELECT id, $2, $3, $4, $5, $6, NULL, 0
FROM independent_candidate_identity.subjects
WHERE id = $1 AND status = 'active' AND disabled_at IS NULL`

// One UPDATE owns credential eligibility, active-subject validation, and the
// available-to-consumed transition. Concurrent replays cannot both return a
// row because the row lock serializes re-evaluation of status='available'.
const consumeRecoveryCredentialSQL = `
UPDATE independent_candidate_identity.account_recovery_credentials AS recovery
SET status = 'consumed', consumed_at = $2, version = recovery.version + 1
FROM independent_candidate_identity.subjects AS subject
WHERE recovery.token_digest = $1
  AND recovery.status = 'available' AND recovery.consumed_at IS NULL
  AND recovery.created_at <= $2 AND recovery.expires_at > $2
  AND subject.id = recovery.subject_id
  AND subject.status = 'active' AND subject.disabled_at IS NULL
RETURNING ` + recoveryCredentialColumns

type recoveryCredentialDatabase interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
	QueryRowContext(context.Context, string, ...any) rowScanner
}

type sqlRecoveryCredentialDatabase struct{ db *sql.DB }

func (database sqlRecoveryCredentialDatabase) ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error) {
	return database.db.ExecContext(ctx, query, args...)
}

func (database sqlRecoveryCredentialDatabase) QueryRowContext(ctx context.Context, query string, args ...any) rowScanner {
	return database.db.QueryRowContext(ctx, query, args...)
}

type PostgresRecoveryCredentialRepository struct {
	database recoveryCredentialDatabase
}

var _ identity.RecoveryCredentialRepository = (*PostgresRecoveryCredentialRepository)(nil)

func NewPostgresRecoveryCredentialRepository(db *sql.DB) (*PostgresRecoveryCredentialRepository, error) {
	if db == nil {
		return nil, identity.ErrInvalid
	}
	return newPostgresRecoveryCredentialRepository(sqlRecoveryCredentialDatabase{db: db})
}

func newPostgresRecoveryCredentialRepository(database recoveryCredentialDatabase) (*PostgresRecoveryCredentialRepository, error) {
	if database == nil {
		return nil, identity.ErrInvalid
	}
	return &PostgresRecoveryCredentialRepository{database: database}, nil
}

func (repository *PostgresRecoveryCredentialRepository) CreateRecoveryCredential(ctx context.Context, credential identity.RecoveryCredential) error {
	if !validPersistedRecoveryCredential(credential) || credential.Status != identity.RecoveryCredentialAvailable {
		return identity.ErrInvalid
	}
	result, err := repository.database.ExecContext(ctx, insertRecoveryCredentialSQL,
		string(credential.SubjectID), credential.Prefix, credential.TokenDigest[:], string(credential.Status),
		credential.CreatedAt.UTC(), credential.ExpiresAt.UTC(),
	)
	if err != nil {
		return ErrRepositoryUnavailable
	}
	rows, err := result.RowsAffected()
	if err != nil {
		return ErrRepositoryUnavailable
	}
	if rows != 1 {
		return identity.ErrRepositoryNotFound
	}
	return nil
}

func (repository *PostgresRecoveryCredentialRepository) ConsumeRecoveryCredential(ctx context.Context, digest [sha256.Size]byte, now time.Time) (identity.RecoveryCredential, error) {
	if digest == ([sha256.Size]byte{}) || now.IsZero() {
		return identity.RecoveryCredential{}, identity.ErrRepositoryNotFound
	}
	return scanRecoveryCredential(repository.database.QueryRowContext(ctx, consumeRecoveryCredentialSQL, digest[:], now.UTC()))
}

func scanRecoveryCredential(row rowScanner) (identity.RecoveryCredential, error) {
	var (
		subjectID, prefix, status string
		digest                    []byte
		createdAt, expiresAt      time.Time
		consumedAt                sql.NullTime
	)
	if err := row.Scan(&subjectID, &prefix, &digest, &status, &createdAt, &expiresAt, &consumedAt); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return identity.RecoveryCredential{}, identity.ErrRepositoryNotFound
		}
		return identity.RecoveryCredential{}, ErrRepositoryUnavailable
	}
	parsedSubjectID, err := identity.ParseSubjectID(subjectID)
	if err != nil || len(digest) != sha256.Size {
		return identity.RecoveryCredential{}, ErrRepositoryUnavailable
	}
	credential := identity.RecoveryCredential{
		SubjectID: parsedSubjectID, Prefix: prefix, Status: identity.RecoveryCredentialStatus(status),
		CreatedAt: createdAt.UTC(), ExpiresAt: expiresAt.UTC(),
	}
	copy(credential.TokenDigest[:], digest)
	if consumedAt.Valid {
		value := consumedAt.Time.UTC()
		credential.ConsumedAt = &value
	}
	if !validPersistedRecoveryCredential(credential) {
		return identity.RecoveryCredential{}, ErrRepositoryUnavailable
	}
	return credential, nil
}

func validPersistedRecoveryCredential(credential identity.RecoveryCredential) bool {
	if _, err := identity.ParseSubjectID(string(credential.SubjectID)); err != nil {
		return false
	}
	if len(credential.Prefix) != 16 || !strings.HasPrefix(credential.Prefix, "wrr_rec_") || credential.TokenDigest == ([sha256.Size]byte{}) || credential.CreatedAt.IsZero() || !credential.ExpiresAt.After(credential.CreatedAt) {
		return false
	}
	switch credential.Status {
	case identity.RecoveryCredentialAvailable:
		return credential.ConsumedAt == nil
	case identity.RecoveryCredentialConsumed:
		return credential.ConsumedAt != nil && !credential.ConsumedAt.Before(credential.CreatedAt) && credential.ConsumedAt.Before(credential.ExpiresAt)
	default:
		return false
	}
}

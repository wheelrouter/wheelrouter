package persistence

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/binary"
	"errors"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/registration"
)

const lockRegistrationSQL = `SELECT pg_advisory_xact_lock($1)`

const findRegistrationReceiptSQL = `
SELECT receipt.request_digest, receipt.subject_id, receipt.created_at
FROM independent_candidate_identity.registration_receipts AS receipt
WHERE receipt.idempotency_digest = $1`

const lockAvailableRegistrationCredentialSQL = `
SELECT credential_digest
FROM independent_candidate_identity.registration_credentials
WHERE credential_digest = $1
  AND status = 'available'
  AND consumed_at IS NULL
  AND subject_id IS NULL
  AND expires_at > $2
FOR UPDATE`

const consumeRegistrationCredentialSQL = `
UPDATE independent_candidate_identity.registration_credentials
SET status = 'consumed', consumed_at = $2, subject_id = $3, version = version + 1
WHERE credential_digest = $1
  AND status = 'available'
  AND consumed_at IS NULL
  AND subject_id IS NULL
  AND expires_at > $2`

const insertRegistrationReceiptSQL = `
INSERT INTO independent_candidate_identity.registration_receipts
    (idempotency_digest, request_digest, subject_id, created_at)
VALUES ($1, $2, $3, $4)`

type registrationTransaction interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
	QueryRowContext(context.Context, string, ...any) rowScanner
	Commit() error
	Rollback() error
}

type registrationDatabase interface {
	BeginRegistration(context.Context) (registrationTransaction, error)
}

type sqlRegistrationDatabase struct{ db *sql.DB }

func (database sqlRegistrationDatabase) BeginRegistration(ctx context.Context) (registrationTransaction, error) {
	transaction, err := database.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return nil, err
	}
	return sqlRegistrationTransaction{transaction: transaction}, nil
}

type sqlRegistrationTransaction struct{ transaction *sql.Tx }

func (transaction sqlRegistrationTransaction) ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error) {
	return transaction.transaction.ExecContext(ctx, query, args...)
}

func (transaction sqlRegistrationTransaction) QueryRowContext(ctx context.Context, query string, args ...any) rowScanner {
	return transaction.transaction.QueryRowContext(ctx, query, args...)
}

func (transaction sqlRegistrationTransaction) Commit() error { return transaction.transaction.Commit() }
func (transaction sqlRegistrationTransaction) Rollback() error {
	return transaction.transaction.Rollback()
}

type PostgresRegistrationRepository struct {
	database registrationDatabase
}

var _ registration.Repository = (*PostgresRegistrationRepository)(nil)

func NewPostgresRegistrationRepository(db *sql.DB) (*PostgresRegistrationRepository, error) {
	if db == nil {
		return nil, registration.ErrInvalid
	}
	return newPostgresRegistrationRepository(sqlRegistrationDatabase{db: db})
}

func newPostgresRegistrationRepository(database registrationDatabase) (*PostgresRegistrationRepository, error) {
	if database == nil {
		return nil, registration.ErrInvalid
	}
	return &PostgresRegistrationRepository{database: database}, nil
}

func (repository *PostgresRegistrationRepository) FindReceipt(ctx context.Context, key registration.RequestKey) (identity.SubjectSummary, bool, error) {
	if key.IdempotencyDigest == ([sha256.Size]byte{}) || key.RequestDigest == ([sha256.Size]byte{}) {
		return identity.SubjectSummary{}, false, registration.ErrInvalid
	}
	transaction, err := repository.database.BeginRegistration(ctx)
	if err != nil {
		return identity.SubjectSummary{}, false, registration.ErrUnavailable
	}
	defer func() { _ = transaction.Rollback() }()
	if err := lockRegistration(ctx, transaction, key.IdempotencyDigest); err != nil {
		return identity.SubjectSummary{}, false, registration.ErrUnavailable
	}
	summary, found, err := findRegistrationReceipt(ctx, transaction, key)
	if err != nil {
		if errors.Is(err, registration.ErrConflict) {
			return identity.SubjectSummary{}, false, registration.ErrConflict
		}
		return identity.SubjectSummary{}, false, registration.ErrUnavailable
	}
	if err := transaction.Commit(); err != nil {
		return identity.SubjectSummary{}, false, registration.ErrUnavailable
	}
	return summary, found, nil
}

func (repository *PostgresRegistrationRepository) Register(ctx context.Context, attempt registration.Attempt) (identity.SubjectSummary, error) {
	if !validRegistrationAttempt(attempt) {
		return identity.SubjectSummary{}, registration.ErrInvalid
	}
	transaction, err := repository.database.BeginRegistration(ctx)
	if err != nil {
		return identity.SubjectSummary{}, registration.ErrUnavailable
	}
	defer func() { _ = transaction.Rollback() }()

	if err := lockRegistration(ctx, transaction, attempt.IdempotencyDigest); err != nil {
		return identity.SubjectSummary{}, registration.ErrUnavailable
	}

	replayed, found, err := findRegistrationReceipt(ctx, transaction, registration.RequestKey{
		IdempotencyDigest: attempt.IdempotencyDigest, RequestDigest: attempt.RequestDigest,
	})
	if err != nil {
		if errors.Is(err, registration.ErrConflict) {
			return identity.SubjectSummary{}, registration.ErrConflict
		}
		return identity.SubjectSummary{}, registration.ErrUnavailable
	}
	if found {
		if err := transaction.Commit(); err != nil {
			return identity.SubjectSummary{}, registration.ErrUnavailable
		}
		return replayed, nil
	}

	var storedCredentialDigest []byte
	err = transaction.QueryRowContext(ctx, lockAvailableRegistrationCredentialSQL, attempt.CredentialDigest[:], attempt.RegisteredAt).Scan(&storedCredentialDigest)
	if errors.Is(err, sql.ErrNoRows) {
		return identity.SubjectSummary{}, registration.ErrRejected
	}
	if err != nil || len(storedCredentialDigest) != sha256.Size || subtle.ConstantTimeCompare(storedCredentialDigest, attempt.CredentialDigest[:]) != 1 {
		return identity.SubjectSummary{}, registration.ErrUnavailable
	}

	if _, err := transaction.ExecContext(ctx, insertSubjectSQL,
		string(attempt.Subject.ID), string(attempt.Subject.Status), attempt.Subject.CreatedAt.UTC(), nil,
	); err != nil {
		return identity.SubjectSummary{}, registration.ErrUnavailable
	}
	result, err := transaction.ExecContext(ctx, consumeRegistrationCredentialSQL,
		attempt.CredentialDigest[:], attempt.RegisteredAt, string(attempt.Subject.ID),
	)
	if err != nil {
		return identity.SubjectSummary{}, registration.ErrUnavailable
	}
	rows, err := result.RowsAffected()
	if err != nil || rows != 1 {
		return identity.SubjectSummary{}, registration.ErrUnavailable
	}
	if _, err := transaction.ExecContext(ctx, insertRegistrationReceiptSQL,
		attempt.IdempotencyDigest[:], attempt.RequestDigest[:], string(attempt.Subject.ID), attempt.RegisteredAt,
	); err != nil {
		return identity.SubjectSummary{}, registration.ErrUnavailable
	}
	if err := transaction.Commit(); err != nil {
		return identity.SubjectSummary{}, registration.ErrUnavailable
	}
	return identity.SubjectSummary{
		ID: attempt.Subject.ID, Status: attempt.Subject.Status, CreatedAt: attempt.Subject.CreatedAt.UTC(),
	}, nil
}

func lockRegistration(ctx context.Context, transaction registrationTransaction, digest [sha256.Size]byte) error {
	lockKey := int64(binary.BigEndian.Uint64(digest[:8]))
	_, err := transaction.ExecContext(ctx, lockRegistrationSQL, lockKey)
	return err
}

func findRegistrationReceipt(ctx context.Context, transaction registrationTransaction, key registration.RequestKey) (identity.SubjectSummary, bool, error) {
	var (
		requestDigest []byte
		id            string
		createdAt     time.Time
	)
	err := transaction.QueryRowContext(ctx, findRegistrationReceiptSQL, key.IdempotencyDigest[:]).Scan(
		&requestDigest, &id, &createdAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return identity.SubjectSummary{}, false, nil
	}
	if err != nil {
		return identity.SubjectSummary{}, false, err
	}
	if len(requestDigest) != sha256.Size {
		return identity.SubjectSummary{}, false, registration.ErrUnavailable
	}
	if subtle.ConstantTimeCompare(requestDigest, key.RequestDigest[:]) != 1 {
		return identity.SubjectSummary{}, false, registration.ErrConflict
	}
	parsedID, err := identity.ParseSubjectID(id)
	if err != nil || createdAt.IsZero() {
		return identity.SubjectSummary{}, false, registration.ErrUnavailable
	}
	return identity.SubjectSummary{ID: parsedID, Status: identity.SubjectActive, CreatedAt: createdAt.UTC()}, true, nil
}

func validRegistrationAttempt(attempt registration.Attempt) bool {
	if attempt.CredentialDigest == ([sha256.Size]byte{}) || attempt.IdempotencyDigest == ([sha256.Size]byte{}) || attempt.RequestDigest == ([sha256.Size]byte{}) || attempt.RegisteredAt.IsZero() {
		return false
	}
	if _, err := identity.ParseSubjectID(string(attempt.Subject.ID)); err != nil {
		return false
	}
	return attempt.Subject.Status == identity.SubjectActive && attempt.Subject.DisabledAt == nil &&
		!attempt.Subject.CreatedAt.IsZero() && attempt.Subject.CreatedAt.Equal(attempt.RegisteredAt)
}

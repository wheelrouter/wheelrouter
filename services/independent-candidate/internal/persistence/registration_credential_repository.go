package persistence

import (
	"context"
	"crypto/sha256"
	"database/sql"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/registration"
)

const insertRegistrationCredentialSQL = `
INSERT INTO independent_candidate_identity.registration_credentials
    (credential_digest, status, created_at, expires_at, consumed_at, subject_id, version)
VALUES ($1, 'available', $2, $3, NULL, NULL, 0)`

type registrationCredentialDatabase interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
}

type PostgresRegistrationCredentialRepository struct {
	database registrationCredentialDatabase
}

var _ registration.CredentialProvisioningRepository = (*PostgresRegistrationCredentialRepository)(nil)

func NewPostgresRegistrationCredentialRepository(db *sql.DB) (*PostgresRegistrationCredentialRepository, error) {
	if db == nil {
		return nil, registration.ErrInvalid
	}
	return newPostgresRegistrationCredentialRepository(db)
}

func newPostgresRegistrationCredentialRepository(database registrationCredentialDatabase) (*PostgresRegistrationCredentialRepository, error) {
	if database == nil {
		return nil, registration.ErrInvalid
	}
	return &PostgresRegistrationCredentialRepository{database: database}, nil
}

func (repository *PostgresRegistrationCredentialRepository) CreateCredential(ctx context.Context, record registration.CredentialRecord) error {
	if record.Digest == ([sha256.Size]byte{}) || record.CreatedAt.IsZero() || record.ExpiresAt.IsZero() || !record.ExpiresAt.After(record.CreatedAt) {
		return registration.ErrInvalid
	}
	result, err := repository.database.ExecContext(ctx, insertRegistrationCredentialSQL, record.Digest[:], record.CreatedAt.UTC(), record.ExpiresAt.UTC())
	if err != nil {
		return registration.ErrUnavailable
	}
	rows, err := result.RowsAffected()
	if err != nil || rows != 1 {
		return registration.ErrUnavailable
	}
	return nil
}

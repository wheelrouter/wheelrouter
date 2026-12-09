package persistence

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

const subjectColumns = `id, status, created_at, disabled_at`

const insertSubjectSQL = `
INSERT INTO independent_candidate_identity.subjects
    (id, status, created_at, disabled_at, version)
VALUES ($1, $2, $3, $4, 0)`

const findSubjectByIDSQL = `
SELECT ` + subjectColumns + `
FROM independent_candidate_identity.subjects
WHERE id = $1`

// disableSubjectByIDSQL is one atomic PostgreSQL statement. Row locking
// serializes competing updates; only the first active transition records its
// timestamp and increments version, while retries return the stored values.
const disableSubjectByIDSQL = `
UPDATE independent_candidate_identity.subjects
SET status = 'disabled',
    disabled_at = CASE WHEN status = 'active' THEN $2 ELSE disabled_at END,
    version = CASE WHEN status = 'active' THEN version + 1 ELSE version END
WHERE id = $1
  AND status IN ('active', 'disabled')
  AND $2 >= created_at
RETURNING ` + subjectColumns

// PostgresSubjectRepository owns only subject lifecycle persistence in the
// independent candidate schema. It does not open connections or run migrations.
type PostgresSubjectRepository struct {
	db *sql.DB
}

var _ identity.SubjectRepository = (*PostgresSubjectRepository)(nil)

func NewPostgresSubjectRepository(db *sql.DB) (*PostgresSubjectRepository, error) {
	if db == nil {
		return nil, identity.ErrInvalid
	}
	return &PostgresSubjectRepository{db: db}, nil
}

func (repository *PostgresSubjectRepository) CreateSubject(ctx context.Context, subject identity.Subject) error {
	if !validPersistedSubject(subject) {
		return identity.ErrInvalid
	}
	_, err := repository.db.ExecContext(
		ctx,
		insertSubjectSQL,
		string(subject.ID),
		string(subject.Status),
		subject.CreatedAt.UTC(),
		utcTimePointer(subject.DisabledAt),
	)
	if err != nil {
		return ErrRepositoryUnavailable
	}
	return nil
}

func (repository *PostgresSubjectRepository) FindSubjectByID(ctx context.Context, subjectID identity.SubjectID) (identity.Subject, error) {
	if _, err := identity.ParseSubjectID(string(subjectID)); err != nil {
		return identity.Subject{}, identity.ErrRepositoryNotFound
	}
	return scanSubject(repository.db.QueryRowContext(ctx, findSubjectByIDSQL, string(subjectID)))
}

func (repository *PostgresSubjectRepository) DisableSubjectByID(ctx context.Context, subjectID identity.SubjectID, now time.Time) (identity.Subject, error) {
	if _, err := identity.ParseSubjectID(string(subjectID)); err != nil || now.IsZero() {
		return identity.Subject{}, identity.ErrInvalid
	}
	return scanSubject(repository.db.QueryRowContext(
		ctx,
		disableSubjectByIDSQL,
		string(subjectID),
		now.UTC(),
	))
}

func scanSubject(row rowScanner) (identity.Subject, error) {
	var (
		id, status string
		createdAt  time.Time
		disabledAt sql.NullTime
	)
	if err := row.Scan(&id, &status, &createdAt, &disabledAt); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return identity.Subject{}, identity.ErrRepositoryNotFound
		}
		return identity.Subject{}, ErrRepositoryUnavailable
	}
	parsedID, err := identity.ParseSubjectID(id)
	if err != nil {
		return identity.Subject{}, ErrRepositoryUnavailable
	}
	subject := identity.Subject{
		ID: parsedID, Status: identity.SubjectStatus(status), CreatedAt: createdAt.UTC(),
	}
	if disabledAt.Valid {
		value := disabledAt.Time.UTC()
		subject.DisabledAt = &value
	}
	if !validPersistedSubject(subject) {
		return identity.Subject{}, ErrRepositoryUnavailable
	}
	return subject, nil
}

func validPersistedSubject(subject identity.Subject) bool {
	if _, err := identity.ParseSubjectID(string(subject.ID)); err != nil || subject.CreatedAt.IsZero() {
		return false
	}
	switch subject.Status {
	case identity.SubjectActive:
		return subject.DisabledAt == nil
	case identity.SubjectDisabled:
		return subject.DisabledAt != nil && !subject.DisabledAt.Before(subject.CreatedAt)
	default:
		return false
	}
}

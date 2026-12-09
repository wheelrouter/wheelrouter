package persistence

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

type recoveryDatabaseStub struct {
	execQuery  string
	execArgs   []any
	execResult sql.Result
	execErr    error
	rowQuery   string
	rowArgs    []any
	row        rowScanner
}

func (database *recoveryDatabaseStub) ExecContext(_ context.Context, query string, args ...any) (sql.Result, error) {
	database.execQuery, database.execArgs = query, args
	return database.execResult, database.execErr
}

func (database *recoveryDatabaseStub) QueryRowContext(_ context.Context, query string, args ...any) rowScanner {
	database.rowQuery, database.rowArgs = query, args
	if database.row == nil {
		return recoveryRowStub{err: sql.ErrNoRows}
	}
	return database.row
}

type recoveryRowStub struct {
	credential identity.RecoveryCredential
	err        error
}

func (row recoveryRowStub) Scan(destinations ...any) error {
	if row.err != nil {
		return row.err
	}
	if len(destinations) != 7 {
		return errors.New("unexpected recovery scan arity")
	}
	*destinations[0].(*string) = string(row.credential.SubjectID)
	*destinations[1].(*string) = row.credential.Prefix
	*destinations[2].(*[]byte) = append([]byte(nil), row.credential.TokenDigest[:]...)
	*destinations[3].(*string) = string(row.credential.Status)
	*destinations[4].(*time.Time) = row.credential.CreatedAt
	*destinations[5].(*time.Time) = row.credential.ExpiresAt
	consumedAt := destinations[6].(*sql.NullTime)
	if row.credential.ConsumedAt != nil {
		*consumedAt = sql.NullTime{Time: *row.credential.ConsumedAt, Valid: true}
	}
	return nil
}

func repositoryTestRecoveryCredential(t *testing.T) identity.RecoveryCredential {
	t.Helper()
	subjectID, err := identity.ParseSubjectID("sub_45454545454545454545454545454545")
	if err != nil {
		t.Fatal(err)
	}
	createdAt := time.Date(2026, 9, 22, 14, 0, 0, 0, time.UTC)
	return identity.RecoveryCredential{
		SubjectID: subjectID, Prefix: "wrr_rec_QUJDREVG", TokenDigest: sha256.Sum256([]byte("opaque-recovery-token")),
		Status: identity.RecoveryCredentialAvailable, CreatedAt: createdAt, ExpiresAt: createdAt.Add(15 * time.Minute),
	}
}

func TestPostgresRecoveryRepositoryCreateRequiresActiveSubjectAndPersistsDigestOnly(t *testing.T) {
	database := &recoveryDatabaseStub{execResult: resultStub{rows: 1}}
	repository, err := newPostgresRecoveryCredentialRepository(database)
	if err != nil {
		t.Fatal(err)
	}
	credential := repositoryTestRecoveryCredential(t)
	if err := repository.CreateRecoveryCredential(context.Background(), credential); err != nil {
		t.Fatal(err)
	}
	for _, required := range []string{
		"INSERT INTO independent_candidate_identity.account_recovery_credentials",
		"FROM independent_candidate_identity.subjects",
		"status = 'active'", "disabled_at IS NULL",
	} {
		if !strings.Contains(database.execQuery, required) {
			t.Fatalf("create query missing %q: %s", required, database.execQuery)
		}
	}
	if len(database.execArgs) != 6 {
		t.Fatalf("create args = %d", len(database.execArgs))
	}
	digest, ok := database.execArgs[2].([]byte)
	if !ok || string(digest) != string(credential.TokenDigest[:]) {
		t.Fatalf("unexpected digest binding: %#v", database.execArgs[2])
	}
	for _, argument := range database.execArgs {
		if value, ok := argument.(string); ok && strings.Contains(value, "opaque-recovery-token") {
			t.Fatal("plaintext recovery token reached persistence")
		}

	}

	database = &recoveryDatabaseStub{execResult: resultStub{rows: 0}}
	repository, _ = newPostgresRecoveryCredentialRepository(database)
	if err := repository.CreateRecoveryCredential(context.Background(), credential); !errors.Is(err, identity.ErrRepositoryNotFound) {
		t.Fatalf("inactive subject error = %v", err)
	}
}

func TestPostgresRecoveryRepositoryConsumeIsOneAtomicActiveSubjectTransition(t *testing.T) {
	credential := repositoryTestRecoveryCredential(t)
	now := credential.CreatedAt.Add(time.Minute)
	credential.Status = identity.RecoveryCredentialConsumed
	credential.ConsumedAt = &now
	database := &recoveryDatabaseStub{row: recoveryRowStub{credential: credential}}
	repository, _ := newPostgresRecoveryCredentialRepository(database)
	got, err := repository.ConsumeRecoveryCredential(context.Background(), credential.TokenDigest, now)
	if err != nil || got.SubjectID != credential.SubjectID || got.ConsumedAt == nil || !got.ConsumedAt.Equal(now) {
		t.Fatalf("consume = %#v, %v", got, err)
	}
	for _, required := range []string{
		"UPDATE independent_candidate_identity.account_recovery_credentials",
		"SET status = 'consumed'", "version = recovery.version + 1",
		"recovery.status = 'available'", "recovery.expires_at > $2",
		"subject.status = 'active'", "subject.disabled_at IS NULL", "RETURNING " + recoveryCredentialColumns,
	} {
		if !strings.Contains(database.rowQuery, required) {
			t.Fatalf("consume query missing %q: %s", required, database.rowQuery)
		}
	}
}

func TestPostgresRecoveryRepositoryErrorsAreStableAndRowsFailClosed(t *testing.T) {
	credential := repositoryTestRecoveryCredential(t)
	secretFailure := errors.New("postgres://private:password@secret-host/db")
	database := &recoveryDatabaseStub{execErr: secretFailure, row: recoveryRowStub{err: secretFailure}}
	repository, _ := newPostgresRecoveryCredentialRepository(database)
	if err := repository.CreateRecoveryCredential(context.Background(), credential); !errors.Is(err, ErrRepositoryUnavailable) || strings.Contains(err.Error(), "password") {
		t.Fatalf("create leaked error: %v", err)
	}
	if _, err := repository.ConsumeRecoveryCredential(context.Background(), credential.TokenDigest, credential.CreatedAt); !errors.Is(err, ErrRepositoryUnavailable) || strings.Contains(err.Error(), "password") {
		t.Fatalf("consume leaked error: %v", err)
	}

	malformed := credential
	consumedAt := malformed.CreatedAt.Add(time.Minute)
	malformed.Status, malformed.ConsumedAt = identity.RecoveryCredentialConsumed, &consumedAt
	malformed.Prefix = "bad"
	database = &recoveryDatabaseStub{row: recoveryRowStub{credential: malformed}}
	repository, _ = newPostgresRecoveryCredentialRepository(database)
	if _, err := repository.ConsumeRecoveryCredential(context.Background(), malformed.TokenDigest, consumedAt); !errors.Is(err, ErrRepositoryUnavailable) {
		t.Fatalf("malformed row error = %v", err)
	}
}

func TestPostgresRecoveryRepositoryRequiresDatabase(t *testing.T) {
	if _, err := NewPostgresRecoveryCredentialRepository(nil); !errors.Is(err, identity.ErrInvalid) {
		t.Fatalf("nil database error = %v", err)
	}
}

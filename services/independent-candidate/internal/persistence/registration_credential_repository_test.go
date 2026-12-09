package persistence

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/registration"
)

type credentialDatabaseStub struct {
	query  string
	args   []any
	result sql.Result
	err    error
}

func (database *credentialDatabaseStub) ExecContext(_ context.Context, query string, args ...any) (sql.Result, error) {
	database.query = query
	database.args = args
	return database.result, database.err
}

type resultStub struct {
	rows int64
	err  error
}

func (result resultStub) LastInsertId() (int64, error) { return 0, errors.New("unsupported") }
func (result resultStub) RowsAffected() (int64, error) { return result.rows, result.err }

func TestRegistrationCredentialRepositoryInsertsDigestOnly(t *testing.T) {
	database := &credentialDatabaseStub{result: resultStub{rows: 1}}
	repository, err := newPostgresRegistrationCredentialRepository(database)
	if err != nil {
		t.Fatalf("construct repository: %v", err)
	}
	digest := sha256.Sum256([]byte("plaintext-must-not-be-stored"))
	createdAt := time.Date(2026, 9, 22, 1, 2, 3, 0, time.UTC)
	err = repository.CreateCredential(context.Background(), registration.CredentialRecord{
		Digest: digest, CreatedAt: createdAt, ExpiresAt: createdAt.Add(time.Hour),
	})
	if err != nil {
		t.Fatalf("create credential: %v", err)
	}
	if database.query != insertRegistrationCredentialSQL || len(database.args) != 3 {
		t.Fatalf("unexpected insert: %q %#v", database.query, database.args)
	}
	if strings.Contains(database.query, "plaintext") {
		t.Fatal("credential SQL references plaintext")
	}
	storedDigest, ok := database.args[0].([]byte)
	if !ok || string(storedDigest) != string(digest[:]) {
		t.Fatal("repository did not bind the exact digest")
	}
}

func TestRegistrationCredentialRepositoryFailsClosed(t *testing.T) {
	createdAt := time.Now().UTC()
	digest := sha256.Sum256([]byte("credential"))
	for _, test := range []struct {
		name     string
		database *credentialDatabaseStub
		record   registration.CredentialRecord
		want     error
	}{
		{name: "invalid", database: &credentialDatabaseStub{}, record: registration.CredentialRecord{}, want: registration.ErrInvalid},
		{name: "database", database: &credentialDatabaseStub{err: errors.New("secret DSN")}, record: registration.CredentialRecord{Digest: digest, CreatedAt: createdAt, ExpiresAt: createdAt.Add(time.Hour)}, want: registration.ErrUnavailable},
		{name: "rows", database: &credentialDatabaseStub{result: resultStub{rows: 0}}, record: registration.CredentialRecord{Digest: digest, CreatedAt: createdAt, ExpiresAt: createdAt.Add(time.Hour)}, want: registration.ErrUnavailable},
	} {
		t.Run(test.name, func(t *testing.T) {
			repository, err := newPostgresRegistrationCredentialRepository(test.database)
			if err != nil {
				t.Fatalf("construct repository: %v", err)
			}
			if err := repository.CreateCredential(context.Background(), test.record); !errors.Is(err, test.want) || strings.Contains(err.Error(), "secret") {
				t.Fatalf("error=%v, want %v", err, test.want)
			}
		})
	}
}

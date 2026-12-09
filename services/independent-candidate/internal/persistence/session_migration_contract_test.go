package persistence

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCheckedInSessionMigrationPinsCredentialAndLifecycleInvariants(t *testing.T) {
	path := filepath.Join("..", "..", "migrations", "0004_sessions.sql")
	contents, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := ValidateSessionMigrationSQL(string(contents)); err != nil {
		t.Fatalf("session migration contract: %v", err)
	}
}

func TestSessionMigrationContractRejectsPlaintextWeakDigestAndLifecycleDrift(t *testing.T) {
	path := filepath.Join("..", "..", "migrations", "0004_sessions.sql")
	contents, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	for _, migration := range []string{
		strings.Replace(string(contents), "token_digest bytea NOT NULL", "token text NOT NULL", 1),
		strings.Replace(string(contents), "octet_length(token_digest) = 32", "octet_length(token_digest) > 0", 1),
		strings.Replace(string(contents), "expires_at > created_at", "expires_at >= created_at", 1),
		strings.Replace(string(contents), "UNIQUE (token_digest)", "UNIQUE (id)", 1),
	} {
		if err := ValidateSessionMigrationSQL(migration); err == nil {
			t.Fatal("expected unsafe session migration to fail")
		}
	}
}

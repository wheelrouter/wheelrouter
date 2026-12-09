package persistence

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCheckedInRecoveryMigrationPinsCredentialAndLifecycleInvariants(t *testing.T) {
	contents, err := os.ReadFile(filepath.Join("..", "..", "migrations", "0005_account_recovery.sql"))
	if err != nil {
		t.Fatal(err)
	}
	if err := ValidateRecoveryMigrationSQL(string(contents)); err != nil {
		t.Fatalf("recovery migration contract: %v", err)
	}
}

func TestRecoveryMigrationContractRejectsPlaintextWeakDigestAndReplayDrift(t *testing.T) {
	contents, err := os.ReadFile(filepath.Join("..", "..", "migrations", "0005_account_recovery.sql"))
	if err != nil {
		t.Fatal(err)
	}
	for _, migration := range []string{
		strings.Replace(string(contents), "token_digest bytea PRIMARY KEY", "token text PRIMARY KEY", 1),
		strings.Replace(string(contents), "octet_length(token_digest) = 32", "octet_length(token_digest) > 0", 1),
		strings.Replace(string(contents), "expires_at > created_at", "expires_at >= created_at", 1),
		strings.ReplaceAll(string(contents), "status = 'available' AND consumed_at IS NULL", "status = 'available'"),
	} {
		if err := ValidateRecoveryMigrationSQL(migration); err == nil {
			t.Fatal("expected unsafe recovery migration to fail")
		}
	}
}

package persistence

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCheckedInRecoveryAttemptMigrationPinsDigestCapacityAndExpiryInvariants(t *testing.T) {
	contents, err := os.ReadFile(filepath.Join("..", "..", "migrations", "0006_recovery_attempt_limits.sql"))
	if err != nil {
		t.Fatal(err)
	}
	if err := ValidateRecoveryAttemptMigrationSQL(string(contents)); err != nil {
		t.Fatalf("recovery attempt migration contract: %v", err)
	}
}

func TestRecoveryAttemptMigrationRejectsPlaintextWeakDigestAndWindowDrift(t *testing.T) {
	contents, err := os.ReadFile(filepath.Join("..", "..", "migrations", "0006_recovery_attempt_limits.sql"))
	if err != nil {
		t.Fatal(err)
	}
	for _, migration := range []string{
		strings.Replace(string(contents), "partition_digest bytea PRIMARY KEY", "partition text PRIMARY KEY", 1),
		strings.Replace(string(contents), "octet_length(partition_digest) = 32", "octet_length(partition_digest) > 0", 1),
		strings.Replace(string(contents), "window_expires_at > window_started_at", "window_expires_at >= window_started_at", 1),
		strings.Replace(string(contents), "attempts > 0", "attempts >= 0", 1),
	} {
		if err := ValidateRecoveryAttemptMigrationSQL(migration); err == nil {
			t.Fatal("expected unsafe recovery attempt migration to fail")
		}
	}
}

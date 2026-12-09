package persistence

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCheckedInRegistrationMigrationPinsCredentialAndReceiptInvariants(t *testing.T) {
	path := filepath.Join("..", "..", "migrations", "0003_account_registration.sql")
	contents, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := ValidateRegistrationMigrationSQL(string(contents)); err != nil {
		t.Fatalf("registration migration contract: %v", err)
	}
}

func TestRegistrationMigrationContractRejectsPlaintextAndWeakDigests(t *testing.T) {
	path := filepath.Join("..", "..", "migrations", "0003_account_registration.sql")
	contents, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	tests := []string{
		strings.Replace(string(contents), "credential_digest bytea PRIMARY KEY", "credential text PRIMARY KEY", 1),
		strings.Replace(string(contents), "octet_length(credential_digest) = 32", "octet_length(credential_digest) > 0", 1),
		strings.Replace(string(contents), "request_digest bytea NOT NULL", "request_digest text NOT NULL", 1),
	}
	for _, migration := range tests {
		if err := ValidateRegistrationMigrationSQL(migration); err == nil {
			t.Fatal("expected unsafe registration migration to fail")
		}
	}
}

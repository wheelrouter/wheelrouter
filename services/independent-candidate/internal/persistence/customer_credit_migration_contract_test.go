package persistence

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCheckedInCustomerCreditMigrationPinsAppendOnlyBalanceInvariants(t *testing.T) {
	contents, err := os.ReadFile(filepath.Join("..", "..", "migrations", "0008_customer_credit_events.sql"))
	if err != nil {
		t.Fatal(err)
	}
	if err := ValidateCustomerCreditMigrationSQL(string(contents)); err != nil {
		t.Fatalf("customer credit migration contract: %v", err)
	}
}

func TestCustomerCreditMigrationRejectsWeakenedInvariants(t *testing.T) {
	contents, err := os.ReadFile(filepath.Join("..", "..", "migrations", "0008_customer_credit_events.sql"))
	if err != nil {
		t.Fatal(err)
	}
	for _, migration := range []string{
		strings.Replace(string(contents), "amount_micro_usd > 0", "amount_micro_usd >= 0", 1),
		strings.Replace(string(contents), "UNIQUE (subject_id, external_reference)", "", 1),
		strings.Replace(string(contents), "UNIQUE (subject_id, idempotency_digest)", "", 1),
		strings.Replace(string(contents), "FOR UPDATE", "", 1),
		strings.Replace(string(contents), "next_balance < 0", "next_balance < -1", 1),
		strings.Replace(string(contents), "BEFORE UPDATE OR DELETE", "BEFORE UPDATE", 1),
	} {
		if err := ValidateCustomerCreditMigrationSQL(migration); err == nil {
			t.Fatal("expected weakened customer credit migration to fail")
		}
	}
}

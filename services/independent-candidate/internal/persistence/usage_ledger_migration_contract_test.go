package persistence

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCheckedInUsageLedgerMigrationPinsFinancialLifecycle(t *testing.T) {
	contents, err := os.ReadFile(filepath.Join("..", "..", "migrations", "0007_usage_ledger.sql"))
	if err != nil {
		t.Fatal(err)
	}
	if err := ValidateUsageLedgerMigrationSQL(string(contents)); err != nil {
		t.Fatalf("usage ledger migration contract: %v", err)
	}
}

func TestUsageLedgerMigrationRejectsWeakenedFinancialHistory(t *testing.T) {
	contents, err := os.ReadFile(filepath.Join("..", "..", "migrations", "0007_usage_ledger.sql"))
	if err != nil {
		t.Fatal(err)
	}
	for _, migration := range []string{
		strings.Replace(string(contents), "reserved_micro_usd >= 0", "reserved_micro_usd > -2", 1),
		strings.Replace(string(contents), "settled_micro_usd >= 0 AND settled_micro_usd <= reserved_micro_usd", "settled_micro_usd >= 0", 1),
		strings.Replace(string(contents), "CONSTRAINT usage_ledger_receipt_unique UNIQUE (receipt_id)", "", 1),
		strings.Replace(string(contents), "CONSTRAINT usage_ledger_provider_request_format CHECK", "CONSTRAINT usage_ledger_provider_request_format", 1),
		strings.Replace(string(contents), "WHERE state = 'pending'", "", 1),
		strings.Replace(string(contents), "OLD.state IN ('settled', 'released')", "OLD.state = 'released'", 1),
	} {
		if err := ValidateUsageLedgerMigrationSQL(migration); err == nil {
			t.Fatal("expected weakened usage ledger migration to fail")
		}
	}
}

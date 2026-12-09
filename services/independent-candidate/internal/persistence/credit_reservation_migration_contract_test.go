package persistence

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCheckedInCreditReservationMigrationPinsHoldInvariants(t *testing.T) {
	contents, err := os.ReadFile(filepath.Join("..", "..", "migrations", "0009_credit_reservations.sql"))
	if err != nil {
		t.Fatal(err)
	}
	if err := ValidateCreditReservationMigrationSQL(string(contents)); err != nil {
		t.Fatalf("credit reservation migration contract: %v", err)
	}
}

func TestCreditReservationMigrationRejectsWeakenedInvariants(t *testing.T) {
	contents, err := os.ReadFile(filepath.Join("..", "..", "migrations", "0009_credit_reservations.sql"))
	if err != nil {
		t.Fatal(err)
	}
	for _, migration := range []string{
		strings.Replace(string(contents), "amount_micro_usd > 0", "amount_micro_usd >= 0", 1),
		strings.Replace(string(contents), "UNIQUE (subject_id, reserve_idempotency_digest)", "", 1),
		strings.Replace(string(contents), "WHERE state = 'reserved'", "", 1),
		strings.Replace(string(contents), "captured_amount_micro_usd <= amount_micro_usd", "captured_amount_micro_usd > amount_micro_usd", 1),
		strings.Replace(string(contents), "FOR UPDATE", "", 1),
		strings.Replace(string(contents), "BEFORE UPDATE OR DELETE", "BEFORE UPDATE", 1),
		strings.Replace(string(contents), "capture_request IS DISTINCT FROM NEW.terminal_request_digest", "false", 1),
	} {
		if err := ValidateCreditReservationMigrationSQL(migration); err == nil {
			t.Fatal("expected weakened credit reservation migration to fail")
		}
	}
}

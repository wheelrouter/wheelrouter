package persistence

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCheckedInPaymentOrderMigrationPinsSettlementInvariants(t *testing.T) {
	b, e := os.ReadFile(filepath.Join("..", "..", "migrations", "0011_payment_orders.sql"))
	if e != nil {
		t.Fatal(e)
	}
	if e = ValidatePaymentOrderMigrationSQL(string(b)); e != nil {
		t.Fatal(e)
	}
}
func TestPaymentOrderMigrationRejectsWeakenedInvariants(t *testing.T) {
	b, _ := os.ReadFile(filepath.Join("..", "..", "migrations", "0011_payment_orders.sql"))
	for _, s := range []string{strings.Replace(string(b), "UNIQUE (provider, provider_event_digest)", "", 1), strings.Replace(string(b), "BEFORE UPDATE OR DELETE", "BEFORE UPDATE", 1), strings.Replace(string(b), "grant_kind IS DISTINCT FROM 'grant'", "false", 1)} {
		if ValidatePaymentOrderMigrationSQL(s) == nil {
			t.Fatal("weakened migration accepted")
		}
	}
}

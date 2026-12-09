package persistence

import (
	"fmt"
	"strings"
)

func ValidatePaymentOrderMigrationSQL(sql string) error {
	if e := ValidateMigrationSQL(sql); e != nil {
		return e
	}
	n := strings.ToLower(strings.Join(strings.Fields(sql), " "))
	for _, f := range []string{"create table " + candidateSchema + ".payment_orders", "amount_micro_usd > 0", "state in ('pending', 'fulfilled', 'failed')", "unique (provider, provider_event_digest)", "unique (grant_credit_event_id)", "for update", "before update or delete on " + candidateSchema + ".payment_orders", "terminal payment orders cannot change", "grant_kind is distinct from 'grant'", "grant_amount is distinct from new.amount_micro_usd", "raw provider event identifiers must never be persisted"} {
		if !strings.Contains(n, f) {
			return fmt.Errorf("payment order migration missing invariant")
		}
	}
	return nil
}

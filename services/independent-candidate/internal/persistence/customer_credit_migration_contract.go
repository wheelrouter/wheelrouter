package persistence

import (
	"fmt"
	"strings"
)

func ValidateCustomerCreditMigrationSQL(sql string) error {
	if err := ValidateMigrationSQL(sql); err != nil {
		return err
	}
	normalized := strings.ToLower(strings.Join(strings.Fields(sql), " "))
	required := []string{
		"create table " + candidateSchema + ".customer_credit_events",
		"references " + candidateSchema + ".subjects (id)",
		"event_kind in ('grant', 'debit')",
		"amount_micro_usd bigint not null",
		"amount_micro_usd > 0",
		"balance_after_micro_usd bigint not null",
		"balance_after_micro_usd >= 0",
		"octet_length(idempotency_digest) = 32",
		"octet_length(request_digest) = 32",
		"unique (subject_id, external_reference)",
		"unique (subject_id, idempotency_digest)",
		"for update",
		"where subject_id = new.subject_id",
		"next_balance < 0",
		"next_balance > 9223372036854775807",
		"new.balance_after_micro_usd := next_balance::bigint",
		"before update or delete on " + candidateSchema + ".customer_credit_events",
		"raw idempotency keys must never be persisted",
	}
	for _, fragment := range required {
		if !strings.Contains(normalized, fragment) {
			return fmt.Errorf("customer credit migration is missing a required invariant")
		}
	}
	return nil
}

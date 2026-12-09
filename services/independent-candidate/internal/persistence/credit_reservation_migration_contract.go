package persistence

import (
	"fmt"
	"strings"
)

func ValidateCreditReservationMigrationSQL(sql string) error {
	if err := ValidateMigrationSQL(sql); err != nil {
		return err
	}
	normalized := strings.ToLower(strings.Join(strings.Fields(sql), " "))
	required := []string{
		"create table " + candidateSchema + ".credit_reservations",
		"references " + candidateSchema + ".subjects (id)",
		"references " + candidateSchema + ".customer_credit_events (event_id)",
		"amount_micro_usd bigint not null",
		"constraint credit_reservations_amount_positive check (amount_micro_usd > 0)",
		"state in ('reserved', 'captured', 'released')",
		"octet_length(reserve_idempotency_digest) = 32",
		"octet_length(reserve_request_digest) = 32",
		"octet_length(terminal_idempotency_digest) = 32",
		"octet_length(terminal_request_digest) = 32",
		"captured_amount_micro_usd > 0 and captured_amount_micro_usd <= amount_micro_usd",
		"unique (subject_id, reserve_reference)",
		"unique (subject_id, reserve_idempotency_digest)",
		"unique (subject_id, terminal_reference)",
		"unique (subject_id, terminal_idempotency_digest)",
		"where state = 'reserved'",
		"for update",
		"ledger_balance - reserved_balance",
		"before update or delete on " + candidateSchema + ".credit_reservations",
		"terminal credit reservations cannot change",
		"old.state <> 'reserved' or new.state not in ('captured', 'released')",
		"capture_subject is distinct from new.subject_id",
		"capture_kind is distinct from 'debit'",
		"capture_amount is distinct from new.captured_amount_micro_usd",
		"capture_idempotency is distinct from new.terminal_idempotency_digest",
		"capture_request is distinct from new.terminal_request_digest",
		"raw idempotency keys must never be persisted",
	}
	for _, fragment := range required {
		if !strings.Contains(normalized, fragment) {
			return fmt.Errorf("credit reservation migration is missing a required invariant")
		}
	}
	return nil
}

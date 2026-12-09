package persistence

import (
	"fmt"
	"strings"
)

func ValidateUsageLedgerMigrationSQL(sql string) error {
	if err := ValidateMigrationSQL(sql); err != nil {
		return err
	}
	normalized := strings.ToLower(strings.Join(strings.Fields(sql), " "))
	required := []string{
		"create table " + candidateSchema + ".usage_ledger_records",
		"foreign key (subject_id, key_id)",
		"references " + candidateSchema + ".api_keys (subject_id, id)",
		"reserved_micro_usd bigint not null",
		"reserved_micro_usd >= 0",
		"state in ('reserved', 'dispatched', 'pending', 'settled', 'released')",
		"settled_micro_usd >= 0 and settled_micro_usd <= reserved_micro_usd",
		"constraint usage_ledger_lifecycle check",
		"constraint usage_ledger_receipt_unique unique (receipt_id)",
		"constraint usage_ledger_provider_request_format check",
		"updated_at >= created_at",
		"version >= 0",
		"where state = 'pending'",
		"create function " + candidateSchema + ".enforce_usage_ledger_transition()",
		"old.state in ('settled', 'released')",
		"old.state = 'reserved' and new.state in ('dispatched', 'released')",
		"old.state = 'dispatched' and new.state in ('pending', 'settled')",
		"old.state = 'pending' and new.state = 'settled'",
		"before update on " + candidateSchema + ".usage_ledger_records",
	}
	for _, fragment := range required {
		if !strings.Contains(normalized, fragment) {
			return fmt.Errorf("usage ledger migration is missing a required invariant")
		}
	}
	return nil
}

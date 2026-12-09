package persistence

import (
	"fmt"
	"strings"
)

func ValidateUsageRecoveryMigrationSQL(sql string) error {
	if err := ValidateMigrationSQL(sql); err != nil {
		return err
	}
	normalized := strings.ToLower(strings.Join(strings.Fields(sql), " "))
	required := []string{
		"create table " + candidateSchema + ".usage_operator_decisions",
		"request_id text not null unique",
		"references " + candidateSchema + ".usage_ledger_records (request_id)",
		"operator_id text not null",
		"stable non-secret operator principal identifier; raw authentication material is forbidden",
		"decision in ('settle', 'release')",
		"constraint usage_operator_decision_shape check",
		"receipt_id text unique",
		"actual_micro_usd is not null and actual_micro_usd >= 0",
		"before insert on " + candidateSchema + ".usage_operator_decisions",
		"operator decision does not match usage attempt",
		"settlement decision does not match settled usage",
		"before update or delete on " + candidateSchema + ".usage_operator_decisions",
		"raise exception 'usage operator decisions are immutable'",
		"old.state = 'pending' and new.state in ('settled', 'released')",
		"create constraint trigger usage_ledger_pending_release_attribution",
		"deferrable initially deferred",
		"pending usage release requires operator attribution",
	}
	for _, fragment := range required {
		if !strings.Contains(normalized, fragment) {
			return fmt.Errorf("usage recovery migration is missing a required invariant")
		}
	}
	return nil
}

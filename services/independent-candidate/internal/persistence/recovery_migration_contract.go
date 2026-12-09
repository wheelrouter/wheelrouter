package persistence

import (
	"fmt"
	"strings"
)

func ValidateRecoveryMigrationSQL(sql string) error {
	if err := ValidateMigrationSQL(sql); err != nil {
		return err
	}
	normalized := strings.ToLower(strings.Join(strings.Fields(sql), " "))
	required := []string{
		"create table " + candidateSchema + ".account_recovery_credentials",
		"references " + candidateSchema + ".subjects",
		"token_digest bytea primary key",
		"octet_length(token_digest) = 32",
		"prefix ~ '^wrr_rec_[a-za-z0-9_-]{8}$'",
		"status in ('available', 'consumed')",
		"expires_at > created_at",
		"status = 'available' and consumed_at is null",
		"status = 'consumed' and consumed_at is not null and consumed_at >= created_at and consumed_at < expires_at",
		"version bigint not null default 0",
		"version >= 0",
	}
	for _, fragment := range required {
		if !strings.Contains(normalized, fragment) {
			return fmt.Errorf("account recovery migration is missing a required invariant")
		}
	}
	return nil
}

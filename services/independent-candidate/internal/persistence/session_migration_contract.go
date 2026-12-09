package persistence

import (
	"fmt"
	"strings"
)

func ValidateSessionMigrationSQL(sql string) error {
	if err := ValidateMigrationSQL(sql); err != nil {
		return err
	}
	normalized := strings.ToLower(strings.Join(strings.Fields(sql), " "))
	required := []string{
		"create table " + candidateSchema + ".sessions",
		"references " + candidateSchema + ".subjects",
		"prefix ~ '^wrs_ses_[0-9a-f]{8}$'",
		"token_digest bytea not null",
		"octet_length(token_digest) = 32",
		"unique (token_digest)",
		"status in ('active', 'revoked')",
		"expires_at > created_at",
		"status = 'active' and revoked_at is null",
		"status = 'revoked' and revoked_at is not null and revoked_at >= created_at",
		"version bigint not null default 0",
		"version >= 0",
	}
	for _, fragment := range required {
		if !strings.Contains(normalized, fragment) {
			return fmt.Errorf("session migration is missing a required invariant")
		}
	}
	return nil
}

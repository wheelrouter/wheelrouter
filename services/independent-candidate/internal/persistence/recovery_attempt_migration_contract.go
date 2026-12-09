package persistence

import (
	"fmt"
	"strings"
)

func ValidateRecoveryAttemptMigrationSQL(sql string) error {
	if err := ValidateMigrationSQL(sql); err != nil {
		return err
	}
	normalized := strings.ToLower(strings.Join(strings.Fields(sql), " "))
	required := []string{
		"create table " + candidateSchema + ".recovery_attempt_windows",
		"partition_digest bytea primary key",
		"octet_length(partition_digest) = 32",
		"window_expires_at > window_started_at",
		"attempts bigint not null",
		"attempts > 0",
		"updated_at >= window_started_at and updated_at < window_expires_at",
		"on " + candidateSchema + ".recovery_attempt_windows (window_expires_at, partition_digest)",
	}
	for _, fragment := range required {
		if !strings.Contains(normalized, fragment) {
			return fmt.Errorf("recovery attempt migration is missing a required invariant")
		}
	}
	return nil
}

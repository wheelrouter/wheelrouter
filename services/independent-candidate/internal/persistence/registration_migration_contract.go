package persistence

import (
	"fmt"
	"strings"
)

// ValidateRegistrationMigrationSQL pins the one-time credential and
// idempotency invariants in addition to the shared candidate-schema rules.
func ValidateRegistrationMigrationSQL(sql string) error {
	if err := ValidateMigrationSQL(sql); err != nil {
		return err
	}
	normalized := strings.ToLower(strings.Join(strings.Fields(sql), " "))
	required := []string{
		"create table " + candidateSchema + ".registration_credentials",
		"credential_digest bytea primary key",
		"octet_length(credential_digest) = 32",
		"status in ('available', 'consumed')",
		"expires_at > created_at",
		"status = 'available' and consumed_at is null and subject_id is null",
		"status = 'consumed' and consumed_at is not null",
		"references " + candidateSchema + ".subjects",
		"create table " + candidateSchema + ".registration_receipts",
		"idempotency_digest bytea primary key",
		"octet_length(idempotency_digest) = 32",
		"request_digest bytea not null",
		"octet_length(request_digest) = 32",
	}
	for _, fragment := range required {
		if !strings.Contains(normalized, fragment) {
			return fmt.Errorf("registration migration is missing a required invariant")
		}
	}
	return nil
}

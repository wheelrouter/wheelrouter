// Package persistence contains contracts for the independent candidate's
// future persistence adapters. It does not open a database connection.
package persistence

import (
	"fmt"
	"regexp"
	"strings"
)

const candidateSchema = "independent_candidate_identity"

var (
	destructiveSQL  = regexp.MustCompile(`(?i)\b(drop\s+(database|schema|table)|truncate\s+table|delete\s+from)\b`)
	createSchemaSQL = regexp.MustCompile(`(?i)\bcreate\s+schema\s+(?:if\s+not\s+exists\s+)?([^\s;]+)`)
	createTableSQL  = regexp.MustCompile(`(?i)\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?([^\s(]+)`)
	alterTableSQL   = regexp.MustCompile(`(?i)\balter\s+table\s+(?:if\s+exists\s+)?([^\s(]+)`)
	referencesSQL   = regexp.MustCompile(`(?i)\breferences\s+([^\s(]+)`)
	indexTargetSQL  = regexp.MustCompile(`(?i)\bcreate\s+(?:unique\s+)?index\s+[^\s]+\s+on\s+([^\s(]+)`)
	plaintextColumn = regexp.MustCompile(`(?i)\b(secret|secret_value|secret_material|plaintext|plain_text|raw_key|api_key|token|access_token|refresh_token|credential|password)\s+(text|varchar|character\s+varying|bytea)\b`)
	sharedSchema    = regexp.MustCompile(`(?i)\b(public|auth|better_auth|wheelrouter|sub2api)\s*\.`)
)

var sharedTableNames = map[string]struct{}{
	"account": {}, "api_key": {}, "credit_ledger": {}, "session": {},
	"usage_event": {}, "user": {}, "verification": {}, "workspace": {},
}

// ValidateMigrationSQL rejects migration text that could cross the R-track
// boundary or persist reusable credential material. It performs no I/O and is
// deliberately narrower than a general SQL parser: migrations must use the
// explicit candidate schema and the reviewed digest column vocabulary.
func ValidateMigrationSQL(sql string) error {
	if strings.TrimSpace(sql) == "" {
		return fmt.Errorf("migration is empty")
	}
	if destructiveSQL.MatchString(sql) {
		return fmt.Errorf("migration contains destructive SQL")
	}
	if sharedSchema.MatchString(sql) {
		return fmt.Errorf("migration references a shared schema")
	}
	if plaintextColumn.MatchString(sql) {
		return fmt.Errorf("migration contains a reusable-secret column")
	}
	for _, match := range createSchemaSQL.FindAllStringSubmatch(sql, -1) {
		if strings.Trim(match[1], `"`) != candidateSchema {
			return fmt.Errorf("migration creates a non-candidate schema")
		}
	}

	relations := make([][]string, 0)
	for _, pattern := range []*regexp.Regexp{createTableSQL, alterTableSQL, referencesSQL, indexTargetSQL} {
		relations = append(relations, pattern.FindAllStringSubmatch(sql, -1)...)
	}
	for _, relation := range relations {
		identifier := strings.Trim(relation[1], `"`)
		if !strings.HasPrefix(identifier, candidateSchema+".") {
			return fmt.Errorf("migration relation is outside the candidate schema")
		}
		parts := strings.Split(identifier, ".")
		name := strings.Trim(parts[len(parts)-1], `"`)
		if _, shared := sharedTableNames[strings.ToLower(name)]; shared {
			return fmt.Errorf("migration reuses a main-application table name")
		}
	}
	return nil
}

// ValidateIdentityBootstrapSQL additionally pins the first identity schema to
// the persistence invariants required by the current Go domain.
func ValidateIdentityBootstrapSQL(sql string) error {
	if err := ValidateMigrationSQL(sql); err != nil {
		return err
	}
	required := []string{
		"create schema if not exists " + candidateSchema,
		"references " + candidateSchema + ".subjects",
		"secret_digest bytea not null",
		"octet_length(secret_digest) = 32",
		"status in ('active', 'revoked')",
		"revoked_at >= created_at",
		"scope_all boolean not null",
		"scopes jsonb not null",
		"version bigint not null default 0",
	}
	normalized := strings.ToLower(strings.Join(strings.Fields(sql), " "))
	for _, fragment := range required {
		if !strings.Contains(normalized, fragment) {
			return fmt.Errorf("migration is missing required identity invariant")
		}
	}
	return nil
}

// ValidateSubjectLifecycleSQL pins the additive lifecycle migration required
// by both subject persistence and API-key authentication. A disabled subject
// must remain auditable without deleting identity or key history.
func ValidateSubjectLifecycleSQL(sql string) error {
	if err := ValidateMigrationSQL(sql); err != nil {
		return err
	}
	required := []string{
		"alter table " + candidateSchema + ".subjects",
		"add column status text not null default 'active'",
		"add column disabled_at timestamptz",
		"add column version bigint not null default 0",
		"status in ('active', 'disabled')",
		"disabled_at >= created_at",
		"version >= 0",
	}
	normalized := strings.ToLower(strings.Join(strings.Fields(sql), " "))
	for _, fragment := range required {
		if !strings.Contains(normalized, fragment) {
			return fmt.Errorf("migration is missing required subject lifecycle invariant")
		}
	}
	return nil
}

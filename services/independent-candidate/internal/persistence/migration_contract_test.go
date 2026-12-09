package persistence

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCheckedInMigrationsStayInsideCandidateIdentityBoundary(t *testing.T) {
	paths, err := filepath.Glob(filepath.Join("..", "..", "migrations", "*.sql"))
	if err != nil {
		t.Fatalf("glob migrations: %v", err)
	}
	if len(paths) == 0 {
		t.Fatal("expected at least one independent candidate migration")
	}
	for _, path := range paths {
		sql, err := os.ReadFile(path)
		if err != nil {
			t.Fatalf("read %s: %v", path, err)
		}
		if err := ValidateMigrationSQL(string(sql)); err != nil {
			t.Fatalf("%s violates migration contract: %v", filepath.Base(path), err)
		}
		if filepath.Base(path) == "0001_identity.sql" {
			if err := ValidateIdentityBootstrapSQL(string(sql)); err != nil {
				t.Fatalf("%s violates identity bootstrap contract: %v", filepath.Base(path), err)
			}
		}
		if filepath.Base(path) == "0002_subject_lifecycle.sql" {
			if err := ValidateSubjectLifecycleSQL(string(sql)); err != nil {
				t.Fatalf("%s violates subject lifecycle contract: %v", filepath.Base(path), err)
			}
		}
	}
}

func TestIdentityBootstrapContractRejectsMissingDomainInvariant(t *testing.T) {
	base, err := os.ReadFile(filepath.Join("..", "..", "migrations", "0001_identity.sql"))
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	withoutDigestLength := strings.Replace(string(base), "octet_length(secret_digest) = 32", "octet_length(secret_digest) > 0", 1)
	if err := ValidateIdentityBootstrapSQL(withoutDigestLength); err == nil {
		t.Fatal("expected missing digest invariant to be rejected")
	}
}

func TestSubjectLifecycleContractRejectsMissingDomainInvariant(t *testing.T) {
	base, err := os.ReadFile(filepath.Join("..", "..", "migrations", "0002_subject_lifecycle.sql"))
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	withoutVersion := strings.Replace(string(base), "version bigint NOT NULL DEFAULT 0", "version bigint", 1)
	if err := ValidateSubjectLifecycleSQL(withoutVersion); err == nil {
		t.Fatal("expected missing version invariant to be rejected")
	}
}

func TestMigrationContractRejectsUnsafePersistenceShapes(t *testing.T) {
	base, err := os.ReadFile(filepath.Join("..", "..", "migrations", "0001_identity.sql"))
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}

	tests := map[string]string{
		"dangerous drop":         string(base) + "\nDROP TABLE independent_candidate_identity.api_keys;",
		"shared schema":          strings.Replace(string(base), "independent_candidate_identity.api_keys", "public.api_keys", 1),
		"shared table name":      strings.Replace(string(base), "independent_candidate_identity.subjects", "independent_candidate_identity.user", 1),
		"unqualified table":      strings.Replace(string(base), "CREATE TABLE independent_candidate_identity.subjects", "CREATE TABLE subjects", 1),
		"plaintext secret":       strings.Replace(string(base), "secret_digest bytea NOT NULL", "plaintext text NOT NULL", 1),
		"plaintext access token": strings.Replace(string(base), "secret_digest bytea NOT NULL", "access_token text NOT NULL", 1),
		"plaintext password":     strings.Replace(string(base), "secret_digest bytea NOT NULL", "password character varying NOT NULL", 1),
	}
	for name, sql := range tests {
		t.Run(name, func(t *testing.T) {
			if err := ValidateMigrationSQL(sql); err == nil {
				t.Fatal("expected unsafe migration to be rejected")
			}
		})
	}
}

package persistence

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCheckedInUsageRecoveryMigrationPinsOperatorDecisionHistory(t *testing.T) {
	contents, err := os.ReadFile(filepath.Join("..", "..", "migrations", "0010_usage_operator_recovery.sql"))
	if err != nil {
		t.Fatal(err)
	}
	if err := ValidateUsageRecoveryMigrationSQL(string(contents)); err != nil {
		t.Fatalf("usage recovery migration contract: %v", err)
	}
}

func TestUsageRecoveryMigrationRejectsMutableOrUnattributedDecisions(t *testing.T) {
	contents, err := os.ReadFile(filepath.Join("..", "..", "migrations", "0010_usage_operator_recovery.sql"))
	if err != nil {
		t.Fatal(err)
	}
	for _, migration := range []string{
		strings.Replace(string(contents), "operator_id text NOT NULL", "operator_id text", 1),
		strings.Replace(string(contents), "BEFORE UPDATE OR DELETE ON independent_candidate_identity.usage_operator_decisions", "BEFORE DELETE ON independent_candidate_identity.usage_operator_decisions", 1),
		strings.Replace(string(contents), "OLD.state = 'pending' AND NEW.state IN ('settled', 'released')", "OLD.state = 'pending' AND NEW.state = 'settled'", 1),
	} {
		if err := ValidateUsageRecoveryMigrationSQL(migration); err == nil {
			t.Fatal("expected weakened usage recovery migration to fail")
		}
	}
}

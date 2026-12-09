package persistence

import (
	"context"
	"database/sql"
	"errors"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageledger"
)

func TestUsageQueriesRejectInvalidOwnerCursorAndUnboundedLimitBeforeDatabaseAccess(t *testing.T) {
	repository := &PostgresUsageLedgerRepository{db: &sql.DB{}}
	owner := identity.SubjectID("sub_11111111111111111111111111111111")
	queries := []usageledger.ListQuery{
		{},
		{Limit: usageledger.MaximumListLimit + 1},
		{Limit: 1, After: &usageledger.ListCursor{}},
		{Limit: 1, After: &usageledger.ListCursor{CreatedAt: time.Now().UTC(), RequestID: " request "}},
	}
	for index, query := range queries {
		if _, err := repository.ListBySubject(context.Background(), owner, query); !errors.Is(err, usageledger.ErrInvalidInput) {
			t.Fatalf("query %d err=%v", index, err)
		}
	}
	if _, err := repository.ListBySubject(context.Background(), "sub_invalid", usageledger.ListQuery{Limit: 1}); !errors.Is(err, usageledger.ErrInvalidInput) {
		t.Fatalf("invalid owner err=%v", err)
	}
	if _, err := repository.GetBySubject(context.Background(), owner, " request "); !errors.Is(err, usageledger.ErrInvalidInput) {
		t.Fatalf("invalid request id err=%v", err)
	}
}

package persistence

import (
	"context"
	"database/sql"
	"errors"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageaudit"
)

func TestUsageAuditQueryRejectsInvalidCursorAndUnboundedLimitBeforeDatabaseAccess(t *testing.T) {
	reader := &PostgresUsageAuditReader{db: &sql.DB{}}
	queries := []usageaudit.Query{
		{},
		{Limit: usageaudit.MaximumPageLimit + 1},
		{Limit: 1, After: &usageaudit.Cursor{}},
		{Limit: 1, After: &usageaudit.Cursor{PendingSince: time.Now().UTC(), RequestID: " request "}},
	}
	for index, query := range queries {
		if _, err := reader.ListPending(context.Background(), query); !errors.Is(err, usageaudit.ErrInvalidInput) {
			t.Fatalf("query %d err=%v", index, err)
		}
	}
}

func TestNewPostgresUsageAuditReaderRejectsNilDatabase(t *testing.T) {
	if reader, err := NewPostgresUsageAuditReader(nil); reader != nil || !errors.Is(err, usageaudit.ErrInvalidConfiguration) {
		t.Fatalf("reader=%#v err=%v", reader, err)
	}
}

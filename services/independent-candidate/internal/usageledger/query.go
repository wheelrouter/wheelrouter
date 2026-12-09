package usageledger

import (
	"context"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

// MaximumListLimit is shared by the HTTP and persistence boundaries so a
// caller cannot turn an owner-scoped read into an unbounded database scan.
const MaximumListLimit = 100

// ListCursor is a stable keyset cursor. CreatedAt and RequestID together are
// unique because RequestID is the ledger primary key.
type ListCursor struct {
	CreatedAt time.Time
	RequestID string
}

type ListQuery struct {
	Limit int
	After *ListCursor
}

type Page struct {
	Records []Record
	Next    *ListCursor
}

// OwnerReader exposes only subject-scoped reads. Implementations must return
// ErrNotFound for both missing records and records owned by another subject.
type OwnerReader interface {
	ListBySubject(context.Context, identity.SubjectID, ListQuery) (Page, error)
	GetBySubject(context.Context, identity.SubjectID, string) (Record, error)
}

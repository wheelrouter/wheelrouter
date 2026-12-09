// Package usageaudit provides a read-only operator view of usage requests
// whose provider outcome remains ambiguous. It deliberately has no retry or
// ledger mutation capability.
package usageaudit

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode/utf8"
)

const MaximumPageLimit = 100

var (
	ErrInvalidConfiguration = errors.New("invalid usage audit configuration")
	ErrInvalidInput         = errors.New("invalid usage audit input")
	ErrUnavailable          = errors.New("usage audit unavailable")
)

type Action string

const (
	ActionWait         Action = "wait"
	ActionManualReview Action = "manual_review"
)

// Cursor is an oldest-first keyset cursor over the immutable ordering tuple.
type Cursor struct {
	PendingSince time.Time
	RequestID    string
}

type Query struct {
	Limit int
	After *Cursor
}

// PendingFact is the complete safe persistence projection. It intentionally
// excludes subject, key, provider, receipt, and raw error/payload fields.
type PendingFact struct {
	RequestID        string
	Model            string
	ReservedMicroUSD int64
	PendingSince     time.Time
}

type FactPage struct {
	Facts []PendingFact
	Next  *Cursor
}

type Reader interface {
	ListPending(context.Context, Query) (FactPage, error)
}

type Entry struct {
	RequestID        string
	Model            string
	ReservedMicroUSD int64
	PendingSince     time.Time
	AgeSeconds       int64
	Action           Action
}

type Summary struct {
	Total        int
	Wait         int
	ManualReview int
}

type Page struct {
	Entries []Entry
	Next    *Cursor
	Summary Summary
	AsOf    time.Time
}

type Service struct {
	reader            Reader
	manualReviewAfter time.Duration
	now               func() time.Time
}

func NewService(reader Reader, manualReviewAfter time.Duration, now func() time.Time) (*Service, error) {
	if reader == nil || manualReviewAfter <= 0 || now == nil {
		return nil, ErrInvalidConfiguration
	}
	return &Service{reader: reader, manualReviewAfter: manualReviewAfter, now: now}, nil
}

func (service *Service) List(ctx context.Context, query Query) (Page, error) {
	if service == nil || service.reader == nil || service.now == nil {
		return Page{}, ErrInvalidConfiguration
	}
	if ctx == nil || ctx.Err() != nil || !validQuery(query) {
		return Page{}, ErrInvalidInput
	}
	asOf := service.now().UTC()
	if asOf.IsZero() {
		return Page{}, ErrUnavailable
	}
	facts, err := service.reader.ListPending(ctx, query)
	if err != nil || !validFactPage(facts, query.Limit, asOf) {
		return Page{}, ErrUnavailable
	}
	page := Page{Entries: make([]Entry, len(facts.Facts)), Next: cloneCursor(facts.Next), AsOf: asOf}
	for index, fact := range facts.Facts {
		age := asOf.Sub(fact.PendingSince)
		action := ActionWait
		if age >= service.manualReviewAfter {
			action = ActionManualReview
			page.Summary.ManualReview++
		} else {
			page.Summary.Wait++
		}
		page.Entries[index] = Entry{
			RequestID: fact.RequestID, Model: fact.Model, ReservedMicroUSD: fact.ReservedMicroUSD,
			PendingSince: fact.PendingSince.UTC(), AgeSeconds: int64(age / time.Second), Action: action,
		}
	}
	page.Summary.Total = len(page.Entries)
	return page, nil
}

func validQuery(query Query) bool {
	if query.Limit < 1 || query.Limit > MaximumPageLimit {
		return false
	}
	return query.After == nil || (!query.After.PendingSince.IsZero() && validName(query.After.RequestID))
}

func validFactPage(page FactPage, limit int, asOf time.Time) bool {
	if page.Facts == nil || len(page.Facts) > limit {
		return false
	}
	for index, fact := range page.Facts {
		if !validName(fact.RequestID) || !validName(fact.Model) || fact.ReservedMicroUSD < 0 ||
			fact.PendingSince.IsZero() || fact.PendingSince.After(asOf) {
			return false
		}
		if index > 0 {
			previous := page.Facts[index-1]
			if previous.PendingSince.After(fact.PendingSince) ||
				(previous.PendingSince.Equal(fact.PendingSince) && previous.RequestID >= fact.RequestID) {
				return false
			}
		}
	}
	if page.Next == nil {
		return true
	}
	if len(page.Facts) == 0 {
		return false
	}
	last := page.Facts[len(page.Facts)-1]
	return page.Next.PendingSince.Equal(last.PendingSince) && page.Next.RequestID == last.RequestID
}

func validName(value string) bool {
	if value == "" || len(value) > 256 || !utf8.ValidString(value) || strings.TrimSpace(value) != value {
		return false
	}
	for _, character := range value {
		if character < 0x21 || character == 0x7f {
			return false
		}
	}
	return true
}

func cloneCursor(cursor *Cursor) *Cursor {
	if cursor == nil {
		return nil
	}
	cloned := *cursor
	cloned.PendingSince = cloned.PendingSince.UTC()
	return &cloned
}

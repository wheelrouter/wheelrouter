package usageaudit

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"
)

type readerStub struct {
	page  FactPage
	err   error
	query Query
}

func (reader *readerStub) ListPending(_ context.Context, query Query) (FactPage, error) {
	reader.query = query
	return reader.page, reader.err
}

func TestServiceClassifiesBoundedPendingPageAndAggregatesActions(t *testing.T) {
	now := time.Unix(1_800_000_000, 0).UTC()
	facts := []PendingFact{
		{RequestID: "request_old", Model: "vendor/model-a", ReservedMicroUSD: 500, PendingSince: now.Add(-2 * time.Hour)},
		{RequestID: "request_new", Model: "vendor/model-b", ReservedMicroUSD: 200, PendingSince: now.Add(-5 * time.Minute)},
	}
	reader := &readerStub{page: FactPage{Facts: facts, Next: &Cursor{PendingSince: facts[1].PendingSince, RequestID: facts[1].RequestID}}}
	service, err := NewService(reader, 30*time.Minute, func() time.Time { return now })
	if err != nil {
		t.Fatal(err)
	}
	page, err := service.List(context.Background(), Query{Limit: 2})
	if err != nil || len(page.Entries) != 2 || page.Entries[0].Action != ActionManualReview || page.Entries[1].Action != ActionWait {
		t.Fatalf("page=%#v err=%v", page, err)
	}
	if page.Summary != (Summary{Total: 2, Wait: 1, ManualReview: 1}) || page.Entries[0].AgeSeconds != int64((2*time.Hour)/time.Second) {
		t.Fatalf("summary=%#v entries=%#v", page.Summary, page.Entries)
	}
	encoded, err := json.Marshal(page)
	if err != nil {
		t.Fatal(err)
	}
	for _, forbidden := range []string{"subject", "key", "provider", "receipt", "payload", "error"} {
		if strings.Contains(strings.ToLower(string(encoded)), forbidden) {
			t.Fatalf("safe audit page leaked %q: %s", forbidden, encoded)
		}
	}
}

func TestServiceFailsClosedForInvalidQueriesRepositoryErrorsAndUnsafeFacts(t *testing.T) {
	now := time.Unix(1_800_000_000, 0).UTC()
	for _, query := range []Query{
		{}, {Limit: MaximumPageLimit + 1}, {Limit: 1, After: &Cursor{}},
	} {
		reader := &readerStub{}
		service, _ := NewService(reader, time.Minute, func() time.Time { return now })
		if _, err := service.List(context.Background(), query); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("query=%#v err=%v", query, err)
		}
	}
	tests := []FactPage{
		{},
		{Facts: []PendingFact{{RequestID: "request_future", Model: "vendor/model", ReservedMicroUSD: 1, PendingSince: now.Add(time.Second)}}},
		{Facts: []PendingFact{{RequestID: "request_negative", Model: "vendor/model", ReservedMicroUSD: -1, PendingSince: now.Add(-time.Second)}}},
		{Facts: []PendingFact{
			{RequestID: "request_new", Model: "vendor/model", ReservedMicroUSD: 1, PendingSince: now.Add(-time.Minute)},
			{RequestID: "request_old", Model: "vendor/model", ReservedMicroUSD: 1, PendingSince: now.Add(-time.Hour)},
		}},
	}
	for index, facts := range tests {
		service, _ := NewService(&readerStub{page: facts}, time.Minute, func() time.Time { return now })
		if _, err := service.List(context.Background(), Query{Limit: 2}); !errors.Is(err, ErrUnavailable) {
			t.Fatalf("unsafe facts %d err=%v", index, err)
		}
	}
	service, _ := NewService(&readerStub{err: errors.New("postgres://secret")}, time.Minute, func() time.Time { return now })
	if _, err := service.List(context.Background(), Query{Limit: 1}); !errors.Is(err, ErrUnavailable) || strings.Contains(err.Error(), "secret") {
		t.Fatalf("repository error=%v", err)
	}
}

func TestServiceRejectsInvalidConfiguration(t *testing.T) {
	reader := &readerStub{}
	for index, constructor := range []func() (*Service, error){
		func() (*Service, error) { return NewService(nil, time.Minute, time.Now) },
		func() (*Service, error) { return NewService(reader, 0, time.Now) },
		func() (*Service, error) { return NewService(reader, time.Minute, nil) },
	} {
		if service, err := constructor(); service != nil || !errors.Is(err, ErrInvalidConfiguration) {
			t.Fatalf("case=%d service=%#v err=%v", index, service, err)
		}
	}
}

package persistence

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

func openFakeSubjectRepository(t *testing.T, state *fakeDatabaseState) *PostgresSubjectRepository {
	t.Helper()
	name := fmt.Sprintf("candidate-subject-fake-%d", fakeDriverSequence.Add(1))
	sql.Register(name, fakeDatabaseDriver{state: state})
	db, err := sql.Open(name, "")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	repository, err := NewPostgresSubjectRepository(db)
	if err != nil {
		t.Fatal(err)
	}
	return repository
}

func repositoryTestSubject(t *testing.T) identity.Subject {
	t.Helper()
	id, err := identity.ParseSubjectID("sub_22222222222222222222222222222222")
	if err != nil {
		t.Fatal(err)
	}
	return identity.Subject{
		ID: id, Status: identity.SubjectActive,
		CreatedAt: time.Date(2026, 9, 22, 3, 4, 5, 0, time.FixedZone("test", 8*60*60)),
	}
}

func subjectColumnNames() []string { return strings.Split(subjectColumns, ", ") }

func databaseRowForSubject(subject identity.Subject) []driver.Value {
	var disabledAt any
	if subject.DisabledAt != nil {
		disabledAt = *subject.DisabledAt
	}
	return []driver.Value{string(subject.ID), string(subject.Status), subject.CreatedAt, disabledAt}
}

func TestPostgresSubjectRepositoryCreateUsesOnlyCandidateSchema(t *testing.T) {
	state := &fakeDatabaseState{}
	repository := openFakeSubjectRepository(t, state)
	subject := repositoryTestSubject(t)

	if err := repository.CreateSubject(context.Background(), subject); err != nil {
		t.Fatal(err)
	}
	if len(state.calls) != 1 {
		t.Fatalf("calls = %d", len(state.calls))
	}
	call := state.calls[0]
	assertCandidateSubjectSQL(t, call.query)
	if !strings.HasPrefix(strings.TrimSpace(call.query), "INSERT INTO independent_candidate_identity.subjects") {
		t.Fatalf("unexpected insert: %s", call.query)
	}
	if len(call.args) != 4 || call.args[0].Value != string(subject.ID) || call.args[1].Value != string(identity.SubjectActive) {
		t.Fatalf("unexpected args: %#v", call.args)
	}
}

func TestPostgresSubjectRepositoryFindRoundTripsLifecycle(t *testing.T) {
	subject := repositoryTestSubject(t)
	disabledAt := subject.CreatedAt.Add(time.Hour)
	subject.Status = identity.SubjectDisabled
	subject.DisabledAt = &disabledAt
	row := databaseRowForSubject(subject)
	state := &fakeDatabaseState{columns: subjectColumnNames(), rows: [][]driver.Value{row}}
	repository := openFakeSubjectRepository(t, state)

	found, err := repository.FindSubjectByID(context.Background(), subject.ID)
	if err != nil {
		t.Fatal(err)
	}
	assertEquivalentSubject(t, found, subject)
	assertCandidateSubjectSQL(t, state.calls[0].query)
}

func TestPostgresSubjectRepositoryDisableIsAtomicAndIdempotent(t *testing.T) {
	subject := repositoryTestSubject(t)
	firstDisabledAt := subject.CreatedAt.Add(time.Minute)
	subject.Status = identity.SubjectDisabled
	subject.DisabledAt = &firstDisabledAt
	row := databaseRowForSubject(subject)
	state := &fakeDatabaseState{columns: subjectColumnNames(), rows: [][]driver.Value{row}}
	repository := openFakeSubjectRepository(t, state)

	first, err := repository.DisableSubjectByID(context.Background(), subject.ID, firstDisabledAt)
	if err != nil {
		t.Fatal(err)
	}
	retry, err := repository.DisableSubjectByID(context.Background(), subject.ID, firstDisabledAt.Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	assertEquivalentSubject(t, first, subject)
	assertEquivalentSubject(t, retry, subject)
	if len(state.calls) != 2 {
		t.Fatalf("calls = %d", len(state.calls))
	}
	for _, call := range state.calls {
		assertCandidateSubjectSQL(t, call.query)
		for _, fragment := range []string{
			"disabled_at = CASE WHEN status = 'active' THEN $2 ELSE disabled_at END",
			"version = CASE WHEN status = 'active' THEN version + 1 ELSE version END",
			"status IN ('active', 'disabled')",
			"$2 >= created_at",
		} {
			if !strings.Contains(call.query, fragment) {
				t.Fatalf("disable is not atomic/idempotent (%q): %s", fragment, call.query)
			}
		}
	}
}

func TestPostgresSubjectRepositoryMapsAbsenceAndFailuresSafely(t *testing.T) {
	subject := repositoryTestSubject(t)
	empty := &fakeDatabaseState{columns: subjectColumnNames()}
	repository := openFakeSubjectRepository(t, empty)
	if _, err := repository.FindSubjectByID(context.Background(), subject.ID); err != identity.ErrRepositoryNotFound {
		t.Fatalf("find error = %v", err)
	}
	if _, err := repository.DisableSubjectByID(context.Background(), subject.ID, subject.CreatedAt.Add(time.Minute)); err != identity.ErrRepositoryNotFound {
		t.Fatalf("disable error = %v", err)
	}

	failure := &fakeDatabaseState{queryError: fmt.Errorf("secret database detail")}
	repository = openFakeSubjectRepository(t, failure)
	if _, err := repository.FindSubjectByID(context.Background(), subject.ID); err != ErrRepositoryUnavailable {
		t.Fatalf("failure error = %v", err)
	}
	if strings.Contains(ErrRepositoryUnavailable.Error(), "database") {
		t.Fatal("safe error exposes backend detail")
	}
}

func TestPostgresSubjectRepositoryRejectsInvalidInputAndCorruptRows(t *testing.T) {
	state := &fakeDatabaseState{}
	repository := openFakeSubjectRepository(t, state)
	if err := repository.CreateSubject(context.Background(), identity.Subject{}); err != identity.ErrInvalid {
		t.Fatalf("create error = %v", err)
	}
	subject := repositoryTestSubject(t)
	if _, err := repository.DisableSubjectByID(context.Background(), subject.ID, time.Time{}); err != identity.ErrInvalid {
		t.Fatalf("disable error = %v", err)
	}
	if len(state.calls) != 0 {
		t.Fatal("invalid input reached the database")
	}

	corrupt := &fakeDatabaseState{
		columns: subjectColumnNames(),
		rows:    [][]driver.Value{{string(subject.ID), "disabled", subject.CreatedAt, nil}},
	}
	repository = openFakeSubjectRepository(t, corrupt)
	if _, err := repository.FindSubjectByID(context.Background(), subject.ID); err != ErrRepositoryUnavailable {
		t.Fatalf("corrupt row error = %v", err)
	}
}

func assertEquivalentSubject(t *testing.T, actual, expected identity.Subject) {
	t.Helper()
	if actual.ID != expected.ID || actual.Status != expected.Status || !actual.CreatedAt.Equal(expected.CreatedAt.UTC()) {
		t.Fatalf("subject mismatch: %#v != %#v", actual, expected)
	}
	if (actual.DisabledAt == nil) != (expected.DisabledAt == nil) {
		t.Fatalf("disabled_at mismatch: %#v != %#v", actual.DisabledAt, expected.DisabledAt)
	}
	if actual.DisabledAt != nil && !actual.DisabledAt.Equal(expected.DisabledAt.UTC()) {
		t.Fatalf("disabled_at mismatch: %v != %v", actual.DisabledAt, expected.DisabledAt)
	}
}

func assertCandidateSubjectSQL(t *testing.T, query string) {
	t.Helper()
	lower := strings.ToLower(query)
	for _, forbidden := range []string{" public.", " auth.", " wheelrouter.", " sub2api.", " subjects "} {
		if strings.Contains(lower, forbidden) {
			t.Fatalf("query crossed persistence boundary with %q: %s", forbidden, query)
		}
	}
	if !strings.Contains(lower, "independent_candidate_identity.subjects") {
		t.Fatalf("query is not candidate-schema qualified: %s", query)
	}
}

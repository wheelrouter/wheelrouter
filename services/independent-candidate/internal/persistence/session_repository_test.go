package persistence

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"database/sql/driver"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

func openFakeSessionRepository(t *testing.T, state *fakeDatabaseState) *PostgresSessionRepository {
	t.Helper()
	name := fmt.Sprintf("candidate-session-fake-%d", fakeDriverSequence.Add(1))
	sql.Register(name, fakeDatabaseDriver{state: state})
	db, err := sql.Open(name, "")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	repository, err := newPostgresSessionRepository(db, func(context.Context) (sessionCreationTransaction, error) {
		return &fakeSessionCreationTransaction{state: state}, nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return repository
}

type fakeSessionCreationTransaction struct{ state *fakeDatabaseState }

func (transaction *fakeSessionCreationTransaction) QueryRowContext(_ context.Context, query string, args ...any) rowScanner {
	transaction.state.mu.Lock()
	defer transaction.state.mu.Unlock()
	transaction.state.calls = append(transaction.state.calls, databaseCall{query: query, args: namedValues(args)})
	if transaction.state.queryError != nil {
		return fakeSessionCreationRow{err: transaction.state.queryError}
	}
	if strings.Contains(query, "FROM independent_candidate_identity.subjects") {
		if transaction.state.sessionSubjectMissing {
			return fakeSessionCreationRow{err: sql.ErrNoRows}
		}
		return fakeSessionCreationRow{values: []any{args[0]}}
	}
	return fakeSessionCreationRow{values: []any{transaction.state.activeSessionCount}}
}

func (transaction *fakeSessionCreationTransaction) ExecContext(_ context.Context, query string, args ...any) (sql.Result, error) {
	transaction.state.mu.Lock()
	defer transaction.state.mu.Unlock()
	transaction.state.calls = append(transaction.state.calls, databaseCall{query: query, args: namedValues(args)})
	if transaction.state.execError != nil {
		return nil, transaction.state.execError
	}
	rows := int64(1)
	if transaction.state.resultRowsAffected != nil {
		rows = *transaction.state.resultRowsAffected
	}
	return driver.RowsAffected(rows), nil
}

func (transaction *fakeSessionCreationTransaction) Commit() error {
	transaction.state.mu.Lock()
	defer transaction.state.mu.Unlock()
	transaction.state.sessionCommits++
	return nil
}

func (transaction *fakeSessionCreationTransaction) Rollback() error {
	transaction.state.mu.Lock()
	defer transaction.state.mu.Unlock()
	transaction.state.sessionRollbacks++
	return nil
}

type fakeSessionCreationRow struct {
	values []any
	err    error
}

func (row fakeSessionCreationRow) Scan(destinations ...any) error {
	if row.err != nil {
		return row.err
	}
	if len(destinations) != len(row.values) {
		return errors.New("unexpected scan arity")
	}
	for index, destination := range destinations {
		switch typed := destination.(type) {
		case *string:
			value, ok := row.values[index].(string)
			if !ok {
				return errors.New("unexpected string scan value")
			}
			*typed = value
		case *int:
			value, ok := row.values[index].(int)
			if !ok {
				return errors.New("unexpected integer scan value")
			}
			*typed = value
		default:
			return errors.New("unsupported scan destination")
		}
	}
	return nil
}

func namedValues(values []any) []driver.NamedValue {
	result := make([]driver.NamedValue, len(values))
	for index, value := range values {
		result[index] = driver.NamedValue{Ordinal: index + 1, Value: value}
	}
	return cloneNamedValues(result)
}

func repositoryTestSession(t *testing.T) identity.Session {
	t.Helper()
	id, err := identity.ParseSessionID("ses_33333333333333333333333333333333")
	if err != nil {
		t.Fatal(err)
	}
	subjectID, err := identity.ParseSubjectID("sub_22222222222222222222222222222222")
	if err != nil {
		t.Fatal(err)
	}
	createdAt := time.Date(2026, 9, 22, 4, 5, 6, 0, time.UTC)
	return identity.Session{
		ID: id, SubjectID: subjectID, Prefix: "wrs_ses_33333333",
		TokenDigest: sha256.Sum256([]byte("opaque-session-token")), Status: identity.SessionActive,
		CreatedAt: createdAt, ExpiresAt: createdAt.Add(24 * time.Hour),
	}
}

func sessionColumnNames() []string { return strings.Split(sessionColumns, ", ") }

func databaseRowForSession(session identity.Session) []driver.Value {
	var revokedAt any
	if session.RevokedAt != nil {
		revokedAt = *session.RevokedAt
	}
	return []driver.Value{
		string(session.ID), string(session.SubjectID), session.Prefix, session.TokenDigest[:], string(session.Status),
		session.CreatedAt, session.ExpiresAt, revokedAt,
	}
}

func TestPostgresSessionRepositoryCreatePersistsDigestAndRequiresActiveSubject(t *testing.T) {
	state := &fakeDatabaseState{}
	repository := openFakeSessionRepository(t, state)
	session := repositoryTestSession(t)
	if err := repository.Create(context.Background(), session); err != nil {
		t.Fatal(err)
	}
	if len(state.calls) != 3 || state.sessionCommits != 1 || state.sessionRollbacks != 1 {
		t.Fatalf("create transaction lifecycle: calls=%d commits=%d rollbacks=%d", len(state.calls), state.sessionCommits, state.sessionRollbacks)
	}
	for _, required := range []struct {
		index    int
		fragment string
	}{
		{0, "FROM independent_candidate_identity.subjects"},
		{0, "FOR UPDATE"},
		{1, "SELECT count(*)"},
		{1, "expires_at > CURRENT_TIMESTAMP"},
		{2, "INSERT INTO independent_candidate_identity.sessions"},
	} {
		if !strings.Contains(state.calls[required.index].query, required.fragment) {
			t.Fatalf("create call %d missing %q: %s", required.index, required.fragment, state.calls[required.index].query)
		}
	}
	call := state.calls[2]
	assertCandidateSessionSQL(t, call.query)
	if len(call.args) != 8 {
		t.Fatalf("args = %d", len(call.args))
	}
	digest, ok := call.args[3].Value.([]byte)
	if !ok || len(digest) != sha256.Size || string(digest) != string(session.TokenDigest[:]) {
		t.Fatalf("unexpected digest: %#v", call.args[3].Value)
	}
	for _, argument := range call.args {
		if value, ok := argument.Value.(string); ok && strings.Contains(value, "opaque-session-token") {
			t.Fatal("plaintext session token reached persistence")
		}
	}

	repository = openFakeSessionRepository(t, &fakeDatabaseState{sessionSubjectMissing: true})
	if err := repository.Create(context.Background(), session); !errors.Is(err, identity.ErrRepositoryNotFound) {
		t.Fatalf("inactive subject create error = %v", err)
	}
}

func TestPostgresSessionRepositoryCreateRejectsAtAtomicSubjectLimit(t *testing.T) {
	state := &fakeDatabaseState{activeSessionCount: maxActiveSessionsPerSubject}
	repository := openFakeSessionRepository(t, state)
	if err := repository.Create(context.Background(), repositoryTestSession(t)); !errors.Is(err, identity.ErrSessionLimitReached) {
		t.Fatalf("limit error = %v", err)
	}
	if len(state.calls) != 2 || state.sessionCommits != 0 || state.sessionRollbacks != 1 {
		t.Fatalf("limited create mutated state: calls=%d commits=%d rollbacks=%d", len(state.calls), state.sessionCommits, state.sessionRollbacks)
	}
	if !strings.Contains(state.calls[0].query, "FOR UPDATE") || !strings.Contains(state.calls[1].query, "status = 'active'") {
		t.Fatalf("limit is not protected by subject lock and active count: %#v", state.calls)
	}
}

func TestPostgresSessionRepositoryAuthenticationRequiresActiveSubjectAndSession(t *testing.T) {
	session := repositoryTestSession(t)
	state := &fakeDatabaseState{columns: sessionColumnNames(), rows: [][]driver.Value{databaseRowForSession(session)}}
	repository := openFakeSessionRepository(t, state)
	found, err := repository.FindActiveByTokenDigest(context.Background(), session.TokenDigest, session.CreatedAt)
	if err != nil || found.ID != session.ID || found.SubjectID != session.SubjectID {
		t.Fatalf("find = %#v, %v", found, err)
	}
	query := state.calls[0].query
	for _, required := range []string{
		"session.token_digest = $1", "session.status = 'active'", "session.revoked_at IS NULL",
		"session.expires_at > $2", "subject.status = 'active'", "subject.disabled_at IS NULL",
	} {
		if !strings.Contains(query, required) {
			t.Fatalf("authentication query missing %q: %s", required, query)
		}
	}
}

func TestPostgresSessionRepositorySingleRevokeIsAtomicAndIdempotent(t *testing.T) {
	session := repositoryTestSession(t)
	firstRevokedAt := session.CreatedAt.Add(time.Hour)
	session.Status = identity.SessionRevoked
	session.RevokedAt = &firstRevokedAt
	state := &fakeDatabaseState{columns: sessionColumnNames(), rows: [][]driver.Value{databaseRowForSession(session)}}
	repository := openFakeSessionRepository(t, state)
	got, err := repository.RevokeBySubjectAndID(context.Background(), session.SubjectID, session.ID, firstRevokedAt.Add(time.Hour))
	if err != nil || got.RevokedAt == nil || !got.RevokedAt.Equal(firstRevokedAt) {
		t.Fatalf("revoke = %#v, %v", got, err)
	}
	query := state.calls[0].query
	for _, required := range []string{
		"UPDATE independent_candidate_identity.sessions", "WHERE subject_id = $1 AND id = $2",
		"CASE WHEN status = 'active' THEN $3 ELSE revoked_at END",
		"CASE WHEN status = 'active' THEN version + 1 ELSE version END", "RETURNING " + sessionColumns,
	} {
		if !strings.Contains(query, required) {
			t.Fatalf("single revoke missing %q: %s", required, query)
		}
	}
}

func TestPostgresSessionRepositorySubjectRevokeAllIsOneScopedStatement(t *testing.T) {
	session := repositoryTestSession(t)
	state := &fakeDatabaseState{}
	repository := openFakeSessionRepository(t, state)
	if err := repository.RevokeAllBySubject(context.Background(), session.SubjectID, session.CreatedAt.Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if len(state.calls) != 1 {
		t.Fatalf("calls = %d", len(state.calls))
	}
	query := state.calls[0].query
	for _, required := range []string{
		"UPDATE independent_candidate_identity.sessions", "WHERE subject_id = $1", "AND status = 'active'",
		"revoked_at = $2", "version = version + 1",
	} {
		if !strings.Contains(query, required) {
			t.Fatalf("revoke all missing %q: %s", required, query)
		}
	}
}

func TestPostgresSessionRepositoryErrorsAreStableAndMalformedRowsFailClosed(t *testing.T) {
	session := repositoryTestSession(t)
	secretFailure := errors.New("postgres://private:password@secret-host/db")
	failing := openFakeSessionRepository(t, &fakeDatabaseState{execError: secretFailure, queryError: secretFailure})
	operations := []func() error{
		func() error { return failing.Create(context.Background(), session) },
		func() error {
			_, err := failing.FindActiveByTokenDigest(context.Background(), session.TokenDigest, session.CreatedAt)
			return err
		},
		func() error {
			_, err := failing.RevokeBySubjectAndID(context.Background(), session.SubjectID, session.ID, session.CreatedAt)
			return err
		},
		func() error {
			return failing.RevokeAllBySubject(context.Background(), session.SubjectID, session.CreatedAt)
		},
	}
	for index, operation := range operations {
		err := operation()
		if !errors.Is(err, ErrRepositoryUnavailable) || strings.Contains(err.Error(), "password") || strings.Contains(err.Error(), "secret-host") {
			t.Fatalf("operation %d leaked error: %v", index, err)
		}
	}

	bad := databaseRowForSession(session)
	bad[3] = []byte("short")
	repository := openFakeSessionRepository(t, &fakeDatabaseState{columns: sessionColumnNames(), rows: [][]driver.Value{bad}})
	if _, err := repository.FindActiveByTokenDigest(context.Background(), session.TokenDigest, session.CreatedAt); !errors.Is(err, ErrRepositoryUnavailable) {
		t.Fatalf("malformed row error = %v", err)
	}
}

func TestPostgresSessionRepositoryRequiresDatabase(t *testing.T) {
	if _, err := NewPostgresSessionRepository(nil); !errors.Is(err, identity.ErrInvalid) {
		t.Fatalf("nil database error = %v", err)
	}
}

func assertCandidateSessionSQL(t *testing.T, query string) {
	t.Helper()
	lower := strings.ToLower(query)
	for _, forbidden := range []string{" public.", " auth.", " wheelrouter.", " sub2api."} {
		if strings.Contains(lower, forbidden) {
			t.Fatalf("query crossed persistence boundary with %q: %s", forbidden, query)
		}
	}
	if !strings.Contains(lower, "independent_candidate_identity.sessions") {
		t.Fatalf("query is not candidate-schema qualified: %s", query)
	}
}

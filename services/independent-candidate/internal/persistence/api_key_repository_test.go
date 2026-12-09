package persistence

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"errors"
	"fmt"
	"io"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

var fakeDriverSequence atomic.Uint64

type databaseCall struct {
	query string
	args  []driver.NamedValue
}

type fakeDatabaseState struct {
	mu                    sync.Mutex
	calls                 []databaseCall
	execError             error
	queryError            error
	resultRowsAffected    *int64
	columns               []string
	rows                  [][]driver.Value
	sessionSubjectMissing bool
	activeSessionCount    int
	sessionCommits        int
	sessionRollbacks      int
}

type fakeDatabaseDriver struct{ state *fakeDatabaseState }
type fakeDatabaseConnection struct{ state *fakeDatabaseState }
type fakeRows struct {
	columns []string
	rows    [][]driver.Value
	index   int
}

func (driverInstance fakeDatabaseDriver) Open(string) (driver.Conn, error) {
	return &fakeDatabaseConnection{state: driverInstance.state}, nil
}

func (connection *fakeDatabaseConnection) Prepare(string) (driver.Stmt, error) {
	return nil, errors.New("prepare is not supported")
}

func (connection *fakeDatabaseConnection) Close() error { return nil }
func (connection *fakeDatabaseConnection) Begin() (driver.Tx, error) {
	return nil, errors.New("transactions are not supported")
}

func (connection *fakeDatabaseConnection) ExecContext(_ context.Context, query string, args []driver.NamedValue) (driver.Result, error) {
	connection.state.mu.Lock()
	defer connection.state.mu.Unlock()
	connection.state.calls = append(connection.state.calls, databaseCall{query: query, args: cloneNamedValues(args)})
	if connection.state.execError != nil {
		return nil, connection.state.execError
	}
	rowsAffected := int64(1)
	if connection.state.resultRowsAffected != nil {
		rowsAffected = *connection.state.resultRowsAffected
	}
	return driver.RowsAffected(rowsAffected), nil
}

func (connection *fakeDatabaseConnection) QueryContext(_ context.Context, query string, args []driver.NamedValue) (driver.Rows, error) {
	connection.state.mu.Lock()
	defer connection.state.mu.Unlock()
	connection.state.calls = append(connection.state.calls, databaseCall{query: query, args: cloneNamedValues(args)})
	if connection.state.queryError != nil {
		return nil, connection.state.queryError
	}
	rows := make([][]driver.Value, len(connection.state.rows))
	for index := range connection.state.rows {
		rows[index] = append([]driver.Value(nil), connection.state.rows[index]...)
	}
	return &fakeRows{columns: append([]string(nil), connection.state.columns...), rows: rows}, nil
}

func (rows *fakeRows) Columns() []string { return rows.columns }
func (rows *fakeRows) Close() error      { return nil }
func (rows *fakeRows) Next(destination []driver.Value) error {
	if rows.index >= len(rows.rows) {
		return io.EOF
	}
	copy(destination, rows.rows[rows.index])
	rows.index++
	return nil
}

func cloneNamedValues(values []driver.NamedValue) []driver.NamedValue {
	cloned := append([]driver.NamedValue(nil), values...)
	for index, value := range cloned {
		if bytes, ok := value.Value.([]byte); ok {
			cloned[index].Value = append([]byte(nil), bytes...)
		}
	}
	return cloned
}

func openFakeRepository(t *testing.T, state *fakeDatabaseState) *PostgresAPIKeyRepository {
	t.Helper()
	name := fmt.Sprintf("candidate-identity-fake-%d", fakeDriverSequence.Add(1))
	sql.Register(name, fakeDatabaseDriver{state: state})
	db, err := sql.Open(name, "")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	repository, err := NewPostgresAPIKeyRepository(db)
	if err != nil {
		t.Fatal(err)
	}
	return repository
}

func repositoryTestKey(t *testing.T) identity.APIKey {
	t.Helper()
	keyID, err := identity.ParseKeyID("key_11111111111111111111111111111111")
	if err != nil {
		t.Fatal(err)
	}
	subjectID, err := identity.ParseSubjectID("sub_22222222222222222222222222222222")
	if err != nil {
		t.Fatal(err)
	}
	scope, err := identity.ParseScope("inference:chat")
	if err != nil {
		t.Fatal(err)
	}
	maximum := int64(2500)
	key := identity.APIKey{
		ID: keyID, SubjectID: subjectID, Prefix: "wrr_key_11111111",
		Status: identity.KeyActive,
		Policy: identity.AccessPolicy{
			Scopes: identity.ScopeGrant{Values: []identity.Scope{scope}},
			Restrictions: &identity.Restrictions{
				MaxRequestCostMicroUSD: &maximum,
				ModelAllowlist:         &identity.ModelAllowlist{Values: []string{"openai/test"}},
			},
		},
		CreatedAt: time.Date(2026, 9, 22, 3, 4, 5, 0, time.FixedZone("test", 8*60*60)),
	}
	for index := range key.SecretHash {
		key.SecretHash[index] = byte(index + 1)
	}
	return key
}

func databaseRowForKey(key identity.APIKey) []driver.Value {
	scopes, restrictions, _ := encodePolicy(key.Policy)
	var revokedAt any
	if key.RevokedAt != nil {
		revokedAt = *key.RevokedAt
	}
	return []driver.Value{
		string(key.ID), string(key.SubjectID), key.Prefix, key.SecretHash[:], string(key.Status),
		key.Policy.Scopes.All, scopes, restrictions, key.CreatedAt, revokedAt,
	}
}

func apiKeyColumnNames() []string {
	return strings.Split(apiKeyColumns, ", ")
}

func TestPostgresRepositoryCreatePersistsDigestAndPolicyOnly(t *testing.T) {
	state := &fakeDatabaseState{}
	repository := openFakeRepository(t, state)
	key := repositoryTestKey(t)
	if err := repository.Create(context.Background(), key); err != nil {
		t.Fatal(err)
	}
	if len(state.calls) != 1 {
		t.Fatalf("calls = %d", len(state.calls))
	}
	call := state.calls[0]
	assertCandidateOnlySQL(t, call.query)
	if !strings.HasPrefix(strings.TrimSpace(call.query), "INSERT INTO independent_candidate_identity.api_keys") {
		t.Fatalf("unexpected insert: %s", call.query)
	}
	for _, required := range []string{
		"FROM independent_candidate_identity.subjects AS subject",
		"subject.id = $2",
		"subject.status = 'active'",
		"subject.disabled_at IS NULL",
	} {
		if !strings.Contains(call.query, required) {
			t.Fatalf("create does not require an active subject (%q): %s", required, call.query)
		}
	}
	if len(call.args) != 10 {
		t.Fatalf("args = %d", len(call.args))
	}
	digest, ok := call.args[3].Value.([]byte)
	if !ok || len(digest) != 32 || string(digest) != string(key.SecretHash[:]) {
		t.Fatal("create must persist the exact 32-byte digest")
	}
	for _, argument := range call.args {
		if text, ok := argument.Value.(string); ok && strings.HasPrefix(text, "wrr_key_") && text != key.Prefix {
			t.Fatal("create persisted reusable credential material")
		}
	}
	if string(call.args[6].Value.([]byte)) != `["inference:chat"]` {
		t.Fatalf("scopes = %s", call.args[6].Value)
	}
	restrictions := string(call.args[7].Value.([]byte))
	if !strings.Contains(restrictions, `"max_request_cost_micro_usd":2500`) || !strings.Contains(restrictions, `"model_allowlist":["openai/test"]`) {
		t.Fatalf("restrictions = %s", restrictions)
	}
}

func TestPostgresRepositoryOwnerScopedQueriesAndPolicyRoundTrip(t *testing.T) {
	key := repositoryTestKey(t)
	state := &fakeDatabaseState{columns: apiKeyColumnNames(), rows: [][]driver.Value{databaseRowForKey(key)}}
	repository := openFakeRepository(t, state)

	listed, err := repository.ListBySubject(context.Background(), key.SubjectID)
	if err != nil || len(listed) != 1 {
		t.Fatalf("list = %#v, %v", listed, err)
	}
	assertEquivalentKey(t, listed[0], key)
	found, err := repository.FindBySubjectAndID(context.Background(), key.SubjectID, key.ID)
	if err != nil {
		t.Fatal(err)
	}
	assertEquivalentKey(t, found, key)

	if len(state.calls) != 2 {
		t.Fatalf("calls = %d", len(state.calls))
	}
	for _, call := range state.calls {
		assertCandidateOnlySQL(t, call.query)
		if !strings.Contains(call.query, "subject_id = $1") {
			t.Fatalf("owner query is not subject scoped: %s", call.query)
		}
	}
	if !strings.Contains(state.calls[1].query, "api_key.id = $2") || len(state.calls[1].args) != 2 {
		t.Fatalf("owner key lookup is not owner-and-key scoped: %#v", state.calls[1])
	}
	if !strings.Contains(state.calls[1].query, "subject.status = 'active'") || !strings.Contains(state.calls[1].query, "subject.disabled_at IS NULL") {
		t.Fatalf("authorization lookup does not require an active subject: %s", state.calls[1].query)
	}
}

func TestPostgresRepositoryFindByIDSupportsCredentialAuthentication(t *testing.T) {
	key := repositoryTestKey(t)
	state := &fakeDatabaseState{columns: apiKeyColumnNames(), rows: [][]driver.Value{databaseRowForKey(key)}}
	repository := openFakeRepository(t, state)
	found, err := repository.FindByID(context.Background(), key.ID)
	if err != nil {
		t.Fatal(err)
	}
	assertEquivalentKey(t, found, key)
	call := state.calls[0]
	assertCandidateOnlySQL(t, call.query)
	if !strings.Contains(call.query, "WHERE api_key.id = $1") || !strings.Contains(call.query, "subject.status = 'active'") ||
		!strings.Contains(call.query, "subject.disabled_at IS NULL") || len(call.args) != 1 || call.args[0].Value != string(key.ID) {
		t.Fatalf("unexpected credential lookup: %#v", call)
	}
}

func TestPostgresRepositoryRejectsCreateWhenSubjectIsNotActive(t *testing.T) {
	zero := int64(0)
	state := &fakeDatabaseState{resultRowsAffected: &zero}
	repository := openFakeRepository(t, state)
	if err := repository.Create(context.Background(), repositoryTestKey(t)); !errors.Is(err, identity.ErrRepositoryNotFound) {
		t.Fatalf("inactive subject create error = %v", err)
	}
	if len(state.calls) != 1 {
		t.Fatalf("create statements = %d", len(state.calls))
	}
}

func TestPostgresRepositoryRevokeIsOneAtomicIdempotentStatement(t *testing.T) {
	key := repositoryTestKey(t)
	revokedAt := time.Date(2026, 9, 22, 8, 9, 10, 0, time.UTC)
	key.Status = identity.KeyRevoked
	key.RevokedAt = &revokedAt
	state := &fakeDatabaseState{columns: apiKeyColumnNames(), rows: [][]driver.Value{databaseRowForKey(key)}}
	repository := openFakeRepository(t, state)

	result, err := repository.RevokeBySubjectAndID(context.Background(), key.SubjectID, key.ID, revokedAt.Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	if result.RevokedAt == nil || !result.RevokedAt.Equal(revokedAt) {
		t.Fatalf("revoke did not preserve stored timestamp: %#v", result.RevokedAt)
	}
	if len(state.calls) != 1 {
		t.Fatalf("revoke used %d statements", len(state.calls))
	}
	query := state.calls[0].query
	assertCandidateOnlySQL(t, query)
	for _, required := range []string{
		"UPDATE independent_candidate_identity.api_keys",
		"WHERE subject_id = $1 AND id = $2",
		"CASE WHEN status = 'active' THEN $3 ELSE revoked_at END",
		"CASE WHEN status = 'active' THEN version + 1 ELSE version END",
		"RETURNING " + apiKeyColumns,
	} {
		if !strings.Contains(query, required) {
			t.Fatalf("atomic revoke is missing %q: %s", required, query)
		}
	}
}

func TestPostgresRepositoryMapsAbsenceAndDatabaseErrorsWithoutLeakage(t *testing.T) {
	key := repositoryTestKey(t)
	empty := &fakeDatabaseState{columns: apiKeyColumnNames()}
	repository := openFakeRepository(t, empty)
	if _, err := repository.FindByID(context.Background(), key.ID); !errors.Is(err, identity.ErrRepositoryNotFound) {
		t.Fatalf("not found error = %v", err)
	}

	secretFailure := errors.New("postgres://user:secret@private-host/database")
	failing := &fakeDatabaseState{execError: secretFailure, queryError: secretFailure}
	repository = openFakeRepository(t, failing)
	operations := []func() error{
		func() error { return repository.Create(context.Background(), key) },
		func() error { _, err := repository.ListBySubject(context.Background(), key.SubjectID); return err },
		func() error { _, err := repository.FindByID(context.Background(), key.ID); return err },
		func() error {
			_, err := repository.FindBySubjectAndID(context.Background(), key.SubjectID, key.ID)
			return err
		},
		func() error {
			_, err := repository.RevokeBySubjectAndID(context.Background(), key.SubjectID, key.ID, time.Now())
			return err
		},
	}
	for index, operation := range operations {
		err := operation()
		if !errors.Is(err, ErrRepositoryUnavailable) || strings.Contains(err.Error(), "secret") || strings.Contains(err.Error(), "private-host") {
			t.Fatalf("operation %d leaked error: %v", index, err)
		}
	}
}

func TestPostgresRepositoryRejectsMalformedPersistedDigestAndPolicy(t *testing.T) {
	key := repositoryTestKey(t)
	badDigest := databaseRowForKey(key)
	badDigest[3] = []byte("not-a-digest")
	badPolicy := databaseRowForKey(key)
	badPolicy[6] = []byte(`{"unexpected":true}`)

	for name, row := range map[string][]driver.Value{"digest": badDigest, "policy": badPolicy} {
		t.Run(name, func(t *testing.T) {
			state := &fakeDatabaseState{columns: apiKeyColumnNames(), rows: [][]driver.Value{row}}
			repository := openFakeRepository(t, state)
			if _, err := repository.FindByID(context.Background(), key.ID); !errors.Is(err, ErrRepositoryUnavailable) {
				t.Fatalf("error = %v", err)
			}
		})
	}
}

func TestPostgresRepositoryRequiresDatabaseHandle(t *testing.T) {
	if _, err := NewPostgresAPIKeyRepository(nil); !errors.Is(err, identity.ErrInvalid) {
		t.Fatalf("nil database error = %v", err)
	}
}

func assertCandidateOnlySQL(t *testing.T, query string) {
	t.Helper()
	lower := strings.ToLower(query)
	for _, forbidden := range []string{" public.", " auth.", " wheelrouter.", " sub2api.", " api_keys "} {
		if strings.Contains(lower, forbidden) {
			t.Fatalf("query crossed persistence boundary with %q: %s", forbidden, query)
		}
	}
	if !strings.Contains(lower, "independent_candidate_identity.api_keys") {
		t.Fatalf("query is not candidate-schema qualified: %s", query)
	}
}

func assertEquivalentKey(t *testing.T, actual, expected identity.APIKey) {
	t.Helper()
	if actual.ID != expected.ID || actual.SubjectID != expected.SubjectID || actual.Prefix != expected.Prefix ||
		actual.SecretHash != expected.SecretHash || actual.Status != expected.Status || !actual.CreatedAt.Equal(expected.CreatedAt) {
		t.Fatalf("key mismatch:\nactual: %#v\nexpected: %#v", actual, expected)
	}
	if len(actual.Policy.Scopes.Values) != 1 || actual.Policy.Scopes.Values[0] != expected.Policy.Scopes.Values[0] || actual.Policy.Restrictions == nil {
		t.Fatalf("policy mismatch: %#v", actual.Policy)
	}
	if actual.Policy.Restrictions.MaxRequestCostMicroUSD == nil || *actual.Policy.Restrictions.MaxRequestCostMicroUSD != 2500 ||
		actual.Policy.Restrictions.ModelAllowlist == nil || len(actual.Policy.Restrictions.ModelAllowlist.Values) != 1 ||
		actual.Policy.Restrictions.ModelAllowlist.Values[0] != "openai/test" {
		t.Fatalf("restrictions mismatch: %#v", actual.Policy.Restrictions)
	}
}

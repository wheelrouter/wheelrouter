package persistence

import (
	"context"
	"database/sql"
	"errors"
	"io/fs"
	"reflect"
	"strings"
	"testing"
	"testing/fstest"
)

func TestLoadEmbeddedMigrationsIsStableAndCandidateOnly(t *testing.T) {
	migrations, err := LoadEmbeddedMigrations()
	if err != nil {
		t.Fatalf("load embedded migrations: %v", err)
	}
	versions := make([]string, len(migrations))
	for index, migration := range migrations {
		versions[index] = migration.Version
		if len(migration.Checksum) != 64 {
			t.Fatalf("migration %q has invalid checksum length", migration.Version)
		}
		if strings.Contains(strings.ToUpper(migration.SQL), "BEGIN;") || strings.Contains(strings.ToUpper(migration.SQL), "COMMIT;") {
			t.Fatalf("migration %q retained an embedded transaction boundary", migration.Version)
		}
		if err := ValidateMigrationSQL(migration.SQL); err != nil {
			t.Fatalf("migration %q escaped candidate contract: %v", migration.Version, err)
		}
	}
	want := []string{"0001_identity", "0002_subject_lifecycle", "0003_account_registration", "0004_sessions", "0005_account_recovery", "0006_recovery_attempt_limits", "0007_usage_ledger", "0008_customer_credit_events", "0009_credit_reservations", "0010_usage_operator_recovery", "0011_payment_orders"}
	if !reflect.DeepEqual(versions, want) {
		t.Fatalf("versions = %v, want %v", versions, want)
	}
}

func TestLoadMigrationsRejectsInvalidNamesAndCrossBoundarySQL(t *testing.T) {
	tests := map[string]fstest.MapFS{
		"invalid filename":   {"shared.sql": &fstest.MapFile{Data: []byte("SELECT 1;")}},
		"shared schema":      {"0001_bad.sql": &fstest.MapFile{Data: []byte("CREATE TABLE public.users (id text);")}},
		"nested transaction": {"0001_bad.sql": &fstest.MapFile{Data: []byte("BEGIN; SELECT 1; COMMIT; SELECT 2;")}},
	}
	for name, source := range tests {
		t.Run(name, func(t *testing.T) {
			if _, err := loadMigrations(source); !errors.Is(err, ErrInvalidMigration) {
				t.Fatalf("error = %v, want ErrInvalidMigration", err)
			}
		})
	}
}

func TestMigrationRunnerAppliesPendingMigrationsInTransactions(t *testing.T) {
	connection := &fakeMigrationConnection{applied: map[string]string{}}
	runner := newMigrationRunner(fakeConnectionProvider{connection}, testMigrations())
	if err := runner.Run(context.Background()); err != nil {
		t.Fatalf("run migrations: %v", err)
	}
	if connection.lockCalls != 1 || connection.unlockCalls != 1 || !connection.closed {
		t.Fatalf("connection lifecycle lock=%d unlock=%d closed=%v", connection.lockCalls, connection.unlockCalls, connection.closed)
	}
	if got := connection.committedVersions; !reflect.DeepEqual(got, []string{"0001_identity", "0002_subject_lifecycle"}) {
		t.Fatalf("committed versions = %v", got)
	}
	if connection.transactions != 3 { // metadata plus one transaction per migration
		t.Fatalf("transactions = %d, want 3", connection.transactions)
	}
}

func TestMigrationRunnerSkipsAppliedChecksums(t *testing.T) {
	migrations := testMigrations()
	connection := &fakeMigrationConnection{applied: map[string]string{
		migrations[0].Version: migrations[0].Checksum,
		migrations[1].Version: migrations[1].Checksum,
	}}
	if err := newMigrationRunner(fakeConnectionProvider{connection}, migrations).Run(context.Background()); err != nil {
		t.Fatalf("run migrations: %v", err)
	}
	if len(connection.committedVersions) != 0 || connection.transactions != 1 {
		t.Fatalf("unexpected migration execution: versions=%v transactions=%d", connection.committedVersions, connection.transactions)
	}
}

func TestMigrationRunnerFailsClosedBeforePendingWorkOnDriftOrUnknownVersion(t *testing.T) {
	migrations := testMigrations()
	tests := map[string]struct {
		applied map[string]string
		want    error
	}{
		"drift":              {map[string]string{migrations[0].Version: strings.Repeat("0", 64)}, ErrMigrationDrift},
		"unknown":            {map[string]string{"9999_foreign": strings.Repeat("a", 64)}, ErrMigrationSetMismatch},
		"malformed checksum": {map[string]string{migrations[0].Version: strings.Repeat("z", 64)}, ErrMigrationSetMismatch},
	}
	for name, test := range tests {
		t.Run(name, func(t *testing.T) {
			connection := &fakeMigrationConnection{applied: test.applied}
			err := newMigrationRunner(fakeConnectionProvider{connection}, migrations).Run(context.Background())
			if !errors.Is(err, test.want) {
				t.Fatalf("error = %v, want %v", err, test.want)
			}
			if len(connection.committedVersions) != 0 {
				t.Fatalf("applied migrations after fail-closed check: %v", connection.committedVersions)
			}
			if connection.unlockCalls != 1 || !connection.closed {
				t.Fatal("runner did not release the advisory lock and connection")
			}
		})
	}
}

func TestMigrationRunnerRollsBackFailedMigrationAndDoesNotRecordIt(t *testing.T) {
	connection := &fakeMigrationConnection{applied: map[string]string{}, failMigration: "0002_subject_lifecycle"}
	err := newMigrationRunner(fakeConnectionProvider{connection}, testMigrations()).Run(context.Background())
	if !errors.Is(err, ErrMigrationUnavailable) {
		t.Fatalf("error = %v, want ErrMigrationUnavailable", err)
	}
	if !reflect.DeepEqual(connection.committedVersions, []string{"0001_identity"}) {
		t.Fatalf("committed versions = %v", connection.committedVersions)
	}
	if connection.rollbacks != 1 {
		t.Fatalf("rollbacks = %d, want 1", connection.rollbacks)
	}
	if _, recorded := connection.applied["0002_subject_lifecycle"]; recorded {
		t.Fatal("failed migration was recorded")
	}
}

func TestNewMigrationRunnerDoesNotOpenAConnection(t *testing.T) {
	db := &sql.DB{}
	runner, err := NewMigrationRunner(db)
	if err != nil || runner == nil {
		t.Fatalf("construct runner: runner=%v error=%v", runner, err)
	}
}

func TestMigrationRunnerCheckIsReadOnlyAndRequiresExactLedger(t *testing.T) {
	migrations := testMigrations()
	connection := &fakeMigrationConnection{applied: map[string]string{
		migrations[0].Version: migrations[0].Checksum,
		migrations[1].Version: migrations[1].Checksum,
	}}
	runner := newMigrationRunner(fakeConnectionProvider{connection}, migrations)
	if err := runner.Check(context.Background()); err != nil {
		t.Fatal(err)
	}
	if connection.transactions != 0 || connection.lockCalls != 0 || connection.unlockCalls != 0 || !connection.closed {
		t.Fatalf("check performed writes or leaked connection: %#v", connection)
	}

	connection = &fakeMigrationConnection{applied: map[string]string{migrations[0].Version: migrations[0].Checksum}}
	if err := newMigrationRunner(fakeConnectionProvider{connection}, migrations).Check(context.Background()); !errors.Is(err, ErrMigrationSetMismatch) {
		t.Fatalf("missing migration accepted: %v", err)
	}
}

func testMigrations() []Migration {
	return []Migration{
		{Version: "0001_identity", Checksum: strings.Repeat("1", 64), SQL: "SELECT 'one'"},
		{Version: "0002_subject_lifecycle", Checksum: strings.Repeat("2", 64), SQL: "SELECT 'two'"},
	}
}

type fakeConnectionProvider struct{ connection *fakeMigrationConnection }

func (provider fakeConnectionProvider) Connection(context.Context) (migrationConnection, error) {
	return provider.connection, nil
}

type fakeMigrationConnection struct {
	applied           map[string]string
	committedVersions []string
	failMigration     string
	transactions      int
	rollbacks         int
	lockCalls         int
	unlockCalls       int
	closed            bool
}

func (connection *fakeMigrationConnection) ExecContext(_ context.Context, query string, _ ...any) (sql.Result, error) {
	switch {
	case strings.Contains(query, "pg_advisory_lock"):
		connection.lockCalls++
	case strings.Contains(query, "pg_advisory_unlock"):
		connection.unlockCalls++
	}
	return fakeResult(1), nil
}

func (connection *fakeMigrationConnection) QueryContext(context.Context, string, ...any) (migrationRows, error) {
	versions := make([]string, 0, len(connection.applied))
	for version := range connection.applied {
		versions = append(versions, version)
	}
	sortStrings(versions)
	values := make([][2]string, len(versions))
	for index, version := range versions {
		values[index] = [2]string{version, connection.applied[version]}
	}
	return &fakeMigrationRows{values: values}, nil
}

func (connection *fakeMigrationConnection) BeginTx(context.Context, *sql.TxOptions) (migrationTransaction, error) {
	connection.transactions++
	return &fakeMigrationTransaction{connection: connection}, nil
}

func (connection *fakeMigrationConnection) Close() error { connection.closed = true; return nil }

type fakeMigrationTransaction struct {
	connection     *fakeMigrationConnection
	pendingVersion string
	pendingHash    string
	failed         bool
}

func (transaction *fakeMigrationTransaction) ExecContext(_ context.Context, query string, args ...any) (sql.Result, error) {
	if strings.Contains(query, "INSERT INTO independent_candidate_identity.schema_migrations") {
		transaction.pendingVersion = args[0].(string)
		transaction.pendingHash = args[1].(string)
		return fakeResult(1), nil
	}
	for _, migration := range testMigrations() {
		if query == migration.SQL && migration.Version == transaction.connection.failMigration {
			transaction.failed = true
			return nil, errors.New("synthetic migration failure")
		}
	}
	return fakeResult(1), nil
}

func (transaction *fakeMigrationTransaction) Commit() error {
	if transaction.failed {
		return errors.New("cannot commit failed transaction")
	}
	if transaction.pendingVersion != "" {
		transaction.connection.applied[transaction.pendingVersion] = transaction.pendingHash
		transaction.connection.committedVersions = append(transaction.connection.committedVersions, transaction.pendingVersion)
	}
	return nil
}

func (transaction *fakeMigrationTransaction) Rollback() error {
	transaction.connection.rollbacks++
	return nil
}

type fakeMigrationRows struct {
	values [][2]string
	index  int
}

func (rows *fakeMigrationRows) Next() bool { return rows.index < len(rows.values) }
func (rows *fakeMigrationRows) Scan(destinations ...any) error {
	if rows.index >= len(rows.values) || len(destinations) != 2 {
		return fs.ErrInvalid
	}
	*destinations[0].(*string) = rows.values[rows.index][0]
	*destinations[1].(*string) = rows.values[rows.index][1]
	rows.index++
	return nil
}
func (rows *fakeMigrationRows) Err() error   { return nil }
func (rows *fakeMigrationRows) Close() error { return nil }

type fakeResult int64

func (result fakeResult) LastInsertId() (int64, error) { return 0, errors.New("unsupported") }
func (result fakeResult) RowsAffected() (int64, error) { return int64(result), nil }

func sortStrings(values []string) {
	for index := 1; index < len(values); index++ {
		for cursor := index; cursor > 0 && values[cursor] < values[cursor-1]; cursor-- {
			values[cursor], values[cursor-1] = values[cursor-1], values[cursor]
		}
	}
}

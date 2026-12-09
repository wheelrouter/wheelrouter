package persistence

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"io/fs"
	"regexp"
	"sort"
	"strings"
	"time"

	candidatemigrations "github.com/wheelrouter/wheelrouter/services/independent-candidate/migrations"
)

const (
	migrationAdvisoryLock int64 = 0x49434D4947524154 // "ICMIGRAT"
	migrationDirectory          = "."
)

var (
	ErrMigrationUnavailable = errors.New("candidate migration store unavailable")
	ErrMigrationDrift       = errors.New("candidate migration checksum drift")
	ErrMigrationSetMismatch = errors.New("candidate migration set mismatch")
	ErrInvalidMigration     = errors.New("invalid candidate migration")
	migrationFilename       = regexp.MustCompile(`^[0-9]{4}_[a-z0-9_]+\.sql$`)
	transactionBoundarySQL  = regexp.MustCompile(`(?i)\b(begin|commit|rollback)\s*;`)
)

const createMigrationSchemaSQL = `CREATE SCHEMA IF NOT EXISTS independent_candidate_identity`

const createMigrationTableSQL = `
CREATE TABLE IF NOT EXISTS independent_candidate_identity.schema_migrations (
    version text PRIMARY KEY,
    sha256 char(64) NOT NULL,
    applied_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT schema_migrations_sha256_format CHECK (sha256 ~ '^[0-9a-f]{64}$')
)`

const selectAppliedMigrationsSQL = `
SELECT version, sha256
FROM independent_candidate_identity.schema_migrations
ORDER BY version ASC`

const insertAppliedMigrationSQL = `
INSERT INTO independent_candidate_identity.schema_migrations (version, sha256)
VALUES ($1, $2)`

// Migration is an immutable embedded migration. Checksum covers the exact
// checked-in bytes, while SQL excludes only an optional outer BEGIN/COMMIT
// wrapper so that the runner remains the sole owner of transaction boundaries.
type Migration struct {
	Version  string
	Checksum string
	SQL      string
}

// LoadEmbeddedMigrations reads only the candidate-local embedded filesystem,
// validates every migration contract, and returns stable filename order.
func LoadEmbeddedMigrations() ([]Migration, error) {
	return loadMigrations(candidatemigrations.Files)
}

func loadMigrations(source fs.FS) ([]Migration, error) {
	entries, err := fs.ReadDir(source, migrationDirectory)
	if err != nil {
		return nil, ErrInvalidMigration
	}
	names := make([]string, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".sql") {
			continue
		}
		if !migrationFilename.MatchString(entry.Name()) {
			return nil, ErrInvalidMigration
		}
		names = append(names, entry.Name())
	}
	sort.Strings(names)
	if len(names) == 0 {
		return nil, ErrInvalidMigration
	}

	migrations := make([]Migration, 0, len(names))
	seen := make(map[string]struct{}, len(names))
	for _, name := range names {
		version := strings.TrimSuffix(name, ".sql")
		if _, duplicate := seen[version]; duplicate {
			return nil, ErrInvalidMigration
		}
		seen[version] = struct{}{}
		body, err := fs.ReadFile(source, name)
		if err != nil || len(body) == 0 {
			return nil, ErrInvalidMigration
		}
		if err := ValidateMigrationSQL(string(body)); err != nil {
			return nil, fmt.Errorf("%w: contract rejected", ErrInvalidMigration)
		}
		executable, err := migrationBody(string(body))
		if err != nil {
			return nil, err
		}
		digest := sha256.Sum256(body)
		migrations = append(migrations, Migration{
			Version: version, Checksum: hex.EncodeToString(digest[:]), SQL: executable,
		})
	}
	return migrations, nil
}

func migrationBody(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	upper := strings.ToUpper(trimmed)
	if strings.HasPrefix(upper, "BEGIN;") {
		trimmed = strings.TrimSpace(trimmed[len("BEGIN;"):])
		upper = strings.ToUpper(trimmed)
	}
	if strings.HasSuffix(upper, "COMMIT;") {
		trimmed = strings.TrimSpace(trimmed[:len(trimmed)-len("COMMIT;")])
	}
	if trimmed == "" || transactionBoundarySQL.MatchString(trimmed) {
		return "", ErrInvalidMigration
	}
	return trimmed, nil
}

// MigrationRunner applies the immutable candidate migration set. Construction
// and Run are separate so merely wiring the service never touches a database.
type MigrationRunner struct {
	connections migrationConnectionProvider
	migrations  []Migration
}

// NewMigrationRunner constructs a runner without connecting or applying SQL.
func NewMigrationRunner(db *sql.DB) (*MigrationRunner, error) {
	if db == nil {
		return nil, ErrMigrationUnavailable
	}
	migrations, err := LoadEmbeddedMigrations()
	if err != nil {
		return nil, err
	}
	return newMigrationRunner(sqlConnectionProvider{db: db}, migrations), nil
}

func newMigrationRunner(connections migrationConnectionProvider, migrations []Migration) *MigrationRunner {
	return &MigrationRunner{connections: connections, migrations: migrations}
}

// Run serializes candidate migration execution on one PostgreSQL session. It
// fails before applying pending work when the recorded set is unknown or a
// checksum differs from the checked-in migration.
func (runner *MigrationRunner) Run(ctx context.Context) (runErr error) {
	if runner == nil || runner.connections == nil || len(runner.migrations) == 0 {
		return ErrMigrationUnavailable
	}
	connection, err := runner.connections.Connection(ctx)
	if err != nil {
		return ErrMigrationUnavailable
	}
	defer connection.Close()
	if _, err := connection.ExecContext(ctx, `SELECT pg_advisory_lock($1)`, migrationAdvisoryLock); err != nil {
		return ErrMigrationUnavailable
	}
	defer func() {
		unlockContext, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		if _, err := connection.ExecContext(unlockContext, `SELECT pg_advisory_unlock($1)`, migrationAdvisoryLock); err != nil && runErr == nil {
			runErr = ErrMigrationUnavailable
		}
	}()

	if err := runner.ensureMetadata(ctx, connection); err != nil {
		return err
	}
	applied, err := readAppliedMigrations(ctx, connection)
	if err != nil {
		return err
	}
	known := make(map[string]Migration, len(runner.migrations))
	for _, migration := range runner.migrations {
		known[migration.Version] = migration
		if checksum, exists := applied[migration.Version]; exists && checksum != migration.Checksum {
			return ErrMigrationDrift
		}
	}
	for version := range applied {
		if _, exists := known[version]; !exists {
			return ErrMigrationSetMismatch
		}
	}
	for _, migration := range runner.migrations {
		if _, exists := applied[migration.Version]; exists {
			continue
		}
		if err := applyMigration(ctx, connection, migration); err != nil {
			return err
		}
	}
	return nil
}

// Check performs a read-only comparison between the recorded migration ledger
// and the embedded migration set. It never creates metadata or applies SQL.
func (runner *MigrationRunner) Check(ctx context.Context) error {
	if runner == nil || runner.connections == nil || len(runner.migrations) == 0 {
		return ErrMigrationUnavailable
	}
	connection, err := runner.connections.Connection(ctx)
	if err != nil {
		return ErrMigrationUnavailable
	}
	defer connection.Close()
	applied, err := readAppliedMigrations(ctx, connection)
	if err != nil {
		return err
	}
	known := make(map[string]Migration, len(runner.migrations))
	for _, migration := range runner.migrations {
		known[migration.Version] = migration
		checksum, exists := applied[migration.Version]
		if !exists {
			return ErrMigrationSetMismatch
		}
		if checksum != migration.Checksum {
			return ErrMigrationDrift
		}
	}
	for version := range applied {
		if _, exists := known[version]; !exists {
			return ErrMigrationSetMismatch
		}
	}
	return nil
}

func (runner *MigrationRunner) ensureMetadata(ctx context.Context, connection migrationConnection) error {
	transaction, err := connection.BeginTx(ctx, &sql.TxOptions{})
	if err != nil {
		return ErrMigrationUnavailable
	}
	if _, err := transaction.ExecContext(ctx, createMigrationSchemaSQL); err != nil {
		_ = transaction.Rollback()
		return ErrMigrationUnavailable
	}
	if _, err := transaction.ExecContext(ctx, createMigrationTableSQL); err != nil {
		_ = transaction.Rollback()
		return ErrMigrationUnavailable
	}
	if err := transaction.Commit(); err != nil {
		_ = transaction.Rollback()
		return ErrMigrationUnavailable
	}
	return nil
}

func readAppliedMigrations(ctx context.Context, connection migrationConnection) (map[string]string, error) {
	rows, err := connection.QueryContext(ctx, selectAppliedMigrationsSQL)
	if err != nil {
		return nil, ErrMigrationUnavailable
	}
	defer rows.Close()
	applied := make(map[string]string)
	for rows.Next() {
		var version, checksum string
		if err := rows.Scan(&version, &checksum); err != nil {
			return nil, ErrMigrationUnavailable
		}
		decodedChecksum, decodeErr := hex.DecodeString(checksum)
		if !migrationFilename.MatchString(version+".sql") || decodeErr != nil || len(decodedChecksum) != sha256.Size {
			return nil, ErrMigrationSetMismatch
		}
		if _, duplicate := applied[version]; duplicate {
			return nil, ErrMigrationSetMismatch
		}
		applied[version] = checksum
	}
	if err := rows.Err(); err != nil {
		return nil, ErrMigrationUnavailable
	}
	return applied, nil
}

func applyMigration(ctx context.Context, connection migrationConnection, migration Migration) error {
	transaction, err := connection.BeginTx(ctx, &sql.TxOptions{})
	if err != nil {
		return ErrMigrationUnavailable
	}
	if _, err := transaction.ExecContext(ctx, migration.SQL); err != nil {
		_ = transaction.Rollback()
		return ErrMigrationUnavailable
	}
	if _, err := transaction.ExecContext(ctx, insertAppliedMigrationSQL, migration.Version, migration.Checksum); err != nil {
		_ = transaction.Rollback()
		return ErrMigrationUnavailable
	}
	if err := transaction.Commit(); err != nil {
		_ = transaction.Rollback()
		return ErrMigrationUnavailable
	}
	return nil
}

type migrationConnectionProvider interface {
	Connection(context.Context) (migrationConnection, error)
}

type migrationConnection interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
	QueryContext(context.Context, string, ...any) (migrationRows, error)
	BeginTx(context.Context, *sql.TxOptions) (migrationTransaction, error)
	Close() error
}

type migrationTransaction interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
	Commit() error
	Rollback() error
}

type migrationRows interface {
	Next() bool
	Scan(...any) error
	Err() error
	Close() error
}

type sqlConnectionProvider struct{ db *sql.DB }

func (provider sqlConnectionProvider) Connection(ctx context.Context) (migrationConnection, error) {
	connection, err := provider.db.Conn(ctx)
	if err != nil {
		return nil, err
	}
	return sqlMigrationConnection{connection}, nil
}

type sqlMigrationConnection struct{ *sql.Conn }

func (connection sqlMigrationConnection) QueryContext(ctx context.Context, query string, args ...any) (migrationRows, error) {
	return connection.Conn.QueryContext(ctx, query, args...)
}

func (connection sqlMigrationConnection) BeginTx(ctx context.Context, options *sql.TxOptions) (migrationTransaction, error) {
	return connection.Conn.BeginTx(ctx, options)
}

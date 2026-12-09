package persistence

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/runtime"
	_ "github.com/jackc/pgx/v5/stdlib"
)

var (
	ErrDatabaseConfiguration = errors.New("candidate database configuration rejected")
	ErrDatabaseUnavailable   = errors.New("candidate database unavailable")
)

// PostgresPoolConfig bounds every connection pool opened by the independent
// candidate. Zero values select conservative defaults; negative values are
// rejected instead of being silently passed to database/sql.
type PostgresPoolConfig struct {
	MaxOpenConnections int
	MaxIdleConnections int
	ConnectionLifetime time.Duration
	ConnectionIdleTime time.Duration
	PingTimeout        time.Duration
}

var defaultPostgresPoolConfig = PostgresPoolConfig{
	MaxOpenConnections: 10,
	MaxIdleConnections: 5,
	ConnectionLifetime: 30 * time.Minute,
	ConnectionIdleTime: 5 * time.Minute,
	PingTimeout:        5 * time.Second,
}

// PostgresConnectionFactory holds an explicitly supplied, isolation-verified
// candidate DSN. Construction performs no I/O. Open establishes and verifies
// a pool; the successful caller owns that pool and must call Close.
type PostgresConnectionFactory struct {
	databaseURL string
	pool        PostgresPoolConfig
	open        openDatabaseFunc
}

type openDatabaseFunc func(driverName, dataSourceName string) (*sql.DB, error)

// OpenPostgresDatabase names the already-open pool passed across the
// persistence boundary. The database/sql client import remains owned by this
// package even when an explicit higher-level composition consumes the pool.
type OpenPostgresDatabase = sql.DB

// NewPostgresConnectionFactory accepts only ResourceConfig values returned by
// runtime.ParseResourceConfig or runtime.LoadResourceConfig. It never reads
// DATABASE_URL or any other environment variable.
func NewPostgresConnectionFactory(resources runtime.ResourceConfig, pool PostgresPoolConfig) (*PostgresConnectionFactory, error) {
	return newPostgresConnectionFactory(resources, pool, sql.Open)
}

func newPostgresConnectionFactory(resources runtime.ResourceConfig, pool PostgresPoolConfig, open openDatabaseFunc) (*PostgresConnectionFactory, error) {
	if !resources.IsolationVerified() || resources.DatabaseURL() == "" || open == nil {
		return nil, ErrDatabaseConfiguration
	}
	normalized, err := normalizePostgresPoolConfig(pool)
	if err != nil {
		return nil, err
	}
	return &PostgresConnectionFactory{databaseURL: resources.DatabaseURL(), pool: normalized, open: open}, nil
}

func (PostgresConnectionFactory) String() string {
	return "independent candidate postgres factory (redacted)"
}
func (PostgresConnectionFactory) GoString() string {
	return "independent candidate postgres factory (redacted)"
}

// Open creates a pgx-backed database/sql pool, applies all pool bounds, and
// verifies it with PingContext. A failed ping closes the pool before returning.
func (factory *PostgresConnectionFactory) Open(ctx context.Context) (*sql.DB, error) {
	if factory == nil || factory.open == nil || factory.databaseURL == "" {
		return nil, ErrDatabaseConfiguration
	}
	db, err := factory.open("pgx", factory.databaseURL)
	if err != nil || db == nil {
		return nil, ErrDatabaseUnavailable
	}

	db.SetMaxOpenConns(factory.pool.MaxOpenConnections)
	db.SetMaxIdleConns(factory.pool.MaxIdleConnections)
	db.SetConnMaxLifetime(factory.pool.ConnectionLifetime)
	db.SetConnMaxIdleTime(factory.pool.ConnectionIdleTime)

	pingContext, cancel := context.WithTimeout(ctx, factory.pool.PingTimeout)
	defer cancel()
	if err := db.PingContext(pingContext); err != nil {
		_ = db.Close()
		return nil, ErrDatabaseUnavailable
	}
	return db, nil
}

func normalizePostgresPoolConfig(config PostgresPoolConfig) (PostgresPoolConfig, error) {
	if config.MaxOpenConnections < 0 || config.MaxIdleConnections < 0 || config.ConnectionLifetime < 0 || config.ConnectionIdleTime < 0 || config.PingTimeout < 0 {
		return PostgresPoolConfig{}, ErrDatabaseConfiguration
	}
	if config.MaxOpenConnections == 0 {
		config.MaxOpenConnections = defaultPostgresPoolConfig.MaxOpenConnections
	}
	if config.MaxIdleConnections == 0 {
		config.MaxIdleConnections = defaultPostgresPoolConfig.MaxIdleConnections
	}
	if config.ConnectionLifetime == 0 {
		config.ConnectionLifetime = defaultPostgresPoolConfig.ConnectionLifetime
	}
	if config.ConnectionIdleTime == 0 {
		config.ConnectionIdleTime = defaultPostgresPoolConfig.ConnectionIdleTime
	}
	if config.PingTimeout == 0 {
		config.PingTimeout = defaultPostgresPoolConfig.PingTimeout
	}
	if config.MaxIdleConnections > config.MaxOpenConnections {
		return PostgresPoolConfig{}, ErrDatabaseConfiguration
	}
	return config, nil
}

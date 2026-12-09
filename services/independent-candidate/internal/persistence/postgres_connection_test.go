package persistence

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"errors"
	"fmt"
	"io"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/runtime"
)

func isolatedDatabaseResources(t *testing.T) runtime.ResourceConfig {
	t.Helper()
	values := map[string]string{
		"INDEPENDENT_CANDIDATE_DATABASE_URL":                   "postgresql://candidate:do-not-leak@127.0.0.1:55432/wheelrouter_r?sslmode=require",
		"INDEPENDENT_CANDIDATE_REDIS_URL":                      "redis://:candidate-secret@127.0.0.1:56379/4",
		"INDEPENDENT_CANDIDATE_STORAGE_NAMESPACE":              "wheelrouter-r.storage",
		"INDEPENDENT_CANDIDATE_COOKIE_NAME":                    "wheelrouter-r-session",
		"INDEPENDENT_CANDIDATE_SESSION_SECRET":                 "candidate-session-secret-at-least-32-characters",
		"INDEPENDENT_CANDIDATE_PAYMENT_WEBHOOK_NAMESPACE":      "wheelrouter-r.webhooks",
		"INDEPENDENT_CANDIDATE_PAYMENT_IDEMPOTENCY_NAMESPACE":  "wheelrouter-r.payments",
		"INDEPENDENT_CANDIDATE_PROVIDER_SIDE_EFFECT_NAMESPACE": "wheelrouter-r.providers",
	}
	config, err := runtime.ParseResourceConfig(func(key string) string { return values[key] }, nil)
	if err != nil {
		t.Fatal(err)
	}
	return config
}

func TestPostgresConnectionFactoryDoesNotOpenDuringConstruction(t *testing.T) {
	var calls atomic.Int32
	factory, err := newPostgresConnectionFactory(isolatedDatabaseResources(t), PostgresPoolConfig{}, func(string, string) (*sql.DB, error) {
		calls.Add(1)
		return nil, errors.New("driver details")
	})
	if err != nil {
		t.Fatal(err)
	}
	if calls.Load() != 0 {
		t.Fatal("factory construction must not connect")
	}
	if output := fmt.Sprintf("%#v %v", factory, factory); strings.Contains(output, "do-not-leak") || strings.Contains(output, "127.0.0.1") {
		t.Fatalf("factory formatting leaked the DSN: %s", output)
	}
}

func TestPostgresConnectionFactoryOpensConfiguredPoolAndTransfersCloseOwnership(t *testing.T) {
	connector := &recordingConnector{}
	var gotDriver, gotDSN string
	factory, err := newPostgresConnectionFactory(isolatedDatabaseResources(t), PostgresPoolConfig{
		MaxOpenConnections: 7,
		MaxIdleConnections: 3,
		ConnectionLifetime: 11 * time.Minute,
		ConnectionIdleTime: 2 * time.Minute,
		PingTimeout:        time.Second,
	}, func(driverName, dataSourceName string) (*sql.DB, error) {
		gotDriver, gotDSN = driverName, dataSourceName
		return sql.OpenDB(connector), nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if factory.pool.MaxOpenConnections != 7 || factory.pool.MaxIdleConnections != 3 ||
		factory.pool.ConnectionLifetime != 11*time.Minute || factory.pool.ConnectionIdleTime != 2*time.Minute ||
		factory.pool.PingTimeout != time.Second {
		t.Fatalf("pool configuration not retained: %#v", factory.pool)
	}
	db, err := factory.Open(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if gotDriver != "pgx" || !strings.Contains(gotDSN, "/wheelrouter_r") {
		t.Fatalf("unexpected open arguments: driver=%q", gotDriver)
	}
	stats := db.Stats()
	if stats.MaxOpenConnections != 7 || connector.pings.Load() != 1 || connector.closes.Load() != 0 {
		t.Fatalf("pool stats=%#v pings=%d closes=%d", stats, connector.pings.Load(), connector.closes.Load())
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	if connector.closes.Load() != 1 {
		t.Fatal("successful caller must own and close the pool")
	}
}

func TestPostgresConnectionFactoryBoundsPingWithConfiguredTimeout(t *testing.T) {
	connector := &recordingConnector{waitForCancellation: true}
	factory, err := newPostgresConnectionFactory(isolatedDatabaseResources(t), PostgresPoolConfig{
		PingTimeout: 10 * time.Millisecond,
	}, func(string, string) (*sql.DB, error) { return sql.OpenDB(connector), nil })
	if err != nil {
		t.Fatal(err)
	}
	started := time.Now()
	_, err = factory.Open(context.Background())
	if !errors.Is(err, ErrDatabaseUnavailable) {
		t.Fatalf("unexpected error: %v", err)
	}
	if elapsed := time.Since(started); elapsed > time.Second {
		t.Fatalf("ping timeout was not bounded: %v", elapsed)
	}
	if connector.closes.Load() != 1 {
		t.Fatal("failed ping must close its pool")
	}
}

func TestPostgresConnectionFactoryFailsClosedAndRedactsDriverErrors(t *testing.T) {
	secret := "do-not-leak"
	cases := []struct {
		name string
		open openDatabaseFunc
	}{
		{"open", func(string, string) (*sql.DB, error) { return nil, errors.New(secret) }},
		{"ping", func(string, string) (*sql.DB, error) {
			return sql.OpenDB(&recordingConnector{pingErr: errors.New(secret)}), nil
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			factory, err := newPostgresConnectionFactory(isolatedDatabaseResources(t), PostgresPoolConfig{}, tc.open)
			if err != nil {
				t.Fatal(err)
			}
			_, err = factory.Open(context.Background())
			if !errors.Is(err, ErrDatabaseUnavailable) || strings.Contains(err.Error(), secret) {
				t.Fatalf("unexpected error: %v", err)
			}
		})
	}
}

func TestPostgresConnectionFactoryRejectsUnverifiedAndInvalidPoolConfiguration(t *testing.T) {
	if _, err := newPostgresConnectionFactory(runtime.ResourceConfig{}, PostgresPoolConfig{}, sql.Open); !errors.Is(err, ErrDatabaseConfiguration) {
		t.Fatalf("unverified resources accepted: %v", err)
	}
	for _, pool := range []PostgresPoolConfig{
		{MaxOpenConnections: -1},
		{MaxOpenConnections: 2, MaxIdleConnections: 3},
		{PingTimeout: -time.Second},
	} {
		if _, err := newPostgresConnectionFactory(isolatedDatabaseResources(t), pool, sql.Open); !errors.Is(err, ErrDatabaseConfiguration) {
			t.Fatalf("invalid pool accepted: %#v, %v", pool, err)
		}
	}
}

type recordingConnector struct {
	pings               atomic.Int32
	closes              atomic.Int32
	pingErr             error
	waitForCancellation bool
}

func (connector *recordingConnector) Connect(context.Context) (driver.Conn, error) {
	return &recordingConnection{connector: connector}, nil
}

func (*recordingConnector) Driver() driver.Driver { return inertDriver{} }

type inertDriver struct{}

func (inertDriver) Open(string) (driver.Conn, error) { return nil, io.EOF }

type recordingConnection struct{ connector *recordingConnector }

func (*recordingConnection) Prepare(string) (driver.Stmt, error) { return nil, io.EOF }
func (connection *recordingConnection) Close() error {
	connection.connector.closes.Add(1)
	return nil
}
func (*recordingConnection) Begin() (driver.Tx, error) { return nil, io.EOF }
func (connection *recordingConnection) Ping(ctx context.Context) error {
	connection.connector.pings.Add(1)
	if connection.connector.waitForCancellation {
		<-ctx.Done()
		return ctx.Err()
	}
	return connection.connector.pingErr
}

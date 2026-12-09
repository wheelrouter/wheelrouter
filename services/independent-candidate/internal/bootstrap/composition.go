package bootstrap

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/persistence"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/runtime"
)

var ErrCompositionUnavailable = errors.New("candidate runtime composition unavailable")

type Options struct {
	Pool             persistence.PostgresPoolConfig
	ReadinessTimeout time.Duration
	Redis            runtime.Probe
	Storage          runtime.Probe
}

const defaultReadinessTimeout = 5 * time.Second

type Composition struct {
	Handler  http.Handler
	database databaseHandle
}

// New explicitly opts into opening the isolated database. The default
// runtime.NewHandler and cmd/server paths do not call this constructor.
func New(ctx context.Context, config runtime.Config, build runtime.Build, resources runtime.ResourceConfig, options Options) (*Composition, error) {
	probeTimeout := options.ReadinessTimeout
	if probeTimeout < 0 {
		return nil, ErrCompositionUnavailable
	}
	if probeTimeout == 0 {
		probeTimeout = defaultReadinessTimeout
	}
	factory, err := persistence.NewPostgresConnectionFactory(resources, options.Pool)
	if err != nil {
		return nil, ErrCompositionUnavailable
	}
	database, err := factory.Open(ctx)
	if err != nil {
		return nil, ErrCompositionUnavailable
	}
	runner, err := persistence.NewMigrationRunner(database)
	if err != nil {
		_ = database.Close()
		return nil, ErrCompositionUnavailable
	}
	dependencies := runtime.ReadinessDependencies{
		IsolationVerified: resources.IsolationVerified(),
		Database:          boundedProbe{probe: databaseProbe{database: database}, timeout: probeTimeout},
		Migrations:        boundedProbe{probe: stableProbe{probe: runner}, timeout: probeTimeout},
		Redis:             options.Redis,
		Storage:           options.Storage,
	}
	return &Composition{Handler: runtime.NewHandlerWithReadiness(config, build, dependencies), database: database}, nil
}

// Close releases the pool owned by this explicitly constructed composition.
func (composition *Composition) Close() error {
	if composition == nil || composition.database == nil {
		return nil
	}
	return composition.database.Close()
}

type databasePinger interface{ PingContext(context.Context) error }
type databaseHandle interface {
	databasePinger
	Close() error
}
type databaseProbe struct{ database databasePinger }

func (probe databaseProbe) Check(ctx context.Context) error {
	if probe.database == nil || probe.database.PingContext(ctx) != nil {
		return ErrCompositionUnavailable
	}
	return nil
}

type stableProbe struct{ probe runtime.Probe }

func (probe stableProbe) Check(ctx context.Context) error {
	if probe.probe == nil || probe.probe.Check(ctx) != nil {
		return ErrCompositionUnavailable
	}
	return nil
}

// boundedProbe prevents a degraded dependency from holding /readyz open
// indefinitely. The wrapped probe receives no credentials beyond its own
// construction and all failures are collapsed to one stable error.
type boundedProbe struct {
	probe   runtime.Probe
	timeout time.Duration
}

func (probe boundedProbe) Check(ctx context.Context) error {
	if probe.probe == nil || probe.timeout <= 0 {
		return ErrCompositionUnavailable
	}
	bounded, cancel := context.WithTimeout(ctx, probe.timeout)
	defer cancel()
	if probe.probe.Check(bounded) != nil {
		return ErrCompositionUnavailable
	}
	return nil
}

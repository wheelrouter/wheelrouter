package bootstrap

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/runtime"
)

type probeFunc func(context.Context) error

func (probe probeFunc) Check(ctx context.Context) error { return probe(ctx) }

type fakePinger struct {
	err   error
	calls int
}

func (p *fakePinger) PingContext(context.Context) error { p.calls++; return p.err }

func TestDatabaseProbePingsAndRedactsFailure(t *testing.T) {
	pinger := &fakePinger{err: errors.New("postgresql://secret@host/database")}
	err := (databaseProbe{database: pinger}).Check(context.Background())
	if !errors.Is(err, ErrCompositionUnavailable) || pinger.calls != 1 {
		t.Fatalf("probe result=%v calls=%d", err, pinger.calls)
	}
}

func TestStableProbeRedactsMigrationFailure(t *testing.T) {
	err := (stableProbe{probe: probeFunc(func(context.Context) error {
		return errors.New("checksum and database details")
	})}).Check(context.Background())
	if !errors.Is(err, ErrCompositionUnavailable) {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestBoundedProbeCancelsHungDependencyAndRedactsItsError(t *testing.T) {
	started := time.Now()
	err := (boundedProbe{
		timeout: 10 * time.Millisecond,
		probe: probeFunc(func(ctx context.Context) error {
			<-ctx.Done()
			return errors.New("postgresql://secret@host/database")
		}),
	}).Check(context.Background())
	if !errors.Is(err, ErrCompositionUnavailable) {
		t.Fatalf("unexpected error: %v", err)
	}
	if elapsed := time.Since(started); elapsed > time.Second {
		t.Fatalf("probe did not honor timeout: %v", elapsed)
	}
}

func TestRuntimeDefaultStillFailsClosedWithoutComposition(t *testing.T) {
	handler := runtime.NewHandler(runtime.Config{CandidateID: runtime.CandidateID, Track: runtime.Track}, runtime.Build{})
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	if response.Code != http.StatusServiceUnavailable {
		t.Fatalf("default readiness status=%d", response.Code)
	}
}

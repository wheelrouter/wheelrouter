package runtime

import (
	"context"
	"errors"
	"regexp"
	"time"
)

const bootstrapObject = "wheelrouter.independent-candidate-bootstrap.v1"

var (
	releasePattern  = regexp.MustCompile(`^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$`)
	revisionPattern = regexp.MustCompile(`^[a-f0-9]{40}$`)
)

// Probe is deliberately transport-agnostic. Concrete database, Redis and
// storage clients belong to a later isolated-runtime slice and can be injected
// without making this package import or construct them.
type Probe interface {
	Check(context.Context) error
}

type ProbeFunc func(context.Context) error

func (probe ProbeFunc) Check(ctx context.Context) error {
	return probe(ctx)
}

type ReadinessDependencies struct {
	IsolationVerified bool
	Database          Probe
	Redis             Probe
	Storage           Probe
	Migrations        Probe
}

type ReadinessCheck struct {
	Name   string `json:"name"`
	Passed bool   `json:"passed"`
}

type ReadinessSnapshot struct {
	Ready    bool
	Checks   []ReadinessCheck
	Blockers []string
}

// EvaluateReadiness runs only caller-provided, read-only probes. Nil probes
// fail closed and probe errors are reduced to stable blocker codes so internal
// addresses, credentials and driver errors can never enter HTTP responses.
func EvaluateReadiness(ctx context.Context, dependencies ReadinessDependencies) ReadinessSnapshot {
	checks := make([]ReadinessCheck, 0, 5)
	blockers := make([]string, 0, 5)
	checks = append(checks, ReadinessCheck{Name: "isolation", Passed: dependencies.IsolationVerified})
	if !dependencies.IsolationVerified {
		blockers = append(blockers, "isolation_not_verified")
	}

	for _, item := range []struct {
		name  string
		probe Probe
	}{
		{name: "database", probe: dependencies.Database},
		{name: "redis", probe: dependencies.Redis},
		{name: "storage", probe: dependencies.Storage},
		{name: "migrations", probe: dependencies.Migrations},
	} {
		passed := false
		if item.probe == nil {
			blockers = append(blockers, item.name+"_not_probed")
		} else if err := item.probe.Check(ctx); err != nil {
			blockers = append(blockers, item.name+"_probe_failed")
		} else {
			passed = true
		}
		checks = append(checks, ReadinessCheck{Name: item.name, Passed: passed})
	}

	return ReadinessSnapshot{Ready: len(blockers) == 0, Checks: checks, Blockers: blockers}
}

type BootstrapObservation struct {
	CandidateID string             `json:"candidate_id"`
	Health      bootstrapHealth    `json:"health"`
	Object      string             `json:"object"`
	ObservedAt  string             `json:"observed_at"`
	Readiness   bootstrapReadiness `json:"readiness"`
	Runtime     bootstrapRuntime   `json:"runtime"`
	Safety      safety             `json:"safety"`
	Track       string             `json:"track"`
	Version     bootstrapVersion   `json:"version"`
}

type bootstrapHealth struct {
	Path   string `json:"path"`
	Status string `json:"status"`
}

type bootstrapReadiness struct {
	Checks []ReadinessCheck `json:"checks"`
	Path   string           `json:"path"`
	Status string           `json:"status"`
}

type bootstrapRuntime struct {
	Language string `json:"language"`
	UI       string `json:"ui"`
}

type bootstrapVersion struct {
	BuiltAt  string `json:"built_at"`
	Path     string `json:"path"`
	Release  string `json:"release"`
	Revision string `json:"revision"`
}

// BuildBootstrapObservation creates the exact object accepted by the existing
// TypeScript bootstrap parser. It cannot create evidence from partial probes.
func BuildBootstrapObservation(config Config, build Build, snapshot ReadinessSnapshot, observedAt time.Time) (BootstrapObservation, error) {
	if !snapshot.Ready || len(snapshot.Checks) != 5 {
		return BootstrapObservation{}, errors.New("readiness probes are incomplete")
	}
	for index, name := range []string{"isolation", "database", "redis", "storage", "migrations"} {
		if snapshot.Checks[index].Name != name || !snapshot.Checks[index].Passed {
			return BootstrapObservation{}, errors.New("readiness probes are incomplete")
		}
	}
	if config.CandidateID != CandidateID || config.Track != Track || !releasePattern.MatchString(build.Release) || !revisionPattern.MatchString(build.Revision) {
		return BootstrapObservation{}, errors.New("runtime build identity is invalid")
	}
	builtAt, err := time.Parse(time.RFC3339Nano, build.BuiltAt)
	if err != nil || observedAt.IsZero() || builtAt.After(observedAt) {
		return BootstrapObservation{}, errors.New("runtime build time is invalid")
	}

	return BootstrapObservation{
		CandidateID: CandidateID,
		Health:      bootstrapHealth{Path: "/healthz", Status: "healthy"},
		Object:      bootstrapObject,
		ObservedAt:  javascriptISOString(observedAt),
		Readiness:   bootstrapReadiness{Checks: append([]ReadinessCheck(nil), snapshot.Checks...), Path: "/readyz", Status: "ready"},
		Runtime:     bootstrapRuntime{Language: "go", UI: "react"},
		Safety:      readOnlySafety,
		Track:       Track,
		Version: bootstrapVersion{
			BuiltAt: javascriptISOString(builtAt), Path: "/version", Release: build.Release, Revision: build.Revision,
		},
	}, nil
}

func javascriptISOString(value time.Time) string {
	return value.UTC().Truncate(time.Millisecond).Format("2006-01-02T15:04:05.000Z")
}

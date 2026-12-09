package runtime

import (
	"context"
	"encoding/json"
	"errors"
	"reflect"
	"testing"
	"time"
)

func TestReadinessFailsClosedWithoutInjectedDependencies(t *testing.T) {
	snapshot := EvaluateReadiness(context.Background(), ReadinessDependencies{})
	if snapshot.Ready {
		t.Fatal("default readiness must fail closed")
	}
	want := []string{"isolation_not_verified", "database_not_probed", "redis_not_probed", "storage_not_probed", "migrations_not_probed"}
	if !reflect.DeepEqual(snapshot.Blockers, want) {
		t.Fatalf("blockers = %#v", snapshot.Blockers)
	}
}

func TestReadinessRunsEveryProbeAndKeepsStableBlockers(t *testing.T) {
	calls := map[string]int{}
	probe := func(name string, failure bool) ProbeFunc {
		return func(context.Context) error {
			calls[name]++
			if failure {
				return errors.New("sensitive driver failure")
			}
			return nil
		}
	}
	snapshot := EvaluateReadiness(context.Background(), ReadinessDependencies{
		IsolationVerified: true,
		Database:          probe("database", false),
		Redis:             probe("redis", true),
		Storage:           probe("storage", false),
		Migrations:        probe("migrations", false),
	})
	if snapshot.Ready || !reflect.DeepEqual(snapshot.Blockers, []string{"redis_probe_failed"}) {
		t.Fatalf("snapshot = %#v", snapshot)
	}
	for _, name := range []string{"database", "redis", "storage", "migrations"} {
		if calls[name] != 1 {
			t.Fatalf("%s calls = %d", name, calls[name])
		}
	}
}

func TestBootstrapObservationMatchesTypeScriptContract(t *testing.T) {
	pass := ProbeFunc(func(context.Context) error { return nil })
	snapshot := EvaluateReadiness(context.Background(), ReadinessDependencies{
		IsolationVerified: true, Database: pass, Redis: pass, Storage: pass, Migrations: pass,
	})
	observation, err := BuildBootstrapObservation(
		testConfig(),
		Build{Release: "0.0.2-e0b", Revision: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", BuiltAt: "2026-09-22T08:00:00Z"},
		snapshot,
		time.Date(2026, 9, 22, 8, 1, 2, 345_000_000, time.UTC),
	)
	if err != nil {
		t.Fatal(err)
	}
	raw, err := json.Marshal(observation)
	if err != nil {
		t.Fatal(err)
	}
	var record map[string]any
	if err := json.Unmarshal(raw, &record); err != nil {
		t.Fatal(err)
	}
	if record["object"] != bootstrapObject || record["observed_at"] != "2026-09-22T08:01:02.345Z" {
		t.Fatalf("observation = %s", raw)
	}
	readiness := record["readiness"].(map[string]any)
	if readiness["status"] != "ready" || len(readiness["checks"].([]any)) != 5 {
		t.Fatalf("readiness = %#v", readiness)
	}
	safety := record["safety"].(map[string]any)
	for name, enabled := range safety {
		if enabled != false {
			t.Fatalf("%s must remain false", name)
		}
	}
}

func TestBootstrapObservationRejectsIncompleteSnapshot(t *testing.T) {
	_, err := BuildBootstrapObservation(testConfig(), Build{}, ReadinessSnapshot{}, time.Now())
	if err == nil {
		t.Fatal("incomplete snapshot accepted")
	}
}

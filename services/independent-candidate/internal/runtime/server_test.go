package runtime

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func testConfig() Config {
	return Config{CandidateID: CandidateID, Track: Track, ListenAddr: "127.0.0.1:3100", Origin: "http://127.0.0.1:3100"}
}

func TestReadOnlyEndpoints(t *testing.T) {
	handler := NewHandler(testConfig(), Build{Release: "0.0.1-e0b", Revision: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", BuiltAt: "2026-09-22T08:00:00Z"})
	cases := []struct {
		path   string
		status int
		state  string
	}{
		{"/healthz", http.StatusOK, "healthy"},
		{"/readyz", http.StatusServiceUnavailable, "not_ready"},
		{"/version", http.StatusOK, ""},
	}
	for _, tc := range cases {
		t.Run(tc.path, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodGet, tc.path, nil)
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != tc.status {
				t.Fatalf("status = %d", response.Code)
			}
			if response.Header().Get("Cache-Control") != "no-store" {
				t.Fatal("response must not be cached")
			}
			var body map[string]any
			if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
				t.Fatal(err)
			}
			if body["candidate_id"] != CandidateID || body["track"] != Track {
				t.Fatal("candidate identity missing")
			}
			if tc.state != "" && body["status"] != tc.state {
				t.Fatalf("status body = %v", body["status"])
			}
			if raw, ok := body["safety"].(map[string]any); ok {
				for name, enabled := range raw {
					if enabled != false {
						t.Fatalf("%s must remain false", name)
					}
				}
			}
		})
	}
}

func TestMutationAndUnknownRoutesAreUnavailable(t *testing.T) {
	handler := NewHandler(testConfig(), Build{})
	for _, tc := range []struct{ method, path string }{{http.MethodPost, "/readyz"}, {http.MethodGet, "/v1/chat/completions"}, {http.MethodGet, "/api/keys"}} {
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, httptest.NewRequest(tc.method, tc.path, nil))
		if response.Code != http.StatusNotFound && response.Code != http.StatusMethodNotAllowed {
			t.Fatalf("%s %s unexpectedly available: %d", tc.method, tc.path, response.Code)
		}
	}
}

func TestInjectedReadinessRequiresEveryProbe(t *testing.T) {
	passingProbe := ProbeFunc(func(context.Context) error { return nil })
	dependencies := ReadinessDependencies{
		IsolationVerified: true,
		Database:          passingProbe,
		Redis:             passingProbe,
		Storage:           passingProbe,
		Migrations:        passingProbe,
	}
	handler := NewHandlerWithReadiness(testConfig(), Build{}, dependencies)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	if response.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", response.Code, response.Body.String())
	}

	dependencies.Redis = ProbeFunc(func(context.Context) error {
		return errors.New("redis://user:secret@private.example:6379")
	})
	handler = NewHandlerWithReadiness(testConfig(), Build{}, dependencies)
	response = httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	if response.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d", response.Code)
	}
	if body := response.Body.String(); body == "" || strings.Contains(body, "secret") || strings.Contains(body, "private.example") {
		t.Fatalf("probe detail leaked: %s", body)
	}
}

func TestConfigIsExplicitAndIsolated(t *testing.T) {
	values := map[string]string{
		"INDEPENDENT_CANDIDATE_ID": CandidateID, "INDEPENDENT_CANDIDATE_TRACK": Track,
		"INDEPENDENT_CANDIDATE_PORT": "3100", "INDEPENDENT_CANDIDATE_ORIGIN": "http://127.0.0.1:3100",
		"DATABASE_URL": "postgresql://shared", "REDIS_URL": "redis://shared",
	}
	config, err := ParseConfig(func(key string) string { return values[key] })
	if err != nil {
		t.Fatal(err)
	}
	if config.ListenAddr != "127.0.0.1:3100" {
		t.Fatalf("listen addr = %q", config.ListenAddr)
	}
	for _, port := range []string{"3000", "8088", "8091"} {
		values["INDEPENDENT_CANDIDATE_PORT"] = port
		values["INDEPENDENT_CANDIDATE_ORIGIN"] = "http://127.0.0.1:" + port
		if _, err := ParseConfig(func(key string) string { return values[key] }); err == nil {
			t.Fatalf("reserved port %s accepted", port)
		}
	}
	values["INDEPENDENT_CANDIDATE_PORT"] = "3100"
	for _, host := range []string{"0.0.0.0", "192.0.2.10", "example.com"} {
		values["INDEPENDENT_CANDIDATE_ORIGIN"] = "http://" + host + ":3100"
		if _, err := ParseConfig(func(key string) string { return values[key] }); err == nil {
			t.Fatalf("non-loopback host %s accepted", host)
		}
	}
	values["INDEPENDENT_CANDIDATE_ORIGIN"] = "http://[::1]:3100"
	if _, err := ParseConfig(func(key string) string { return values[key] }); err != nil {
		t.Fatalf("IPv6 loopback rejected: %v", err)
	}
}

package runtime

import (
	"encoding/json"
	"net/http"
	"time"
)

const (
	healthObject  = "wheelrouter.independent-candidate-health.v1"
	readyObject   = "wheelrouter.independent-candidate-readiness.v1"
	versionObject = "wheelrouter.independent-candidate-version.v1"
)

type Build struct {
	Release  string
	Revision string
	BuiltAt  string
}

type safety struct {
	LedgerWrites        bool `json:"ledger_writes"`
	SessionWrites       bool `json:"session_writes"`
	QueueSideEffects    bool `json:"queue_side_effects"`
	PaymentSideEffects  bool `json:"payment_side_effects"`
	ProviderSideEffects bool `json:"provider_side_effects"`
}

var readOnlySafety = safety{}

func NewHandler(config Config, build Build) http.Handler {
	return NewHandlerWithReadiness(config, build, ReadinessDependencies{})
}

func NewHandlerWithReadiness(config Config, build Build, dependencies ReadinessDependencies) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{
			"object": healthObject, "candidate_id": config.CandidateID, "track": config.Track,
			"path": "/healthz", "status": "healthy", "safety": readOnlySafety,
		})
	})
	mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, request *http.Request) {
		snapshot := EvaluateReadiness(request.Context(), dependencies)
		statusCode := http.StatusServiceUnavailable
		status := "not_ready"
		if snapshot.Ready {
			statusCode = http.StatusOK
			status = "ready"
		}
		writeJSON(w, statusCode, map[string]any{
			"object": readyObject, "candidate_id": config.CandidateID, "track": config.Track,
			"path": "/readyz", "status": status, "product_ready": false,
			"checks": snapshot.Checks, "blockers": snapshot.Blockers, "safety": readOnlySafety,
		})
	})
	mux.HandleFunc("GET /version", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{
			"object": versionObject, "candidate_id": config.CandidateID, "track": config.Track,
			"path": "/version", "release": build.Release, "revision": build.Revision, "built_at": build.BuiltAt,
		})
	})
	return securityHeaders(mux)
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		next.ServeHTTP(w, r)
	})
}

func NewHTTPServer(config Config, build Build) *http.Server {
	return &http.Server{
		Addr:              config.ListenAddr,
		Handler:           NewHandler(config, build),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       30 * time.Second,
	}
}

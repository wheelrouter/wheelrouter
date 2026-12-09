package main

import (
	"errors"
	"log/slog"
	"net/http"
	"os"

	candidate "github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/runtime"
)

var (
	release  = "0.0.1-e0b"
	revision = "0000000000000000000000000000000000000000"
	builtAt  = "1970-01-01T00:00:00Z"
)

func main() {
	config, err := candidate.LoadConfig()
	if err != nil {
		slog.Error("independent candidate configuration rejected", "error", err)
		os.Exit(1)
	}
	server := candidate.NewHTTPServer(config, candidate.Build{Release: release, Revision: revision, BuiltAt: builtAt})
	slog.Info("independent candidate scaffold listening", "address", config.ListenAddr, "ready", false)
	if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		slog.Error("independent candidate scaffold stopped", "error", err)
		os.Exit(1)
	}
}

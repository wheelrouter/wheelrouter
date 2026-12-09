// Package operatorruntime contains explicit, operator-only compositions that
// remain separate from the product runtime and its session/API-key boundary.
package operatorruntime

import (
	"errors"
	"net/http"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/persistence"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageaudit"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageaudithttp"
)

var ErrInvalidConfiguration = errors.New("invalid operator runtime configuration")

// PostgresUsageAuditDependencies are trusted process dependencies. In
// particular, OperatorAuthenticator must be backed by an operator credential
// or verified client identity; ordinary product sessions and API keys are not
// consumed anywhere in this composition.
type PostgresUsageAuditDependencies struct {
	Authenticator     usageaudithttp.OperatorAuthenticator
	ManualReviewAfter time.Duration
	Now               func() time.Time
}

// PostgresUsageAuditComposition exposes only the pending-usage operator read
// endpoint. Construction performs no database I/O and mounts no default
// product, provider, retry, or mutation surface.
type PostgresUsageAuditComposition struct {
	Handler http.Handler
}

func NewPostgresUsageAuditComposition(database *persistence.OpenPostgresDatabase, dependencies PostgresUsageAuditDependencies) (*PostgresUsageAuditComposition, error) {
	if database == nil || dependencies.Authenticator == nil || dependencies.ManualReviewAfter <= 0 || dependencies.Now == nil {
		return nil, ErrInvalidConfiguration
	}
	reader, err := persistence.NewPostgresUsageAuditReader(database)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	service, err := usageaudit.NewService(reader, dependencies.ManualReviewAfter, dependencies.Now)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	handler, err := usageaudithttp.NewHandler(dependencies.Authenticator, service)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	return &PostgresUsageAuditComposition{Handler: handler}, nil
}

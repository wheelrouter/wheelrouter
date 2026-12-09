package operatorruntime

import (
	"net/http"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/persistence"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageaudit"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageaudithttp"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usagerecovery"
)

type PostgresOperatorDependencies struct {
	Authenticator     usageaudithttp.OperatorPrincipalAuthenticator
	DecisionIDs       usageaudithttp.DecisionIDResolver
	ManualReviewAfter time.Duration
	Now               func() time.Time
}

// PostgresOperatorComposition explicitly combines the read-only pending audit
// and its recovery command. It remains disconnected from productruntime and
// the default server.
type PostgresOperatorComposition struct {
	Handler http.Handler
}

func NewPostgresOperatorComposition(database *persistence.OpenPostgresDatabase, dependencies PostgresOperatorDependencies) (*PostgresOperatorComposition, error) {
	if database == nil || dependencies.Authenticator == nil || dependencies.DecisionIDs == nil || dependencies.ManualReviewAfter <= 0 || dependencies.Now == nil {
		return nil, ErrInvalidConfiguration
	}
	reader, err := persistence.NewPostgresUsageAuditReader(database)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	auditService, err := usageaudit.NewService(reader, dependencies.ManualReviewAfter, dependencies.Now)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	readAuthenticator, err := usageaudithttp.AsReadOnlyAuthenticator(dependencies.Authenticator)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	auditHandler, err := usageaudithttp.NewHandler(readAuthenticator, auditService)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	recoveryRepository, err := persistence.NewPostgresUsageRecoveryRepository(database)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	recoveryService, err := usagerecovery.NewService(recoveryRepository, dependencies.Now)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	recoveryHandler, err := usageaudithttp.NewMutationHandler(dependencies.Authenticator, dependencies.DecisionIDs, recoveryService)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	return &PostgresOperatorComposition{Handler: operatorHandler{audit: auditHandler, recovery: recoveryHandler}}, nil
}

type operatorHandler struct {
	audit    http.Handler
	recovery http.Handler
}

func (handler operatorHandler) ServeHTTP(w http.ResponseWriter, request *http.Request) {
	switch request.URL.Path {
	case usageaudithttp.CollectionPath:
		handler.audit.ServeHTTP(w, request)
	case usageaudithttp.RecoveryPath:
		handler.recovery.ServeHTTP(w, request)
	default:
		http.NotFound(w, request)
	}
}

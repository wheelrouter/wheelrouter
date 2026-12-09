// Package productruntime provides the independent candidate's explicit,
// opt-in product route composition. The default runtime remains operational
// and read-only; callers must deliberately construct this handler and supply
// every product dependency.
package productruntime

import (
	"errors"
	"net/http"
	"strings"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/accounthttp"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/accountregistration"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/apikeyhttp"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/runtime"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/sessionauth"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/sessionhttp"
)

var ErrInvalidConfiguration = errors.New("invalid product runtime configuration")

type Dependencies struct {
	Registrar            accountregistration.AccountRegistrar
	SubjectManager       accounthttp.SubjectManager
	APIKeyManager        apikeyhttp.APIKeyManager
	SessionCredentials   sessionhttp.CredentialAuthenticator
	SessionAuthenticator sessionauth.Authenticator
	SessionRequestPolicy sessionauth.RequestPolicy
	SessionManager       sessionhttp.SessionManager
	Readiness            runtime.ReadinessDependencies
}

// NewHandler constructs all product boundaries before exposing any route. A
// missing dependency returns a nil handler and a stable error; there is no
// partially mounted product runtime.
func NewHandler(config runtime.Config, build runtime.Build, dependencies Dependencies) (http.Handler, error) {
	return newHandler(config, build, dependencies, nil)
}

// NewHandlerWithModels is an explicit opt-in composition. The ordinary
// product handler and default runtime continue to leave /v1/models unmounted.
func NewHandlerWithModels(config runtime.Config, build runtime.Build, dependencies Dependencies, models http.Handler) (http.Handler, error) {
	if models == nil {
		return nil, ErrInvalidConfiguration
	}
	return newHandler(config, build, dependencies, models)
}

func newHandler(config runtime.Config, build runtime.Build, dependencies Dependencies, models http.Handler) (http.Handler, error) {
	registrationHandler, err := accountregistration.NewHandler(dependencies.Registrar)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	boundary, err := sessionauth.NewBoundary(dependencies.SessionAuthenticator, dependencies.SessionRequestPolicy)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	resolver := sessionauth.ContextResolver{}
	accountHandler, err := accounthttp.NewHandler(resolver, dependencies.SubjectManager)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	keyHandler, err := apikeyhttp.NewHandler(resolver, dependencies.APIKeyManager)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	sessionHandler, err := sessionhttp.NewHandler(dependencies.SessionCredentials, resolver, dependencies.SessionManager)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}

	return &handler{
		operational:       runtime.NewHandlerWithReadiness(config, build, dependencies.Readiness),
		registration:      registrationHandler,
		account:           accountHandler,
		protectedAccount:  boundary.Wrap(accountHandler),
		keys:              keyHandler,
		protectedKeys:     boundary.Wrap(keyHandler),
		sessions:          sessionHandler,
		protectedSessions: boundary.Wrap(sessionHandler),
		models:            models,
	}, nil
}

type handler struct {
	operational       http.Handler
	registration      http.Handler
	account           http.Handler
	protectedAccount  http.Handler
	keys              http.Handler
	protectedKeys     http.Handler
	sessions          http.Handler
	protectedSessions http.Handler
	models            http.Handler
}

func (router *handler) ServeHTTP(w http.ResponseWriter, request *http.Request) {
	path := request.URL.EscapedPath()
	switch {
	case path == "/healthz", path == "/readyz", path == "/version":
		router.operational.ServeHTTP(w, request)
	case path == accountregistration.Path:
		router.registration.ServeHTTP(w, request)
	case path == accounthttp.Path:
		if request.Method == http.MethodGet || request.Method == http.MethodDelete {
			router.protectedAccount.ServeHTTP(w, request)
			return
		}
		router.account.ServeHTTP(w, request)
	case path == apikeyhttp.CollectionPath || strings.HasPrefix(path, apikeyhttp.CollectionPath+"/"):
		if keyRouteIsProtected(path, request.Method) {
			router.protectedKeys.ServeHTTP(w, request)
			return
		}
		router.keys.ServeHTTP(w, request)
	case path == sessionhttp.CollectionPath:
		if request.Method == http.MethodDelete {
			router.protectedSessions.ServeHTTP(w, request)
			return
		}
		router.sessions.ServeHTTP(w, request)
	case path == sessionhttp.CurrentPath:
		if request.Method == http.MethodDelete {
			router.protectedSessions.ServeHTTP(w, request)
			return
		}
		router.sessions.ServeHTTP(w, request)
	case path == "/v1/models" && router.models != nil:
		router.models.ServeHTTP(w, request)
	default:
		http.NotFound(w, request)
	}
}

func keyRouteIsProtected(path, method string) bool {
	if path == apikeyhttp.CollectionPath {
		return method == http.MethodGet || method == http.MethodPost
	}
	return method == http.MethodDelete
}

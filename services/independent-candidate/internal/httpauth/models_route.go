package httpauth

import (
	"context"
	"encoding/json"
	"net/http"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/modelcatalog"
)

const ModelsPath = "/v1/models"

type CatalogAuthenticator interface {
	AuthenticateCatalog(context.Context, string, identity.Scope) (identity.AuthorizedAPIKey, error)
}

type AuthorizedModelCatalog interface {
	ListAuthorized(context.Context, identity.AccessPolicy) ([]modelcatalog.Model, error)
}

type protectedModelsHandler struct {
	authenticator CatalogAuthenticator
	catalog       AuthorizedModelCatalog
	scope         identity.Scope
}

// NewProtectedModelsHandler exposes a configured discovery snapshot. The
// `availability` value in every result is deliberately `configured`; this
// route performs no provider health or availability call.
func NewProtectedModelsHandler(authenticator CatalogAuthenticator, catalog AuthorizedModelCatalog) (http.Handler, error) {
	if authenticator == nil || catalog == nil {
		return nil, ErrInvalidConfiguration
	}
	scope, err := identity.ParseScope("models:read")
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	return &protectedModelsHandler{authenticator: authenticator, catalog: catalog, scope: scope}, nil
}

func (handler *protectedModelsHandler) ServeHTTP(w http.ResponseWriter, request *http.Request) {
	setSecurityHeaders(w.Header())
	if request.URL.EscapedPath() != ModelsPath {
		http.NotFound(w, request)
		return
	}
	if request.Method != http.MethodGet {
		w.Header().Set("Allow", http.MethodGet)
		writeRouteError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Method not allowed")
		return
	}
	credential, ok := bearerCredential(request.Header)
	if !ok {
		writeUnauthorized(w)
		return
	}
	authorized, err := handler.authenticator.AuthenticateCatalog(request.Context(), credential, handler.scope)
	if err != nil {
		writeUnauthorized(w)
		return
	}
	if _, err := identity.ParseSubjectID(string(authorized.SubjectID)); err != nil {
		writeUnauthorized(w)
		return
	}
	if _, err := identity.ParseKeyID(string(authorized.ID)); err != nil {
		writeUnauthorized(w)
		return
	}
	models, err := handler.catalog.ListAuthorized(request.Context(), authorized.Policy)
	if err != nil {
		writeRouteError(w, http.StatusServiceUnavailable, "catalog_unavailable", "Model catalog unavailable")
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_ = json.NewEncoder(w).Encode(struct {
		Object string               `json:"object"`
		Data   []modelcatalog.Model `json:"data"`
	}{Object: "list", Data: models})
}

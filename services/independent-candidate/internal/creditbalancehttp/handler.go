// Package creditbalancehttp provides an unmounted, session-owned, read-only
// customer credit balance boundary.
package creditbalancehttp

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/creditledger"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

const (
	Path           = "/v1/credits/balance"
	responseObject = "wheelrouter.credit_balance.v1"
)

var ErrInvalidConfiguration = errors.New("invalid credit balance HTTP configuration")

// SubjectResolver accepts context only so request metadata cannot nominate an
// account owner. Production callers use sessionauth.ContextResolver.
type SubjectResolver interface {
	ResolveSubject(context.Context) (identity.SubjectID, error)
}

type BalanceReader interface {
	Balance(context.Context, identity.SubjectID) (int64, error)
}

var _ BalanceReader = (*creditledger.Service)(nil)

type Handler struct {
	subjects SubjectResolver
	credits  BalanceReader
}

func NewHandler(subjects SubjectResolver, credits BalanceReader) (*Handler, error) {
	if subjects == nil || credits == nil {
		return nil, ErrInvalidConfiguration
	}
	return &Handler{subjects: subjects, credits: credits}, nil
}

func (handler *Handler) ServeHTTP(w http.ResponseWriter, request *http.Request) {
	setSecurityHeaders(w.Header())
	if request.URL.Path != Path || request.URL.EscapedPath() != Path {
		http.NotFound(w, request)
		return
	}
	if request.Method != http.MethodGet {
		w.Header().Set("Allow", http.MethodGet)
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Method not allowed")
		return
	}
	if request.URL.RawQuery != "" || request.URL.ForceQuery || hasBody(request) {
		writeError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
		return
	}

	subjectID, err := handler.subjects.ResolveSubject(request.Context())
	parsed, parseErr := identity.ParseSubjectID(string(subjectID))
	if err != nil || parseErr != nil || parsed != subjectID {
		writeUnauthorized(w)
		return
	}
	balance, err := handler.credits.Balance(request.Context(), subjectID)
	if err != nil || balance < 0 {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return
	}
	writeJSON(w, http.StatusOK, balanceResponse{Object: responseObject, BalanceMicroUSD: balance})
}

func hasBody(request *http.Request) bool {
	return request.ContentLength != 0 || len(request.TransferEncoding) != 0 ||
		(request.Body != nil && request.Body != http.NoBody) || len(request.Header.Values("Content-Type")) != 0
}

type balanceResponse struct {
	Object          string `json:"object"`
	BalanceMicroUSD int64  `json:"balance_micro_usd"`
}

func setSecurityHeaders(header http.Header) {
	header.Set("Cache-Control", "no-store")
	header.Set("Pragma", "no-cache")
	header.Set("X-Content-Type-Options", "nosniff")
	header.Set("Referrer-Policy", "no-referrer")
}

func writeUnauthorized(w http.ResponseWriter) {
	w.Header().Set("WWW-Authenticate", `Session realm="wheelrouter"`)
	writeError(w, http.StatusUnauthorized, "unauthorized", "Unauthorized")
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]any{"error": map[string]string{"code": code, "message": message}})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

// Package apikeyhttp provides an unmounted, owner-scoped API-key management
// boundary for the independent candidate.
package apikeyhttp

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strings"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

const (
	CollectionPath      = "/v1/keys"
	keyPathPrefix       = CollectionPath + "/"
	maxRequestBodyBytes = int64(8 * 1024)
	keyObject           = "wheelrouter.api-key.v1"
	listObject          = "list"
)

var ErrInvalidConfiguration = errors.New("invalid API key HTTP configuration")

// SubjectResolver is a trusted authentication seam. It receives context only,
// so browser-controlled request headers can never nominate an owner subject.
type SubjectResolver interface {
	ResolveSubject(context.Context) (identity.SubjectID, error)
}

type APIKeyManager interface {
	Create(context.Context, identity.SubjectID, identity.AccessPolicy) (identity.CreatedAPIKey, error)
	List(context.Context, identity.SubjectID) ([]identity.APIKeySummary, error)
	Revoke(context.Context, identity.SubjectID, identity.KeyID) (identity.APIKeySummary, error)
}

var _ APIKeyManager = (*identity.APIKeyService)(nil)

type Handler struct {
	subjects SubjectResolver
	keys     APIKeyManager
}

func NewHandler(subjects SubjectResolver, keys APIKeyManager) (*Handler, error) {
	if subjects == nil || keys == nil {
		return nil, ErrInvalidConfiguration
	}
	return &Handler{subjects: subjects, keys: keys}, nil
}

func (handler *Handler) ServeHTTP(w http.ResponseWriter, request *http.Request) {
	setSecurityHeaders(w.Header())
	path := request.URL.EscapedPath()
	if path != request.URL.Path {
		http.NotFound(w, request)
		return
	}
	if path == CollectionPath {
		switch request.Method {
		case http.MethodPost:
			handler.create(w, request)
		case http.MethodGet:
			handler.list(w, request)
		default:
			w.Header().Set("Allow", http.MethodGet+", "+http.MethodPost)
			writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Method not allowed")
		}
		return
	}
	if strings.HasPrefix(path, keyPathPrefix) {
		keyID, err := identity.ParseKeyID(strings.TrimPrefix(path, keyPathPrefix))
		if err != nil || strings.Contains(strings.TrimPrefix(path, keyPathPrefix), "/") {
			http.NotFound(w, request)
			return
		}
		if request.Method != http.MethodDelete {
			w.Header().Set("Allow", http.MethodDelete)
			writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Method not allowed")
			return
		}
		handler.revoke(w, request, keyID)
		return
	}
	http.NotFound(w, request)
}

func (handler *Handler) create(w http.ResponseWriter, request *http.Request) {
	if request.URL.RawQuery != "" {
		writeError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
		return
	}
	subjectID, ok := handler.resolveSubject(w, request.Context())
	if !ok {
		return
	}
	policy, err := readCreatePolicy(request)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
		return
	}
	created, err := handler.keys.Create(request.Context(), subjectID, policy)
	if err != nil {
		if errors.Is(err, identity.ErrInvalid) {
			writeError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
			return
		}
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return
	}
	if created.Plaintext == "" || !validKeySummary(identity.APIKeySummary{
		ID: created.Key.ID, SubjectID: created.Key.SubjectID, Prefix: created.Key.Prefix,
		Status: created.Key.Status, Policy: created.Key.Policy, CreatedAt: created.Key.CreatedAt,
	}, subjectID, created.Key.ID, identity.KeyActive) {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return
	}
	writeJSON(w, http.StatusCreated, createdKeyResponse(created))
}

func (handler *Handler) list(w http.ResponseWriter, request *http.Request) {
	if request.URL.RawQuery != "" || hasBody(request) {
		writeError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
		return
	}
	subjectID, ok := handler.resolveSubject(w, request.Context())
	if !ok {
		return
	}
	keys, err := handler.keys.List(request.Context(), subjectID)
	if err != nil {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return
	}
	data := make([]keySummaryResponse, len(keys))
	for index, key := range keys {
		if !validKeySummary(key, subjectID, key.ID, key.Status) {
			writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
			return
		}
		data[index] = summaryResponse(key)
	}
	writeJSON(w, http.StatusOK, map[string]any{"object": listObject, "data": data})
}

func (handler *Handler) revoke(w http.ResponseWriter, request *http.Request, keyID identity.KeyID) {
	if request.URL.RawQuery != "" || hasBody(request) {
		writeError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
		return
	}
	subjectID, ok := handler.resolveSubject(w, request.Context())
	if !ok {
		return
	}
	key, err := handler.keys.Revoke(request.Context(), subjectID, keyID)
	if err != nil {
		if errors.Is(err, identity.ErrUnauthorized) || errors.Is(err, identity.ErrInvalid) {
			writeError(w, http.StatusNotFound, "not_found", "API key not found")
			return
		}
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return
	}
	if !validKeySummary(key, subjectID, keyID, identity.KeyRevoked) {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return
	}
	writeJSON(w, http.StatusOK, summaryResponse(key))
}

func (handler *Handler) resolveSubject(w http.ResponseWriter, ctx context.Context) (identity.SubjectID, bool) {
	subjectID, err := handler.subjects.ResolveSubject(ctx)
	if err != nil {
		writeUnauthorized(w)
		return "", false
	}
	parsed, err := identity.ParseSubjectID(string(subjectID))
	if err != nil {
		writeUnauthorized(w)
		return "", false
	}
	return parsed, true
}

type createPolicyRequest struct {
	allScopes   bool
	scopes      []string
	modelAllow  *[]string
	maximumCost *int64
	scopesSeen  bool
}

func readCreatePolicy(request *http.Request) (identity.AccessPolicy, error) {
	if request.Body == nil || request.ContentLength > maxRequestBodyBytes || !validJSONContentType(request.Header) {
		return identity.AccessPolicy{}, identity.ErrInvalid
	}
	body, err := io.ReadAll(io.LimitReader(request.Body, maxRequestBodyBytes+1))
	if err != nil || len(body) == 0 || int64(len(body)) > maxRequestBodyBytes {
		return identity.AccessPolicy{}, identity.ErrInvalid
	}
	fields, err := decodeUniqueObject(body)
	if err != nil {
		return identity.AccessPolicy{}, identity.ErrInvalid
	}
	var payload createPolicyRequest
	for name, value := range fields {
		switch name {
		case "all_scopes":
			if json.Unmarshal(value, &payload.allScopes) != nil {
				return identity.AccessPolicy{}, identity.ErrInvalid
			}
		case "scopes":
			payload.scopesSeen = true
			if json.Unmarshal(value, &payload.scopes) != nil || payload.scopes == nil {
				return identity.AccessPolicy{}, identity.ErrInvalid
			}
		case "model_allowlist":
			var models []string
			if json.Unmarshal(value, &models) != nil || models == nil {
				return identity.AccessPolicy{}, identity.ErrInvalid
			}
			payload.modelAllow = &models
		case "max_request_cost_micro_usd":
			var maximum int64
			if json.Unmarshal(value, &maximum) != nil {
				return identity.AccessPolicy{}, identity.ErrInvalid
			}
			payload.maximumCost = &maximum
		default:
			return identity.AccessPolicy{}, identity.ErrInvalid
		}
	}
	if payload.allScopes {
		if payload.scopesSeen && len(payload.scopes) != 0 {
			return identity.AccessPolicy{}, identity.ErrInvalid
		}
	} else if !payload.scopesSeen || len(payload.scopes) == 0 {
		return identity.AccessPolicy{}, identity.ErrInvalid
	}
	scopes := make([]identity.Scope, len(payload.scopes))
	for index, raw := range payload.scopes {
		scope, err := identity.ParseScope(raw)
		if err != nil {
			return identity.AccessPolicy{}, identity.ErrInvalid
		}
		scopes[index] = scope
	}
	policy := identity.AccessPolicy{Scopes: identity.ScopeGrant{All: payload.allScopes, Values: scopes}}
	if payload.modelAllow != nil || payload.maximumCost != nil {
		policy.Restrictions = &identity.Restrictions{MaxRequestCostMicroUSD: payload.maximumCost}
		if payload.modelAllow != nil {
			policy.Restrictions.ModelAllowlist = &identity.ModelAllowlist{Values: append([]string(nil), (*payload.modelAllow)...)}
		}
	}
	return policy, nil
}

func decodeUniqueObject(body []byte) (map[string]json.RawMessage, error) {
	decoder := json.NewDecoder(bytes.NewReader(body))
	token, err := decoder.Token()
	if err != nil || token != json.Delim('{') {
		return nil, identity.ErrInvalid
	}
	fields := make(map[string]json.RawMessage)
	for decoder.More() {
		nameToken, err := decoder.Token()
		name, ok := nameToken.(string)
		if err != nil || !ok {
			return nil, identity.ErrInvalid
		}
		if _, duplicate := fields[name]; duplicate {
			return nil, identity.ErrInvalid
		}
		var value json.RawMessage
		if decoder.Decode(&value) != nil {
			return nil, identity.ErrInvalid
		}
		fields[name] = value
	}
	if token, err = decoder.Token(); err != nil || token != json.Delim('}') {
		return nil, identity.ErrInvalid
	}
	var trailing any
	if err := decoder.Decode(&trailing); !errors.Is(err, io.EOF) {
		return nil, identity.ErrInvalid
	}
	return fields, nil
}

func validJSONContentType(header http.Header) bool {
	values := header.Values("Content-Type")
	if len(values) != 1 {
		return false
	}
	mediaType, parameters, err := mime.ParseMediaType(values[0])
	if err != nil || mediaType != "application/json" {
		return false
	}
	for name, value := range parameters {
		if !strings.EqualFold(name, "charset") || !strings.EqualFold(value, "utf-8") {
			return false
		}
	}
	return true
}

func hasBody(request *http.Request) bool {
	return (request.Body != nil && request.Body != http.NoBody) || request.ContentLength != 0
}

func validKeySummary(summary identity.APIKeySummary, subjectID identity.SubjectID, keyID identity.KeyID, status identity.KeyStatus) bool {
	if _, err := identity.ParseKeyID(string(summary.ID)); err != nil || summary.ID != keyID || summary.SubjectID != subjectID || summary.Status != status || len(summary.Prefix) != 16 || summary.CreatedAt.IsZero() {
		return false
	}
	if status == identity.KeyActive {
		return summary.RevokedAt == nil
	}
	return status == identity.KeyRevoked && summary.RevokedAt != nil && !summary.RevokedAt.Before(summary.CreatedAt)
}

type policyResponse struct {
	AllScopes              bool     `json:"all_scopes"`
	Scopes                 []string `json:"scopes"`
	ModelAllowlist         []string `json:"model_allowlist,omitempty"`
	MaxRequestCostMicroUSD *int64   `json:"max_request_cost_micro_usd,omitempty"`
}

type keySummaryResponse struct {
	Object    string             `json:"object"`
	ID        identity.KeyID     `json:"id"`
	Prefix    string             `json:"prefix"`
	Status    identity.KeyStatus `json:"status"`
	Policy    policyResponse     `json:"policy"`
	CreatedAt time.Time          `json:"created_at"`
	RevokedAt *time.Time         `json:"revoked_at,omitempty"`
}

type createKeyResponse struct {
	keySummaryResponse
	Plaintext string `json:"plaintext_key"`
}

func createdKeyResponse(created identity.CreatedAPIKey) createKeyResponse {
	return createKeyResponse{keySummaryResponse: summaryResponse(identity.APIKeySummary{
		ID: created.Key.ID, SubjectID: created.Key.SubjectID, Prefix: created.Key.Prefix,
		Status: created.Key.Status, Policy: created.Key.Policy, CreatedAt: created.Key.CreatedAt,
	}), Plaintext: created.Plaintext}
}

func summaryResponse(summary identity.APIKeySummary) keySummaryResponse {
	scopes := make([]string, len(summary.Policy.Scopes.Values))
	for index, scope := range summary.Policy.Scopes.Values {
		scopes[index] = string(scope)
	}
	policy := policyResponse{AllScopes: summary.Policy.Scopes.All, Scopes: scopes}
	if summary.Policy.Restrictions != nil {
		policy.MaxRequestCostMicroUSD = summary.Policy.Restrictions.MaxRequestCostMicroUSD
		if allowlist := summary.Policy.Restrictions.ModelAllowlist; allowlist != nil {
			policy.ModelAllowlist = append([]string(nil), allowlist.Values...)
		}
	}
	createdAt := summary.CreatedAt.UTC()
	var revokedAt *time.Time
	if summary.RevokedAt != nil {
		value := summary.RevokedAt.UTC()
		revokedAt = &value
	}
	return keySummaryResponse{
		Object: keyObject, ID: summary.ID, Prefix: summary.Prefix, Status: summary.Status,
		Policy: policy, CreatedAt: createdAt, RevokedAt: revokedAt,
	}
}

func setSecurityHeaders(header http.Header) {
	header.Set("Cache-Control", "no-store")
	header.Set("Pragma", "no-cache")
	header.Set("X-Content-Type-Options", "nosniff")
	header.Set("Referrer-Policy", "no-referrer")
}

func writeUnauthorized(w http.ResponseWriter) {
	w.Header().Set("WWW-Authenticate", `Bearer realm="wheelrouter"`)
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

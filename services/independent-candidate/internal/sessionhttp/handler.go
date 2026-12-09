// Package sessionhttp provides an unmounted browser-session transport boundary
// for the independent candidate.
package sessionhttp

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

const (
	CollectionPath      = "/v1/sessions"
	CurrentPath         = CollectionPath + "/current"
	CookieName          = "__Host-wheelrouter_session"
	maxAuthorizationLen = 4096
	maxRequestBodyBytes = int64(1024)
	responseObject      = "wheelrouter.session.v1"
	sessionLifetime     = 30 * 24 * time.Hour
)

var ErrInvalidConfiguration = errors.New("invalid session HTTP configuration")

// CredentialAuthenticator validates credential material. Unlike an identity
// header, the bearer value is proof of authority rather than an owner claim.
type CredentialAuthenticator interface {
	Authenticate(context.Context, string, identity.AuthenticationRequirements) (identity.AuthorizedAPIKey, error)
}

var _ CredentialAuthenticator = (*identity.APIKeyService)(nil)

type SubjectResolver interface {
	ResolveSession(context.Context) (identity.AuthenticatedSession, error)
}

type SessionManager interface {
	Create(context.Context, identity.SubjectID, time.Time) (identity.CreatedSession, error)
	Revoke(context.Context, identity.SubjectID, identity.SessionID) (identity.SessionSummary, error)
	RevokeAll(context.Context, identity.SubjectID) error
}

var _ SessionManager = (*identity.SessionService)(nil)

type Handler struct {
	credentials CredentialAuthenticator
	subjects    SubjectResolver
	sessions    SessionManager
	now         func() time.Time
}

func NewHandler(credentials CredentialAuthenticator, subjects SubjectResolver, sessions SessionManager) (*Handler, error) {
	if credentials == nil || subjects == nil || sessions == nil {
		return nil, ErrInvalidConfiguration
	}
	return &Handler{credentials: credentials, subjects: subjects, sessions: sessions, now: time.Now}, nil
}

func (handler *Handler) ServeHTTP(w http.ResponseWriter, request *http.Request) {
	setSecurityHeaders(w.Header())
	path := request.URL.EscapedPath()
	if path != request.URL.Path {
		http.NotFound(w, request)
		return
	}
	switch path {
	case CollectionPath:
		switch request.Method {
		case http.MethodPost:
			handler.create(w, request)
		case http.MethodDelete:
			handler.revokeAll(w, request)
		default:
			w.Header().Set("Allow", http.MethodPost+", "+http.MethodDelete)
			writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Method not allowed")
		}
	case CurrentPath:
		if request.Method != http.MethodDelete {
			w.Header().Set("Allow", http.MethodDelete)
			writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Method not allowed")
			return
		}
		handler.revokeCurrent(w, request)
	default:
		http.NotFound(w, request)
	}
}

func (handler *Handler) create(w http.ResponseWriter, request *http.Request) {
	if !validEmptyRequest(request) {
		writeError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
		return
	}
	credential, ok := readBearerCredential(request.Header)
	if !ok {
		writeUnauthorized(w)
		return
	}
	authorized, err := handler.credentials.Authenticate(request.Context(), credential, identity.AuthenticationRequirements{
		RequiredScope: identity.ScopeSessionCreate,
	})
	if err != nil || !validAuthorizedKey(authorized) {
		writeUnauthorized(w)
		return
	}
	now := handler.now().UTC()
	if now.IsZero() {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return
	}
	expiresAt := now.Add(sessionLifetime)
	created, err := handler.sessions.Create(request.Context(), authorized.SubjectID, expiresAt)
	if err != nil || !validCreatedSession(created, authorized.SubjectID, expiresAt) {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return
	}
	cookie := sessionCookie(created.Plaintext, created.Session.ExpiresAt)
	if err := cookie.Valid(); err != nil {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return
	}
	http.SetCookie(w, cookie)
	writeJSON(w, http.StatusCreated, sessionResponse{
		Object: responseObject, ID: created.Session.ID, ExpiresAt: created.Session.ExpiresAt.UTC(),
	})
}

func (handler *Handler) revokeCurrent(w http.ResponseWriter, request *http.Request) {
	authenticated, ok := handler.resolveSession(w, request)
	if !ok {
		return
	}
	summary, err := handler.sessions.Revoke(request.Context(), authenticated.SubjectID, authenticated.ID)
	if err != nil || !validRevokedSession(summary, authenticated) {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return
	}
	expireSessionCookie(w)
	w.WriteHeader(http.StatusNoContent)
}

func (handler *Handler) revokeAll(w http.ResponseWriter, request *http.Request) {
	authenticated, ok := handler.resolveSession(w, request)
	if !ok {
		return
	}
	if err := handler.sessions.RevokeAll(request.Context(), authenticated.SubjectID); err != nil {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return
	}
	expireSessionCookie(w)
	w.WriteHeader(http.StatusNoContent)
}

func (handler *Handler) resolveSession(w http.ResponseWriter, request *http.Request) (identity.AuthenticatedSession, bool) {
	if !validEmptyRequest(request) {
		writeError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
		return identity.AuthenticatedSession{}, false
	}
	authenticated, err := handler.subjects.ResolveSession(request.Context())
	if err != nil || !validSubjectID(authenticated.SubjectID) || !validSessionID(authenticated.ID) {
		writeUnauthorized(w)
		return identity.AuthenticatedSession{}, false
	}
	return authenticated, true
}

func validEmptyRequest(request *http.Request) bool {
	if request.URL.RawQuery != "" || len(request.Header.Values("Content-Type")) != 0 || request.ContentLength > maxRequestBodyBytes {
		return false
	}
	if request.Body == nil || request.Body == http.NoBody {
		return true
	}
	body, err := io.ReadAll(io.LimitReader(request.Body, maxRequestBodyBytes+1))
	return err == nil && len(body) == 0
}

func readBearerCredential(header http.Header) (string, bool) {
	values := header.Values("Authorization")
	if len(values) != 1 || len(values[0]) > maxAuthorizationLen || !strings.HasPrefix(values[0], "Bearer ") {
		return "", false
	}
	credential := strings.TrimPrefix(values[0], "Bearer ")
	if credential == "" || strings.TrimSpace(credential) != credential {
		return "", false
	}
	equals := false
	for _, character := range credential {
		if character == '=' {
			equals = true
			continue
		}
		if equals || !isBearerCharacter(character) {
			return "", false
		}
	}
	return credential, true
}

func isBearerCharacter(character rune) bool {
	return (character >= 'a' && character <= 'z') || (character >= 'A' && character <= 'Z') ||
		(character >= '0' && character <= '9') || strings.ContainsRune("-._~+/", character)
}

func validSubjectID(subjectID identity.SubjectID) bool {
	parsed, err := identity.ParseSubjectID(string(subjectID))
	return err == nil && parsed == subjectID
}

func validAuthorizedKey(key identity.AuthorizedAPIKey) bool {
	parsedID, err := identity.ParseKeyID(string(key.ID))
	return err == nil && parsedID == key.ID && validSubjectID(key.SubjectID)
}

func validSessionID(sessionID identity.SessionID) bool {
	parsed, err := identity.ParseSessionID(string(sessionID))
	return err == nil && parsed == sessionID
}

func validCreatedSession(created identity.CreatedSession, subjectID identity.SubjectID, expiresAt time.Time) bool {
	session := created.Session
	if !validSessionID(session.ID) || session.SubjectID != subjectID || session.Status != identity.SessionActive ||
		session.RevokedAt != nil || session.CreatedAt.IsZero() || !session.ExpiresAt.Equal(expiresAt) ||
		!validCookieToken(created.Plaintext) || len(session.Prefix) != 16 || len(created.Plaintext) < len(session.Prefix) {
		return false
	}
	presentedDigest := sha256.Sum256([]byte(created.Plaintext))
	return subtle.ConstantTimeCompare(session.TokenDigest[:], presentedDigest[:]) == 1 &&
		subtle.ConstantTimeCompare([]byte(session.Prefix), []byte(created.Plaintext[:len(session.Prefix)])) == 1
}

func validRevokedSession(summary identity.SessionSummary, authenticated identity.AuthenticatedSession) bool {
	return summary.ID == authenticated.ID && summary.SubjectID == authenticated.SubjectID &&
		summary.Status == identity.SessionRevoked && summary.RevokedAt != nil &&
		!summary.CreatedAt.IsZero() && summary.ExpiresAt.After(summary.CreatedAt) &&
		!summary.RevokedAt.Before(summary.CreatedAt)
}

func validCookieToken(value string) bool {
	if len(value) < 32 || len(value) > 512 {
		return false
	}
	for _, character := range value {
		if !isBearerCharacter(character) || character == '+' || character == '/' {
			return false
		}
	}
	return true
}

func sessionCookie(token string, expiresAt time.Time) *http.Cookie {
	return &http.Cookie{
		Name: CookieName, Value: token, Path: "/", Expires: expiresAt.UTC(),
		HttpOnly: true, Secure: true, SameSite: http.SameSiteLaxMode,
	}
}

// NewCookie exposes the single browser-session cookie policy to other trusted
// authentication transports, preventing recovery and ordinary login from
// drifting to different security attributes.
func NewCookie(token string, expiresAt time.Time) *http.Cookie {
	return sessionCookie(token, expiresAt)
}

func expireSessionCookie(w http.ResponseWriter) {
	cookie := sessionCookie("", time.Unix(1, 0))
	cookie.MaxAge = -1
	http.SetCookie(w, cookie)
}

type sessionResponse struct {
	Object    string             `json:"object"`
	ID        identity.SessionID `json:"id"`
	ExpiresAt time.Time          `json:"expires_at"`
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

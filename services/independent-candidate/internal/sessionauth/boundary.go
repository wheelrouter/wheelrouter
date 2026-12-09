// Package sessionauth provides the unmounted cookie-authentication boundary
// for the independent candidate's browser sessions.
package sessionauth

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strings"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/accounthttp"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/apikeyhttp"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/sessionhttp"
)

const maxSessionTokenLength = 512

var ErrInvalidConfiguration = errors.New("invalid session authentication configuration")

// Authenticator is satisfied directly by identity.SessionService.
type Authenticator interface {
	Authenticate(context.Context, string) (identity.AuthenticatedSession, error)
}

var _ Authenticator = (*identity.SessionService)(nil)

type Boundary struct {
	authenticator  Authenticator
	trustedOrigins map[string]struct{}
}

// RequestPolicy is explicit deployment configuration for browser requests.
// TrustedOrigins must contain canonical HTTP(S) origins without paths.
type RequestPolicy struct {
	TrustedOrigins []string
}

func NewBoundary(authenticator Authenticator, policy RequestPolicy) (*Boundary, error) {
	if authenticator == nil {
		return nil, ErrInvalidConfiguration
	}
	trustedOrigins, ok := parseTrustedOrigins(policy.TrustedOrigins)
	if !ok {
		return nil, ErrInvalidConfiguration
	}
	return &Boundary{authenticator: authenticator, trustedOrigins: trustedOrigins}, nil
}

// Wrap accepts one hardened session cookie, derives its authority from the
// session service, and strips all cookies before invoking downstream code.
func (boundary *Boundary) Wrap(next http.Handler) http.Handler {
	if next == nil {
		next = http.NotFoundHandler()
	}
	return http.HandlerFunc(func(w http.ResponseWriter, request *http.Request) {
		setSecurityHeaders(w.Header())
		if hasForgedIdentityHeaders(request.Header) {
			writeUnauthorized(w)
			return
		}
		token, ok := sessionToken(request.Header)
		if !ok {
			writeUnauthorized(w)
			return
		}
		if !isSafeMethod(request.Method) && !boundary.hasTrustedOriginEvidence(request.Header) {
			writeForbidden(w)
			return
		}
		authenticated, err := boundary.authenticator.Authenticate(request.Context(), token)
		if err != nil || !validAuthenticatedSession(authenticated) {
			writeUnauthorized(w)
			return
		}

		downstream := request.Clone(withAuthenticatedSession(request.Context(), authenticated))
		downstream.Header = request.Header.Clone()
		downstream.Header.Del("Cookie")
		next.ServeHTTP(w, downstream)
	})
}

func parseTrustedOrigins(values []string) (map[string]struct{}, bool) {
	if len(values) == 0 {
		return nil, false
	}
	origins := make(map[string]struct{}, len(values))
	for _, value := range values {
		parsed, err := url.Parse(value)
		if err != nil || parsed.Scheme == "" || parsed.Host == "" || parsed.User != nil || parsed.Opaque != "" ||
			parsed.Path != "" || parsed.RawPath != "" || parsed.RawQuery != "" || parsed.ForceQuery || parsed.Fragment != "" {
			return nil, false
		}
		scheme := strings.ToLower(parsed.Scheme)
		if scheme != "http" && scheme != "https" {
			return nil, false
		}
		canonical := scheme + "://" + strings.ToLower(parsed.Host)
		if value != canonical {
			return nil, false
		}
		if _, exists := origins[canonical]; exists {
			return nil, false
		}
		origins[canonical] = struct{}{}
	}
	return origins, true
}

func isSafeMethod(method string) bool {
	switch method {
	case http.MethodGet, http.MethodHead, http.MethodOptions, http.MethodTrace:
		return true
	default:
		return false
	}
}

func (boundary *Boundary) hasTrustedOriginEvidence(header http.Header) bool {
	origins := header.Values("Origin")
	if len(origins) != 1 {
		return false
	}
	if _, trusted := boundary.trustedOrigins[origins[0]]; !trusted {
		return false
	}
	fetchSites := header.Values("Sec-Fetch-Site")
	return len(fetchSites) == 1 && fetchSites[0] == "same-origin"
}

func sessionToken(header http.Header) (string, bool) {
	values := header.Values("Cookie")
	if len(values) == 0 {
		return "", false
	}
	count := 0
	token := ""
	for _, line := range values {
		for _, rawPart := range strings.Split(line, ";") {
			part := strings.Trim(rawPart, " \t")
			name, value, hasEquals := strings.Cut(part, "=")
			if strings.Trim(name, " \t") != sessionhttp.CookieName {
				continue
			}
			count++
			if name != sessionhttp.CookieName || !hasEquals || value == "" || !validSessionToken(value) {
				return "", false
			}
			token = value
		}
	}
	return token, count == 1
}

func validSessionToken(value string) bool {
	if len(value) < 32 || len(value) > maxSessionTokenLength || !strings.HasPrefix(value, "wrs_ses_") {
		return false
	}
	for _, character := range value {
		if !((character >= 'a' && character <= 'z') || (character >= 'A' && character <= 'Z') ||
			(character >= '0' && character <= '9') || character == '_' || character == '-') {
			return false
		}
	}
	return true
}

func hasForgedIdentityHeaders(header http.Header) bool {
	if len(header.Values("Authorization")) != 0 {
		return true
	}
	for _, name := range []string{
		"X-Subject-ID", "X-User-ID", "X-Session-ID",
		"X-Authenticated-Subject", "X-Authenticated-Session",
	} {
		if len(header.Values(name)) != 0 {
			return true
		}
	}
	return false
}

func validAuthenticatedSession(authenticated identity.AuthenticatedSession) bool {
	subjectID, subjectErr := identity.ParseSubjectID(string(authenticated.SubjectID))
	sessionID, sessionErr := identity.ParseSessionID(string(authenticated.ID))
	return subjectErr == nil && sessionErr == nil && subjectID == authenticated.SubjectID && sessionID == authenticated.ID
}

type authenticatedSessionContextKey struct{}

func withAuthenticatedSession(ctx context.Context, authenticated identity.AuthenticatedSession) context.Context {
	return context.WithValue(ctx, authenticatedSessionContextKey{}, authenticated)
}

func AuthenticatedSessionFromContext(ctx context.Context) (identity.AuthenticatedSession, bool) {
	authenticated, ok := ctx.Value(authenticatedSessionContextKey{}).(identity.AuthenticatedSession)
	if !ok || !validAuthenticatedSession(authenticated) {
		return identity.AuthenticatedSession{}, false
	}
	return authenticated, true
}

// ContextResolver adapts authenticated session context to both session-aware
// and subject-only self-service handlers without consulting request metadata.
type ContextResolver struct{}

func (ContextResolver) ResolveSession(ctx context.Context) (identity.AuthenticatedSession, error) {
	authenticated, ok := AuthenticatedSessionFromContext(ctx)
	if !ok {
		return identity.AuthenticatedSession{}, identity.ErrUnauthorized
	}
	return authenticated, nil
}

func (resolver ContextResolver) ResolveSubject(ctx context.Context) (identity.SubjectID, error) {
	authenticated, err := resolver.ResolveSession(ctx)
	if err != nil {
		return "", err
	}
	return authenticated.SubjectID, nil
}

var (
	_ sessionhttp.SubjectResolver = ContextResolver{}
	_ accounthttp.SubjectResolver = ContextResolver{}
	_ apikeyhttp.SubjectResolver  = ContextResolver{}
)

func setSecurityHeaders(header http.Header) {
	header.Set("Cache-Control", "no-store")
	header.Set("Pragma", "no-cache")
	header.Set("X-Content-Type-Options", "nosniff")
	header.Set("Referrer-Policy", "no-referrer")
}

func writeUnauthorized(w http.ResponseWriter) {
	w.Header().Set("WWW-Authenticate", `Session realm="wheelrouter"`)
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusUnauthorized)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"error": map[string]string{"code": "unauthorized", "message": "Unauthorized"},
	})
}

func writeForbidden(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusForbidden)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"error": map[string]string{"code": "forbidden", "message": "Forbidden"},
	})
}

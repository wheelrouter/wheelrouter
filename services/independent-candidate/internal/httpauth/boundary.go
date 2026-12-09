// Package httpauth provides the transport-only authentication boundary for
// the independent candidate. It is deliberately not wired into the runtime
// server until isolated persistence and endpoint policy exist.
package httpauth

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

var ErrInvalidConfiguration = errors.New("invalid HTTP authentication configuration")

// RequestDescriptor contains only routing metadata. Authorization and other
// browser-controlled headers are intentionally unavailable to policy lookup.
type RequestDescriptor struct {
	Method string
	Path   string
}

type RequestRequirements struct {
	RequiredScope         identity.Scope
	Model                 string
	EstimatedCostMicroUSD int64
}

type RequirementsResolver interface {
	ResolveRequirements(context.Context, RequestDescriptor) (RequestRequirements, error)
}

// APIKeyAuthenticator is satisfied by identity.APIKeyService. Authentication
// derives the subject from the persisted key; HTTP never supplies it.
type APIKeyAuthenticator interface {
	Authenticate(context.Context, string, identity.AuthenticationRequirements) (identity.AuthorizedAPIKey, error)
}

var _ APIKeyAuthenticator = (*identity.APIKeyService)(nil)

type Boundary struct {
	requirements  RequirementsResolver
	authenticator APIKeyAuthenticator
}

func NewBoundary(requirements RequirementsResolver, authenticator APIKeyAuthenticator) (*Boundary, error) {
	if requirements == nil || authenticator == nil {
		return nil, ErrInvalidConfiguration
	}
	return &Boundary{requirements: requirements, authenticator: authenticator}, nil
}

// Wrap authenticates one exact Bearer credential and adds only a
// credential-free AuthorizedAPIKey to the downstream context. It also removes
// Authorization from the cloned downstream request to reduce accidental
// secret logging outside this boundary.
func (boundary *Boundary) Wrap(next http.Handler) http.Handler {
	if next == nil {
		next = http.NotFoundHandler()
	}
	return http.HandlerFunc(func(w http.ResponseWriter, request *http.Request) {
		setSecurityHeaders(w.Header())
		plaintext, ok := bearerCredential(request.Header)
		if !ok {
			writeUnauthorized(w)
			return
		}

		requirements, err := boundary.requirements.ResolveRequirements(request.Context(), RequestDescriptor{
			Method: request.Method,
			Path:   request.URL.Path,
		})
		if err != nil {
			writeUnauthorized(w)
			return
		}
		authorized, err := boundary.authenticator.Authenticate(request.Context(), plaintext, identity.AuthenticationRequirements{
			RequiredScope:         requirements.RequiredScope,
			Model:                 requirements.Model,
			EstimatedCostMicroUSD: requirements.EstimatedCostMicroUSD,
		})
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

		downstream := request.Clone(withAuthorizedAPIKey(request.Context(), authorized))
		downstream.Header = request.Header.Clone()
		downstream.Header.Del("Authorization")
		next.ServeHTTP(w, downstream)
	})
}

type authorizedAPIKeyContextKey struct{}

func withAuthorizedAPIKey(ctx context.Context, authorized identity.AuthorizedAPIKey) context.Context {
	return context.WithValue(ctx, authorizedAPIKeyContextKey{}, cloneAuthorizedAPIKey(authorized))
}

func AuthorizedAPIKeyFromContext(ctx context.Context) (identity.AuthorizedAPIKey, bool) {
	authorized, ok := ctx.Value(authorizedAPIKeyContextKey{}).(identity.AuthorizedAPIKey)
	if !ok {
		return identity.AuthorizedAPIKey{}, false
	}
	return cloneAuthorizedAPIKey(authorized), true
}

func cloneAuthorizedAPIKey(authorized identity.AuthorizedAPIKey) identity.AuthorizedAPIKey {
	cloned := authorized
	cloned.Policy.Scopes.Values = append([]identity.Scope(nil), authorized.Policy.Scopes.Values...)
	if authorized.Policy.Restrictions != nil {
		restrictions := *authorized.Policy.Restrictions
		if maximum := authorized.Policy.Restrictions.MaxRequestCostMicroUSD; maximum != nil {
			value := *maximum
			restrictions.MaxRequestCostMicroUSD = &value
		}
		if allowlist := authorized.Policy.Restrictions.ModelAllowlist; allowlist != nil {
			restrictions.ModelAllowlist = &identity.ModelAllowlist{Values: append([]string(nil), allowlist.Values...)}
		}
		cloned.Policy.Restrictions = &restrictions
	}
	return cloned
}

func bearerCredential(header http.Header) (string, bool) {
	values := header.Values("Authorization")
	if len(values) != 1 {
		return "", false
	}
	value := values[0]
	separator := strings.IndexByte(value, ' ')
	if separator <= 0 || separator != strings.LastIndexByte(value, ' ') || !strings.EqualFold(value[:separator], "Bearer") {
		return "", false
	}
	credential := value[separator+1:]
	if credential == "" {
		return "", false
	}
	padding := false
	for _, char := range credential {
		if char == '=' {
			padding = true
			continue
		}
		if padding || !isBearerTokenCharacter(char) {
			return "", false
		}
	}
	return credential, true
}

func isBearerTokenCharacter(char rune) bool {
	return (char >= 'a' && char <= 'z') || (char >= 'A' && char <= 'Z') ||
		(char >= '0' && char <= '9') || strings.ContainsRune("-._~+/", char)
}

func setSecurityHeaders(header http.Header) {
	header.Set("Cache-Control", "no-store")
	header.Set("Pragma", "no-cache")
	header.Set("X-Content-Type-Options", "nosniff")
	header.Set("Referrer-Policy", "no-referrer")
}

func writeUnauthorized(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("WWW-Authenticate", `Bearer realm="wheelrouter"`)
	w.WriteHeader(http.StatusUnauthorized)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"error": map[string]string{
			"code":    "unauthorized",
			"message": "Unauthorized",
		},
	})
}

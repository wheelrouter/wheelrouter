// Package recoveryhttp provides an unmounted, token-only account-recovery
// exchange boundary for the independent candidate.
package recoveryhttp

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/sessionhttp"
)

const (
	Path                = "/v1/account/recovery/exchange"
	maxRequestBodyBytes = int64(1024)
	sessionLifetime     = 30 * 24 * time.Hour
)

var ErrInvalidConfiguration = errors.New("invalid recovery HTTP configuration")

type ExchangeManager interface {
	Exchange(context.Context, string, time.Time) (identity.CreatedSession, error)
}

// AttemptPartitionResolver obtains an opaque, trusted ingress partition. It
// must not read caller-controlled forwarding headers unless a trusted proxy
// has already canonicalized them. The handler hashes the value before passing
// it to the limiter, so raw network or tenant identifiers are never retained.
type AttemptPartitionResolver interface {
	ResolveRecoveryPartition(*http.Request) (string, error)
}

type PartitionResolverFunc func(*http.Request) (string, error)

func (resolve PartitionResolverFunc) ResolveRecoveryPartition(request *http.Request) (string, error) {
	return resolve(request)
}

type AttemptLimiter interface {
	AllowRecoveryAttempt(context.Context, [sha256.Size]byte, time.Time) (LimitDecision, error)
}

type LimitDecision struct {
	Allowed    bool
	RetryAfter time.Duration
}

var _ ExchangeManager = (*identity.RecoveryExchangeService)(nil)

type Handler struct {
	manager    ExchangeManager
	partitions AttemptPartitionResolver
	limiter    AttemptLimiter
	now        func() time.Time
}

func NewHandler(manager ExchangeManager) (*Handler, error) {
	if manager == nil {
		return nil, ErrInvalidConfiguration
	}
	return &Handler{manager: manager, now: time.Now}, nil
}

// NewRateLimitedHandler constructs the hardened public-delivery boundary.
// Limiting happens before body parsing and before the recovery repository is
// touched, so malformed and valid-looking attempts consume the same budget.
func NewRateLimitedHandler(manager ExchangeManager, partitions AttemptPartitionResolver, limiter AttemptLimiter) (*Handler, error) {
	if manager == nil || partitions == nil || limiter == nil {
		return nil, ErrInvalidConfiguration
	}
	return &Handler{manager: manager, partitions: partitions, limiter: limiter, now: time.Now}, nil
}

func (handler *Handler) ServeHTTP(w http.ResponseWriter, request *http.Request) {
	setSecurityHeaders(w.Header())
	if request.URL.EscapedPath() != request.URL.Path || request.URL.Path != Path {
		http.NotFound(w, request)
		return
	}
	if request.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Method not allowed")
		return
	}
	if handler.limiter != nil && !handler.allowAttempt(w, request) {
		return
	}
	token, ok := readToken(request)
	if !ok || identity.ValidateRecoveryToken(token) != nil {
		writeUnauthorized(w)
		return
	}
	startedAt := handler.now().UTC().Truncate(time.Microsecond)
	if startedAt.IsZero() {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return
	}
	expiresAt := startedAt.Add(sessionLifetime)
	created, err := handler.manager.Exchange(request.Context(), token, expiresAt)
	if errors.Is(err, identity.ErrUnauthorized) {
		writeUnauthorized(w)
		return
	}
	validatedAt := handler.now().UTC().Truncate(time.Microsecond)
	if err != nil || validatedAt.IsZero() || validatedAt.Before(startedAt) || !validCreatedSession(created, validatedAt, expiresAt) {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return
	}
	cookie := sessionhttp.NewCookie(created.Plaintext, created.Session.ExpiresAt)
	if err := cookie.Valid(); err != nil {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return
	}
	http.SetCookie(w, cookie)
	w.WriteHeader(http.StatusNoContent)
}

func (handler *Handler) allowAttempt(w http.ResponseWriter, request *http.Request) bool {
	partition, err := handler.partitions.ResolveRecoveryPartition(request)
	if err != nil || !validPartition(partition) {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return false
	}
	now := handler.now().UTC().Truncate(time.Microsecond)
	if now.IsZero() {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return false
	}
	decision, err := handler.limiter.AllowRecoveryAttempt(request.Context(), sha256.Sum256([]byte(partition)), now)
	if err != nil || (decision.Allowed && decision.RetryAfter != 0) || (!decision.Allowed && decision.RetryAfter <= 0) {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return false
	}
	if decision.Allowed {
		return true
	}
	seconds := int64((decision.RetryAfter + time.Second - 1) / time.Second)
	if seconds < 1 {
		seconds = 1
	}
	w.Header().Set("Retry-After", strconv.FormatInt(seconds, 10))
	writeError(w, http.StatusTooManyRequests, "rate_limited", "Too many requests")
	return false
}

func validPartition(partition string) bool {
	if partition == "" || len(partition) > 256 || strings.TrimSpace(partition) != partition {
		return false
	}
	for _, character := range partition {
		if character < 0x21 || character > 0x7e {
			return false
		}
	}
	return true
}

func readToken(request *http.Request) (string, bool) {
	if request.URL.RawQuery != "" || request.ContentLength > maxRequestBodyBytes || request.Body == nil {
		return "", false
	}
	contentTypes := request.Header.Values("Content-Type")
	if len(contentTypes) != 1 {
		return "", false
	}
	mediaType, parameters, err := mime.ParseMediaType(contentTypes[0])
	if err != nil || mediaType != "application/json" {
		return "", false
	}
	for name, value := range parameters {
		if !strings.EqualFold(name, "charset") || !strings.EqualFold(value, "utf-8") {
			return "", false
		}
	}
	decoder := json.NewDecoder(io.LimitReader(request.Body, maxRequestBodyBytes+1))
	opening, err := decoder.Token()
	if err != nil || opening != json.Delim('{') {
		return "", false
	}
	var token string
	seen := false
	for decoder.More() {
		name, err := decoder.Token()
		if err != nil || name != "token" || seen {
			return "", false
		}
		if err := decoder.Decode(&token); err != nil {
			return "", false
		}
		seen = true
	}
	closing, err := decoder.Token()
	if err != nil || closing != json.Delim('}') {
		return "", false
	}
	if _, err := decoder.Token(); !errors.Is(err, io.EOF) {
		return "", false
	}
	return token, seen
}

func validCreatedSession(created identity.CreatedSession, now, expectedExpiry time.Time) bool {
	session := created.Session
	parsedSessionID, sessionIDError := identity.ParseSessionID(string(session.ID))
	parsedSubjectID, subjectIDError := identity.ParseSubjectID(string(session.SubjectID))
	if created.Plaintext == "" || sessionIDError != nil || parsedSessionID != session.ID || subjectIDError != nil || parsedSubjectID != session.SubjectID || session.Status != identity.SessionActive || session.RevokedAt != nil || session.CreatedAt.IsZero() || session.CreatedAt.After(now) || !session.ExpiresAt.Equal(expectedExpiry) || !session.ExpiresAt.After(session.CreatedAt) {
		return false
	}
	digest := sha256.Sum256([]byte(created.Plaintext))
	return subtle.ConstantTimeCompare(session.TokenDigest[:], digest[:]) == 1 && len(session.Prefix) == 16 && len(created.Plaintext) >= 16 && subtle.ConstantTimeCompare([]byte(session.Prefix), []byte(created.Plaintext[:16])) == 1
}

func setSecurityHeaders(header http.Header) {
	header.Set("Cache-Control", "no-store")
	header.Set("Pragma", "no-cache")
	header.Set("X-Content-Type-Options", "nosniff")
	header.Set("Referrer-Policy", "no-referrer")
}

func writeUnauthorized(w http.ResponseWriter) {
	writeError(w, http.StatusUnauthorized, "unauthorized", "Unauthorized")
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]any{"error": map[string]string{"code": code, "message": message}})
}

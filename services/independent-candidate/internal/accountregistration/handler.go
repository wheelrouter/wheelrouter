// Package accountregistration defines the candidate's transport-only account
// registration boundary. It is deliberately not mounted by runtime.NewHandler.
package accountregistration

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
	"unicode/utf8"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

const (
	Path                    = "/v1/accounts/register"
	maxRequestBodyBytes     = int64(1024)
	maxRegistrationTokenLen = 512
	maxIdempotencyKeyLen    = 128
	responseObject          = "wheelrouter.account-registration.v1"
)

var ErrInvalidConfiguration = errors.New("invalid account registration configuration")

// RegistrationRequest carries two opaque, independently validated values.
// The registrar owns one-time credential consumption and atomic idempotency;
// transport code must never log, persist, or return either value.
type RegistrationRequest struct {
	Credential     string
	IdempotencyKey string
	Version        string
}

// AccountRegistrar atomically consumes a registration credential and creates
// an account, or returns the original summary for the same idempotency key.
// Implementations must bind an idempotency key to the credential transaction
// and reject reuse with different credentials. This package supplies no
// credential store and performs no database work.
type AccountRegistrar interface {
	Register(context.Context, RegistrationRequest) (identity.SubjectSummary, error)
}

type Handler struct {
	registrar AccountRegistrar
}

func NewHandler(registrar AccountRegistrar) (*Handler, error) {
	if registrar == nil {
		return nil, ErrInvalidConfiguration
	}
	return &Handler{registrar: registrar}, nil
}

func (handler *Handler) ServeHTTP(w http.ResponseWriter, request *http.Request) {
	setSecurityHeaders(w.Header())
	if request.URL.EscapedPath() != Path {
		http.NotFound(w, request)
		return
	}
	if request.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Method not allowed")
		return
	}

	credential, ok := registrationCredential(request.Header)
	if !ok {
		writeRegistrationFailed(w)
		return
	}
	idempotencyKey, ok := idempotencyKey(request.Header)
	if !ok {
		writeRegistrationFailed(w)
		return
	}
	version, status, err := readRequest(request)
	if err != nil {
		writeError(w, status, "invalid_request", "Invalid request")
		return
	}

	summary, err := handler.registrar.Register(request.Context(), RegistrationRequest{
		Credential: credential, IdempotencyKey: idempotencyKey, Version: version,
	})
	if err != nil || !validSummary(summary) {
		writeRegistrationFailed(w)
		return
	}
	writeSummary(w, summary)
}

func registrationCredential(header http.Header) (string, bool) {
	values := header.Values("Authorization")
	if len(values) != 1 {
		return "", false
	}
	const prefix = "Registration "
	value := values[0]
	if !strings.HasPrefix(value, prefix) || len(value) <= len(prefix) || len(value) > len(prefix)+maxRegistrationTokenLen {
		return "", false
	}
	credential := value[len(prefix):]
	return credential, validOpaqueValue(credential, maxRegistrationTokenLen)
}

func idempotencyKey(header http.Header) (string, bool) {
	values := header.Values("Idempotency-Key")
	if len(values) != 1 {
		return "", false
	}
	value := values[0]
	return value, validOpaqueValue(value, maxIdempotencyKeyLen)
}

func validOpaqueValue(value string, maximum int) bool {
	if value == "" || len(value) > maximum || !utf8.ValidString(value) || strings.TrimSpace(value) != value {
		return false
	}
	for _, character := range value {
		if character < 0x21 || character > 0x7e {
			return false
		}
	}
	return true
}

func readRequest(request *http.Request) (string, int, error) {
	contentTypes := request.Header.Values("Content-Type")
	if len(contentTypes) != 1 {
		return "", http.StatusUnsupportedMediaType, errors.New("invalid content type")
	}
	mediaType, parameters, err := mime.ParseMediaType(contentTypes[0])
	if err != nil || mediaType != "application/json" {
		return "", http.StatusUnsupportedMediaType, errors.New("invalid content type")
	}
	if charset, exists := parameters["charset"]; exists && !strings.EqualFold(charset, "utf-8") {
		return "", http.StatusUnsupportedMediaType, errors.New("invalid charset")
	}
	for name := range parameters {
		if !strings.EqualFold(name, "charset") {
			return "", http.StatusUnsupportedMediaType, errors.New("invalid content type parameter")
		}
	}
	if request.ContentLength > maxRequestBodyBytes {
		return "", http.StatusRequestEntityTooLarge, errors.New("request too large")
	}
	if request.Body == nil {
		return "", http.StatusOK, nil
	}
	defer request.Body.Close()
	body, err := io.ReadAll(io.LimitReader(request.Body, maxRequestBodyBytes+1))
	if err != nil {
		return "", http.StatusBadRequest, errors.New("unreadable request")
	}
	if int64(len(body)) > maxRequestBodyBytes {
		return "", http.StatusRequestEntityTooLarge, errors.New("request too large")
	}
	if len(bytes.TrimSpace(body)) == 0 {
		return "", http.StatusOK, nil
	}
	return parseRequest(body)
}

func parseRequest(body []byte) (string, int, error) {
	decoder := json.NewDecoder(bytes.NewReader(body))
	token, err := decoder.Token()
	if err != nil || token != json.Delim('{') {
		return "", http.StatusBadRequest, errors.New("invalid JSON object")
	}
	seen := make(map[string]struct{})
	version := ""
	for decoder.More() {
		nameToken, err := decoder.Token()
		name, ok := nameToken.(string)
		if err != nil || !ok {
			return "", http.StatusBadRequest, errors.New("invalid JSON field")
		}
		if _, exists := seen[name]; exists {
			return "", http.StatusBadRequest, errors.New("duplicate JSON field")
		}
		seen[name] = struct{}{}
		if name != "version" || decoder.Decode(&version) != nil || version != "v1" {
			return "", http.StatusBadRequest, errors.New("unsupported registration request")
		}
	}
	if token, err = decoder.Token(); err != nil || token != json.Delim('}') {
		return "", http.StatusBadRequest, errors.New("invalid JSON object")
	}
	var extra any
	if err := decoder.Decode(&extra); !errors.Is(err, io.EOF) {
		return "", http.StatusBadRequest, errors.New("trailing JSON")
	}
	return version, http.StatusOK, nil
}

func validSummary(summary identity.SubjectSummary) bool {
	if _, err := identity.ParseSubjectID(string(summary.ID)); err != nil || summary.CreatedAt.IsZero() {
		return false
	}
	switch summary.Status {
	case identity.SubjectActive:
		return summary.DisabledAt == nil
	case identity.SubjectDisabled:
		return summary.DisabledAt != nil && !summary.DisabledAt.Before(summary.CreatedAt)
	default:
		return false
	}
}

type subjectResponse struct {
	Object     string                 `json:"object"`
	ID         identity.SubjectID     `json:"id"`
	Status     identity.SubjectStatus `json:"status"`
	CreatedAt  time.Time              `json:"created_at"`
	DisabledAt *time.Time             `json:"disabled_at,omitempty"`
}

func writeSummary(w http.ResponseWriter, summary identity.SubjectSummary) {
	createdAt := summary.CreatedAt.UTC()
	var disabledAt *time.Time
	if summary.DisabledAt != nil {
		value := summary.DisabledAt.UTC()
		disabledAt = &value
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(subjectResponse{
		Object: responseObject, ID: summary.ID, Status: summary.Status,
		CreatedAt: createdAt, DisabledAt: disabledAt,
	})
}

func setSecurityHeaders(header http.Header) {
	header.Set("Cache-Control", "no-store")
	header.Set("Pragma", "no-cache")
	header.Set("X-Content-Type-Options", "nosniff")
	header.Set("Referrer-Policy", "no-referrer")
}

func writeRegistrationFailed(w http.ResponseWriter) {
	writeError(w, http.StatusUnauthorized, "registration_failed", "Registration failed")
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"error": map[string]string{"code": code, "message": message},
	})
}

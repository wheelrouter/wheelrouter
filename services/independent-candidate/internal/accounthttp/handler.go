// Package accounthttp provides an unmounted, self-service account lifecycle
// boundary for the independent candidate.
package accounthttp

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

const (
	Path                = "/v1/account"
	maxRequestBodyBytes = int64(1024)
	responseObject      = "wheelrouter.account.v1"
)

var ErrInvalidConfiguration = errors.New("invalid account HTTP configuration")

// SubjectResolver is the trusted authentication seam. Request headers and
// bodies are deliberately absent, so a caller cannot nominate another owner.
type SubjectResolver interface {
	ResolveSubject(context.Context) (identity.SubjectID, error)
}

type SubjectManager interface {
	Get(context.Context, identity.SubjectID) (identity.SubjectSummary, error)
	Disable(context.Context, identity.SubjectID) (identity.SubjectSummary, error)
}

var _ SubjectManager = (*identity.SubjectService)(nil)

type Handler struct {
	subjects SubjectResolver
	manager  SubjectManager
}

func NewHandler(subjects SubjectResolver, manager SubjectManager) (*Handler, error) {
	if subjects == nil || manager == nil {
		return nil, ErrInvalidConfiguration
	}
	return &Handler{subjects: subjects, manager: manager}, nil
}

func (handler *Handler) ServeHTTP(w http.ResponseWriter, request *http.Request) {
	setSecurityHeaders(w.Header())
	if request.URL.Path != Path || request.URL.EscapedPath() != Path {
		http.NotFound(w, request)
		return
	}
	if request.Method != http.MethodGet && request.Method != http.MethodDelete {
		w.Header().Set("Allow", http.MethodGet+", "+http.MethodDelete)
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Method not allowed")
		return
	}
	if request.URL.RawQuery != "" {
		writeError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
		return
	}
	if status, err := rejectRequestBody(request); err != nil {
		writeError(w, status, "invalid_request", "Invalid request")
		return
	}

	subjectID, err := handler.subjects.ResolveSubject(request.Context())
	if err != nil {
		writeUnauthorized(w)
		return
	}
	parsedID, err := identity.ParseSubjectID(string(subjectID))
	if err != nil || parsedID != subjectID {
		writeUnauthorized(w)
		return
	}

	var summary identity.SubjectSummary
	if request.Method == http.MethodDelete {
		summary, err = handler.manager.Disable(request.Context(), subjectID)
	} else {
		summary, err = handler.manager.Get(request.Context(), subjectID)
	}
	if err != nil {
		if errors.Is(err, identity.ErrUnauthorized) {
			writeUnauthorized(w)
			return
		}
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return
	}
	if !validSummary(summary, subjectID) {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return
	}
	writeSummary(w, summary)
}

func rejectRequestBody(request *http.Request) (int, error) {
	if request.ContentLength > maxRequestBodyBytes {
		return http.StatusRequestEntityTooLarge, errors.New("request too large")
	}
	if request.Body == nil || request.Body == http.NoBody {
		return 0, nil
	}
	defer request.Body.Close()
	body, err := io.ReadAll(io.LimitReader(request.Body, maxRequestBodyBytes+1))
	if err != nil {
		return http.StatusBadRequest, errors.New("unreadable request")
	}
	if int64(len(body)) > maxRequestBodyBytes {
		return http.StatusRequestEntityTooLarge, errors.New("request too large")
	}
	if len(body) != 0 {
		return http.StatusBadRequest, errors.New("request body not allowed")
	}
	return 0, nil
}

func validSummary(summary identity.SubjectSummary, authenticatedSubjectID identity.SubjectID) bool {
	parsedID, err := identity.ParseSubjectID(string(summary.ID))
	if err != nil || parsedID != authenticatedSubjectID || summary.CreatedAt.IsZero() {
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
	writeJSON(w, http.StatusOK, subjectResponse{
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

func writeUnauthorized(w http.ResponseWriter) {
	w.Header().Set("WWW-Authenticate", `Bearer realm="wheelrouter"`)
	writeError(w, http.StatusUnauthorized, "unauthorized", "Unauthorized")
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]any{
		"error": map[string]string{"code": code, "message": message},
	})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

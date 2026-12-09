// Package usageaudithttp provides an unmounted, read-only operator transport
// for ambiguous usage facts. Authentication policy remains entirely in the
// injected adapter; this package stores no operator credential or CA secret.
package usageaudithttp

import (
	"bytes"
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageaudit"
)

const (
	CollectionPath      = "/v1/operator/usage/pending"
	defaultLimit        = 20
	maximumCursorLength = 1024
	listObject          = "list"
	entryObject         = "wheelrouter.usage_audit.v1"
)

var ErrInvalidConfiguration = errors.New("invalid usage audit HTTP configuration")

// AuthenticationEvidence is the request-scoped proof presented to a trusted
// adapter. The adapter may enforce Authorization, mTLS, or both. Handler never
// interprets or persists these values.
type AuthenticationEvidence struct {
	Authorization []string
	TLS           *tls.ConnectionState
}

type OperatorAuthenticator interface {
	AuthenticateOperator(context.Context, AuthenticationEvidence) error
}

type AuditService interface {
	List(context.Context, usageaudit.Query) (usageaudit.Page, error)
}

type Handler struct {
	authenticator OperatorAuthenticator
	audit         AuditService
}

func NewHandler(authenticator OperatorAuthenticator, audit AuditService) (*Handler, error) {
	if authenticator == nil || audit == nil {
		return nil, ErrInvalidConfiguration
	}
	return &Handler{authenticator: authenticator, audit: audit}, nil
}

func (handler *Handler) ServeHTTP(w http.ResponseWriter, request *http.Request) {
	setSecurityHeaders(w.Header())
	path := request.URL.EscapedPath()
	if path != request.URL.Path || path != CollectionPath {
		http.NotFound(w, request)
		return
	}
	if request.Method != http.MethodGet {
		w.Header().Set("Allow", http.MethodGet)
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Method not allowed")
		return
	}
	if hasBody(request) {
		writeError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
		return
	}
	if err := handler.authenticator.AuthenticateOperator(request.Context(), authenticationEvidence(request)); err != nil {
		writeError(w, http.StatusUnauthorized, "unauthorized", "Unauthorized")
		return
	}
	query, err := parseQuery(request.URL.RawQuery)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
		return
	}
	page, err := handler.audit.List(request.Context(), query)
	if err != nil || !validPage(page, query.Limit) {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return
	}
	writeJSON(w, http.StatusOK, safePage(page))
}

func authenticationEvidence(request *http.Request) AuthenticationEvidence {
	evidence := AuthenticationEvidence{Authorization: append([]string(nil), request.Header.Values("Authorization")...)}
	if request.TLS != nil {
		state := *request.TLS
		state.PeerCertificates = append([]*x509.Certificate(nil), request.TLS.PeerCertificates...)
		state.VerifiedChains = make([][]*x509.Certificate, len(request.TLS.VerifiedChains))
		for index := range request.TLS.VerifiedChains {
			state.VerifiedChains[index] = append([]*x509.Certificate(nil), request.TLS.VerifiedChains[index]...)
		}
		evidence.TLS = &state
	}
	return evidence
}

func parseQuery(raw string) (usageaudit.Query, error) {
	values, err := url.ParseQuery(raw)
	if err != nil {
		return usageaudit.Query{}, usageaudit.ErrInvalidInput
	}
	for name, entries := range values {
		if (name != "limit" && name != "cursor") || len(entries) != 1 || entries[0] == "" {
			return usageaudit.Query{}, usageaudit.ErrInvalidInput
		}
	}
	query := usageaudit.Query{Limit: defaultLimit}
	if rawLimit, ok := values["limit"]; ok {
		limit, conversionErr := strconv.Atoi(rawLimit[0])
		if conversionErr != nil || strconv.Itoa(limit) != rawLimit[0] || limit < 1 || limit > usageaudit.MaximumPageLimit {
			return usageaudit.Query{}, usageaudit.ErrInvalidInput
		}
		query.Limit = limit
	}
	if rawCursor, ok := values["cursor"]; ok {
		cursor, decodeErr := decodeCursor(rawCursor[0])
		if decodeErr != nil {
			return usageaudit.Query{}, usageaudit.ErrInvalidInput
		}
		query.After = &cursor
	}
	return query, nil
}

type cursorWire struct {
	PendingSince string `json:"pending_since"`
	RequestID    string `json:"request_id"`
}

func encodeCursor(cursor usageaudit.Cursor) string {
	encoded, _ := json.Marshal(cursorWire{PendingSince: cursor.PendingSince.UTC().Format(time.RFC3339Nano), RequestID: cursor.RequestID})
	return base64.RawURLEncoding.EncodeToString(encoded)
}

func decodeCursor(value string) (usageaudit.Cursor, error) {
	if value == "" || len(value) > maximumCursorLength {
		return usageaudit.Cursor{}, usageaudit.ErrInvalidInput
	}
	decoded, err := base64.RawURLEncoding.DecodeString(value)
	if err != nil || base64.RawURLEncoding.EncodeToString(decoded) != value {
		return usageaudit.Cursor{}, usageaudit.ErrInvalidInput
	}
	decoder := json.NewDecoder(bytes.NewReader(decoded))
	decoder.DisallowUnknownFields()
	var wire cursorWire
	if err := decoder.Decode(&wire); err != nil {
		return usageaudit.Cursor{}, usageaudit.ErrInvalidInput
	}
	if err := decoder.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		return usageaudit.Cursor{}, usageaudit.ErrInvalidInput
	}
	pendingSince, err := time.Parse(time.RFC3339Nano, wire.PendingSince)
	if err != nil || pendingSince.Location() != time.UTC || pendingSince.Format(time.RFC3339Nano) != wire.PendingSince || !validName(wire.RequestID) {
		return usageaudit.Cursor{}, usageaudit.ErrInvalidInput
	}
	cursor := usageaudit.Cursor{PendingSince: pendingSince, RequestID: wire.RequestID}
	if encodeCursor(cursor) != value {
		return usageaudit.Cursor{}, usageaudit.ErrInvalidInput
	}
	return cursor, nil
}

type entryResponse struct {
	Object           string            `json:"object"`
	RequestID        string            `json:"request_id"`
	Model            string            `json:"model"`
	ReservedMicroUSD int64             `json:"reserved_micro_usd"`
	PendingSince     time.Time         `json:"pending_since"`
	AgeSeconds       int64             `json:"age_seconds"`
	Action           usageaudit.Action `json:"action"`
}

type summaryResponse struct {
	Total        int `json:"total"`
	Wait         int `json:"wait"`
	ManualReview int `json:"manual_review"`
}

type pageResponse struct {
	Object     string          `json:"object"`
	Data       []entryResponse `json:"data"`
	NextCursor string          `json:"next_cursor,omitempty"`
	Summary    summaryResponse `json:"summary"`
	AsOf       time.Time       `json:"as_of"`
}

func safePage(page usageaudit.Page) pageResponse {
	response := pageResponse{
		Object: listObject, Data: make([]entryResponse, len(page.Entries)),
		Summary: summaryResponse(page.Summary), AsOf: page.AsOf.UTC(),
	}
	for index, entry := range page.Entries {
		response.Data[index] = entryResponse{
			Object: entryObject, RequestID: entry.RequestID, Model: entry.Model, ReservedMicroUSD: entry.ReservedMicroUSD,
			PendingSince: entry.PendingSince.UTC(), AgeSeconds: entry.AgeSeconds, Action: entry.Action,
		}
	}
	if page.Next != nil {
		response.NextCursor = encodeCursor(*page.Next)
	}
	return response
}

func validPage(page usageaudit.Page, limit int) bool {
	if page.Entries == nil || len(page.Entries) > limit || page.AsOf.IsZero() || page.AsOf.Location() != time.UTC || page.Summary.Total != len(page.Entries) || page.Summary.Wait+page.Summary.ManualReview != page.Summary.Total {
		return false
	}
	wait, manual := 0, 0
	for index, entry := range page.Entries {
		if !validName(entry.RequestID) || !validName(entry.Model) || entry.ReservedMicroUSD < 0 || entry.PendingSince.IsZero() || entry.PendingSince.After(page.AsOf) || entry.AgeSeconds != int64(page.AsOf.Sub(entry.PendingSince)/time.Second) {
			return false
		}
		switch entry.Action {
		case usageaudit.ActionWait:
			wait++
		case usageaudit.ActionManualReview:
			manual++
		default:
			return false
		}
		if index > 0 {
			previous := page.Entries[index-1]
			if previous.PendingSince.After(entry.PendingSince) || (previous.PendingSince.Equal(entry.PendingSince) && previous.RequestID >= entry.RequestID) {
				return false
			}
		}
	}
	if wait != page.Summary.Wait || manual != page.Summary.ManualReview {
		return false
	}
	if page.Next == nil {
		return true
	}
	if len(page.Entries) == 0 {
		return false
	}
	last := page.Entries[len(page.Entries)-1]
	return page.Next.PendingSince.Equal(last.PendingSince) && page.Next.RequestID == last.RequestID
}

func validName(value string) bool {
	if value == "" || len(value) > 256 || !utf8.ValidString(value) || strings.TrimSpace(value) != value {
		return false
	}
	for _, character := range value {
		if character < 0x21 || character == 0x7f {
			return false
		}
	}
	return true
}

func hasBody(request *http.Request) bool {
	return request.Body != nil && request.Body != http.NoBody || request.ContentLength > 0 || len(request.TransferEncoding) > 0
}

func setSecurityHeaders(header http.Header) {
	header.Set("Cache-Control", "no-store")
	header.Set("Pragma", "no-cache")
	header.Set("X-Content-Type-Options", "nosniff")
	header.Set("Referrer-Policy", "no-referrer")
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]any{"error": map[string]string{"code": code, "message": message}})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

var _ AuditService = (*usageaudit.Service)(nil)

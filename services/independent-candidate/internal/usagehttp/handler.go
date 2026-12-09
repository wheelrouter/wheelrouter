// Package usagehttp provides an unmounted, session-owned, read-only usage
// boundary for the independent candidate.
package usagehttp

import (
	"bytes"
	"context"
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

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageledger"
)

const (
	CollectionPath      = "/v1/usage"
	detailPathPrefix    = CollectionPath + "/"
	defaultListLimit    = 20
	maximumCursorLength = 1024
	responseObject      = "wheelrouter.usage.v1"
	listObject          = "list"
)

var ErrInvalidConfiguration = errors.New("invalid usage HTTP configuration")

// SubjectResolver accepts context only. Request metadata therefore cannot
// nominate an owner; production callers use sessionauth.ContextResolver.
type SubjectResolver interface {
	ResolveSubject(context.Context) (identity.SubjectID, error)
}

type Handler struct {
	subjects SubjectResolver
	usage    usageledger.OwnerReader
}

func NewHandler(subjects SubjectResolver, usage usageledger.OwnerReader) (*Handler, error) {
	if subjects == nil || usage == nil {
		return nil, ErrInvalidConfiguration
	}
	return &Handler{subjects: subjects, usage: usage}, nil
}

func (handler *Handler) ServeHTTP(w http.ResponseWriter, request *http.Request) {
	setSecurityHeaders(w.Header())
	path := request.URL.EscapedPath()
	if path != request.URL.Path || request.Method != http.MethodGet {
		if path == request.URL.Path && (path == CollectionPath || strings.HasPrefix(path, detailPathPrefix)) {
			w.Header().Set("Allow", http.MethodGet)
			writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Method not allowed")
			return
		}
		http.NotFound(w, request)
		return
	}
	if hasBody(request) {
		writeError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
		return
	}
	subjectID, ok := handler.resolveSubject(w, request.Context())
	if !ok {
		return
	}
	if path == CollectionPath {
		handler.list(w, request, subjectID)
		return
	}
	if strings.HasPrefix(path, detailPathPrefix) {
		requestID := strings.TrimPrefix(path, detailPathPrefix)
		if !validName(requestID) || strings.Contains(requestID, "/") || request.URL.RawQuery != "" {
			http.NotFound(w, request)
			return
		}
		handler.detail(w, request, subjectID, requestID)
		return
	}
	http.NotFound(w, request)
}

func (handler *Handler) list(w http.ResponseWriter, request *http.Request, subjectID identity.SubjectID) {
	query, err := parseListQuery(request.URL.RawQuery)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
		return
	}
	page, err := handler.usage.ListBySubject(request.Context(), subjectID, query)
	if err != nil || !validPage(page, subjectID, query.Limit) {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return
	}
	data := make([]usageResponse, len(page.Records))
	for index, record := range page.Records {
		data[index] = safeResponse(record)
	}
	response := listResponse{Object: listObject, Data: data}
	if page.Next != nil {
		response.NextCursor = encodeCursor(*page.Next)
	}
	writeJSON(w, http.StatusOK, response)
}

func (handler *Handler) detail(w http.ResponseWriter, request *http.Request, subjectID identity.SubjectID, requestID string) {
	record, err := handler.usage.GetBySubject(request.Context(), subjectID, requestID)
	if err != nil {
		if errors.Is(err, usageledger.ErrNotFound) {
			writeError(w, http.StatusNotFound, "not_found", "Usage record not found")
			return
		}
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return
	}
	if !validRecord(record, subjectID) || record.RequestID != requestID {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return
	}
	writeJSON(w, http.StatusOK, safeResponse(record))
}

func (handler *Handler) resolveSubject(w http.ResponseWriter, ctx context.Context) (identity.SubjectID, bool) {
	subjectID, err := handler.subjects.ResolveSubject(ctx)
	parsed, parseErr := identity.ParseSubjectID(string(subjectID))
	if err != nil || parseErr != nil || parsed != subjectID {
		writeError(w, http.StatusUnauthorized, "unauthorized", "Unauthorized")
		return "", false
	}
	return subjectID, true
}

func parseListQuery(raw string) (usageledger.ListQuery, error) {
	values, err := url.ParseQuery(raw)
	if err != nil {
		return usageledger.ListQuery{}, err
	}
	for name, entries := range values {
		if (name != "limit" && name != "cursor") || len(entries) != 1 || entries[0] == "" {
			return usageledger.ListQuery{}, usageledger.ErrInvalidInput
		}
	}
	query := usageledger.ListQuery{Limit: defaultListLimit}
	if rawLimit, exists := values["limit"]; exists {
		limit, parseErr := strconv.Atoi(rawLimit[0])
		if parseErr != nil || strconv.Itoa(limit) != rawLimit[0] || limit < 1 || limit > usageledger.MaximumListLimit {
			return usageledger.ListQuery{}, usageledger.ErrInvalidInput
		}
		query.Limit = limit
	}
	if rawCursor, exists := values["cursor"]; exists {
		cursor, parseErr := decodeCursor(rawCursor[0])
		if parseErr != nil {
			return usageledger.ListQuery{}, usageledger.ErrInvalidInput
		}
		query.After = &cursor
	}
	return query, nil
}

type cursorWire struct {
	CreatedAt string `json:"created_at"`
	RequestID string `json:"request_id"`
}

func encodeCursor(cursor usageledger.ListCursor) string {
	encoded, _ := json.Marshal(cursorWire{CreatedAt: cursor.CreatedAt.UTC().Format(time.RFC3339Nano), RequestID: cursor.RequestID})
	return base64.RawURLEncoding.EncodeToString(encoded)
}

func decodeCursor(value string) (usageledger.ListCursor, error) {
	if len(value) == 0 || len(value) > maximumCursorLength {
		return usageledger.ListCursor{}, usageledger.ErrInvalidInput
	}
	decoded, err := base64.RawURLEncoding.DecodeString(value)
	if err != nil || base64.RawURLEncoding.EncodeToString(decoded) != value {
		return usageledger.ListCursor{}, usageledger.ErrInvalidInput
	}
	decoder := json.NewDecoder(bytes.NewReader(decoded))
	decoder.DisallowUnknownFields()
	var wire cursorWire
	if err := decoder.Decode(&wire); err != nil {
		return usageledger.ListCursor{}, usageledger.ErrInvalidInput
	}
	if err := decoder.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		return usageledger.ListCursor{}, usageledger.ErrInvalidInput
	}
	createdAt, err := time.Parse(time.RFC3339Nano, wire.CreatedAt)
	if err != nil || createdAt.Location() != time.UTC || createdAt.Format(time.RFC3339Nano) != wire.CreatedAt || !validName(wire.RequestID) {
		return usageledger.ListCursor{}, usageledger.ErrInvalidInput
	}
	cursor := usageledger.ListCursor{CreatedAt: createdAt, RequestID: wire.RequestID}
	if encodeCursor(cursor) != value {
		return usageledger.ListCursor{}, usageledger.ErrInvalidInput
	}
	return cursor, nil
}

type usageResponse struct {
	Object           string            `json:"object"`
	RequestID        string            `json:"request_id"`
	Model            string            `json:"model"`
	State            usageledger.State `json:"state"`
	ReservedMicroUSD int64             `json:"reserved_micro_usd"`
	InputTokens      *int64            `json:"input_tokens,omitempty"`
	OutputTokens     *int64            `json:"output_tokens,omitempty"`
	SettledMicroUSD  *int64            `json:"settled_micro_usd,omitempty"`
	CreatedAt        time.Time         `json:"created_at"`
	UpdatedAt        time.Time         `json:"updated_at"`
}

type listResponse struct {
	Object     string          `json:"object"`
	Data       []usageResponse `json:"data"`
	NextCursor string          `json:"next_cursor,omitempty"`
}

func safeResponse(record usageledger.Record) usageResponse {
	response := usageResponse{
		Object: responseObject, RequestID: record.RequestID, Model: record.Model, State: record.State,
		ReservedMicroUSD: record.ReservedMicroUSD, CreatedAt: record.CreatedAt.UTC(), UpdatedAt: record.UpdatedAt.UTC(),
	}
	if record.Settlement != nil {
		input, output, amount := record.Settlement.InputTokens, record.Settlement.OutputTokens, record.Settlement.AmountMicroUSD
		response.InputTokens, response.OutputTokens, response.SettledMicroUSD = &input, &output, &amount
	}
	return response
}

func validPage(page usageledger.Page, subjectID identity.SubjectID, limit int) bool {
	if page.Records == nil || len(page.Records) > limit {
		return false
	}
	for index, record := range page.Records {
		if !validRecord(record, subjectID) {
			return false
		}
		if index > 0 {
			previous := page.Records[index-1]
			if previous.CreatedAt.Before(record.CreatedAt) || (previous.CreatedAt.Equal(record.CreatedAt) && previous.RequestID <= record.RequestID) {
				return false
			}
		}
	}
	if page.Next == nil {
		return true
	}
	if len(page.Records) == 0 {
		return false
	}
	last := page.Records[len(page.Records)-1]
	return page.Next.CreatedAt.Equal(last.CreatedAt) && page.Next.RequestID == last.RequestID
}

func validRecord(record usageledger.Record, subjectID identity.SubjectID) bool {
	if record.SubjectID != subjectID || !validName(record.RequestID) || !validName(record.Model) || record.ReservedMicroUSD < 0 ||
		record.CreatedAt.IsZero() || record.UpdatedAt.Before(record.CreatedAt) {
		return false
	}
	switch record.State {
	case usageledger.StateReserved, usageledger.StateReleased:
		return record.AttemptID == "" && record.Provider == "" && record.Settlement == nil
	case usageledger.StateDispatched, usageledger.StatePending:
		return validName(record.AttemptID) && validName(record.Provider) && record.Settlement == nil
	case usageledger.StateSettled:
		return validName(record.AttemptID) && validName(record.Provider) && record.Settlement != nil &&
			validName(record.Settlement.ReceiptID) && record.Settlement.AttemptID == record.AttemptID &&
			(record.Settlement.ProviderRequestID == "" || validName(record.Settlement.ProviderRequestID)) &&
			record.Settlement.InputTokens >= 0 && record.Settlement.OutputTokens >= 0 &&
			record.Settlement.AmountMicroUSD >= 0 && record.Settlement.AmountMicroUSD <= record.ReservedMicroUSD
	default:
		return false
	}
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

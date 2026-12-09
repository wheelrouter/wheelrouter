package usagehttp

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/sessionauth"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/sessionhttp"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageledger"
)

const (
	testSubject  = identity.SubjectID("sub_11111111111111111111111111111111")
	otherSubject = identity.SubjectID("sub_22222222222222222222222222222222")
	testSession  = identity.SessionID("ses_11111111111111111111111111111111")
	testToken    = "wrs_ses_11111111111111111111111111111111_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_"
)

type resolverStub struct {
	subject identity.SubjectID
	err     error
}

func (resolver resolverStub) ResolveSubject(context.Context) (identity.SubjectID, error) {
	return resolver.subject, resolver.err
}

type readerStub struct {
	page        usageledger.Page
	record      usageledger.Record
	err         error
	listSubject identity.SubjectID
	detailOwner identity.SubjectID
	detailID    string
	query       usageledger.ListQuery
}

func (reader *readerStub) ListBySubject(_ context.Context, subject identity.SubjectID, query usageledger.ListQuery) (usageledger.Page, error) {
	reader.listSubject, reader.query = subject, query
	return reader.page, reader.err
}

func (reader *readerStub) GetBySubject(_ context.Context, subject identity.SubjectID, requestID string) (usageledger.Record, error) {
	reader.detailOwner, reader.detailID = subject, requestID
	return reader.record, reader.err
}

func TestListUsesSessionContextOwnerAndReturnsStableBoundedCursor(t *testing.T) {
	first := usageRecord(testSubject, "request_2", time.Unix(2, 0).UTC())
	second := usageRecord(testSubject, "request_1", time.Unix(1, 0).UTC())
	reader := &readerStub{page: usageledger.Page{
		Records: []usageledger.Record{first, second},
		Next:    &usageledger.ListCursor{CreatedAt: second.CreatedAt, RequestID: second.RequestID},
	}}
	handler := sessionOwnedHandler(t, reader)
	request := authenticatedRequest(http.MethodGet, CollectionPath+"?limit=2", nil)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)

	if response.Code != http.StatusOK || reader.listSubject != testSubject || reader.query.Limit != 2 || reader.query.After != nil {
		t.Fatalf("status=%d subject=%q query=%#v body=%q", response.Code, reader.listSubject, reader.query, response.Body.String())
	}
	var payload struct {
		Data       []map[string]any `json:"data"`
		NextCursor string           `json:"next_cursor"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &payload); err != nil || len(payload.Data) != 2 || payload.NextCursor == "" {
		t.Fatalf("payload=%#v err=%v", payload, err)
	}
	cursor, err := decodeCursor(payload.NextCursor)
	if err != nil || cursor.RequestID != second.RequestID || !cursor.CreatedAt.Equal(second.CreatedAt) {
		t.Fatalf("cursor=%#v err=%v", cursor, err)
	}
	assertSafeUsageJSON(t, response.Body.String())
}

func TestListRejectsUnboundedMalformedAndOwnerNominatingQueries(t *testing.T) {
	for _, rawQuery := range []string{
		"limit=0", "limit=101", "limit=01", "limit=1&limit=2", "cursor=bad", "cursor=", "subject_id=" + string(otherSubject), "unknown=x", "%zz=x",
	} {
		t.Run(rawQuery, func(t *testing.T) {
			reader := &readerStub{}
			handler, err := NewHandler(resolverStub{subject: testSubject}, reader)
			if err != nil {
				t.Fatal(err)
			}
			request := httptest.NewRequest(http.MethodGet, CollectionPath+"?"+rawQuery, nil)
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != http.StatusBadRequest || reader.listSubject != "" {
				t.Fatalf("status=%d owner=%q body=%q", response.Code, reader.listSubject, response.Body.String())
			}
		})
	}
}

func TestDetailMapsMissingAndForeignOwnershipToSameNotFound(t *testing.T) {
	for _, name := range []string{"missing", "foreign"} {
		t.Run(name, func(t *testing.T) {
			reader := &readerStub{err: usageledger.ErrNotFound}
			handler, _ := NewHandler(resolverStub{subject: testSubject}, reader)
			request := httptest.NewRequest(http.MethodGet, CollectionPath+"/request_private", nil)
			request.Header.Set("X-Subject-ID", string(otherSubject))
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != http.StatusNotFound || response.Body.String() != "{\"error\":{\"code\":\"not_found\",\"message\":\"Usage record not found\"}}\n" {
				t.Fatalf("status=%d body=%q", response.Code, response.Body.String())
			}
			if reader.detailOwner != testSubject || reader.detailID != "request_private" {
				t.Fatalf("owner=%q id=%q", reader.detailOwner, reader.detailID)
			}
		})
	}
}

func TestDetailReturnsSafeSettlementFactsOnly(t *testing.T) {
	record := usageRecord(testSubject, "request_safe", time.Unix(10, 0).UTC())
	record.State = usageledger.StateSettled
	record.AttemptID, record.Provider = "private-attempt", "private-provider"
	record.Settlement = &usageledger.SettlementReceipt{
		ReceiptID: "private-receipt", AttemptID: record.AttemptID, ProviderRequestID: "private-provider-request",
		InputTokens: 11, OutputTokens: 7, AmountMicroUSD: 42,
	}
	reader := &readerStub{record: record}
	handler, _ := NewHandler(resolverStub{subject: testSubject}, reader)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, CollectionPath+"/request_safe", nil))
	if response.Code != http.StatusOK || !strings.Contains(response.Body.String(), `"settled_micro_usd":42`) {
		t.Fatalf("status=%d body=%q", response.Code, response.Body.String())
	}
	assertSafeUsageJSON(t, response.Body.String())
}

func TestReadBoundaryRejectsBodiesMethodsAndUnsafeRepositoryResults(t *testing.T) {
	valid := usageRecord(testSubject, "request_1", time.Unix(1, 0).UTC())
	tests := []struct {
		name   string
		method string
		path   string
		body   string
		reader *readerStub
		status int
	}{
		{name: "body", method: http.MethodGet, path: CollectionPath, body: `{}`, reader: &readerStub{}, status: http.StatusBadRequest},
		{name: "write method", method: http.MethodPost, path: CollectionPath, reader: &readerStub{}, status: http.StatusMethodNotAllowed},
		{name: "foreign list row", method: http.MethodGet, path: CollectionPath, reader: &readerStub{page: usageledger.Page{Records: []usageledger.Record{usageRecord(otherSubject, "request_1", time.Unix(1, 0).UTC())}}}, status: http.StatusServiceUnavailable},
		{name: "too many rows", method: http.MethodGet, path: CollectionPath + "?limit=1", reader: &readerStub{page: usageledger.Page{Records: []usageledger.Record{valid, valid}}}, status: http.StatusServiceUnavailable},
		{name: "private error", method: http.MethodGet, path: CollectionPath, reader: &readerStub{err: errors.New("postgres://secret")}, status: http.StatusServiceUnavailable},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			handler, _ := NewHandler(resolverStub{subject: testSubject}, test.reader)
			response := httptest.NewRecorder()
			var body io.Reader
			if test.body != "" {
				body = strings.NewReader(test.body)
			}
			handler.ServeHTTP(response, httptest.NewRequest(test.method, test.path, body))
			if response.Code != test.status || strings.Contains(response.Body.String(), "postgres") || strings.Contains(response.Body.String(), "secret") {
				t.Fatalf("status=%d body=%q", response.Code, response.Body.String())
			}
		})
	}
}

func TestCursorCodecIsCanonicalAndRejectsAmbiguity(t *testing.T) {
	cursor := usageledger.ListCursor{CreatedAt: time.Unix(123, 456).UTC(), RequestID: "request_1"}
	encoded := encodeCursor(cursor)
	decoded, err := decodeCursor(encoded)
	if err != nil || decoded != cursor || encodeCursor(decoded) != encoded {
		t.Fatalf("decoded=%#v encoded=%q err=%v", decoded, encoded, err)
	}
	for _, invalid := range []string{
		encoded + "=", base64Cursor(t, `{"created_at":"1970-01-01T00:02:03.000000456Z","request_id":"request_1","extra":true}`),
		base64Cursor(t, `{"created_at":"1970-01-01T00:02:03+00:00","request_id":"request_1"}`),
		base64Cursor(t, `{"created_at":"1970-01-01T00:02:03Z","request_id":" request_1"}`),
	} {
		if _, err := decodeCursor(invalid); err == nil {
			t.Fatalf("invalid cursor accepted: %q", invalid)
		}
	}
}

type authenticatorStub struct{}

func (authenticatorStub) Authenticate(context.Context, string) (identity.AuthenticatedSession, error) {
	return identity.AuthenticatedSession{ID: testSession, SubjectID: testSubject}, nil
}

func sessionOwnedHandler(t *testing.T, reader usageledger.OwnerReader) http.Handler {
	t.Helper()
	usageHandler, err := NewHandler(sessionauth.ContextResolver{}, reader)
	if err != nil {
		t.Fatal(err)
	}
	boundary, err := sessionauth.NewBoundary(authenticatorStub{}, sessionauth.RequestPolicy{TrustedOrigins: []string{"https://console.wheelrouter.example"}})
	if err != nil {
		t.Fatal(err)
	}
	return boundary.Wrap(usageHandler)
}

func authenticatedRequest(method, target string, body io.Reader) *http.Request {
	request := httptest.NewRequest(method, target, body)
	request.Header.Set("Cookie", sessionhttp.CookieName+"="+testToken)
	return request
}

func usageRecord(subject identity.SubjectID, requestID string, createdAt time.Time) usageledger.Record {
	return usageledger.Record{Reservation: usageledger.Reservation{
		RequestID: requestID, SubjectID: subject, KeyID: "key_11111111111111111111111111111111", Model: "vendor/model", ReservedMicroUSD: 100,
	}, State: usageledger.StateReserved, CreatedAt: createdAt, UpdatedAt: createdAt}
}

func assertSafeUsageJSON(t *testing.T, body string) {
	t.Helper()
	for _, forbidden := range []string{"subject_id", "key_id", "attempt_id", "provider", "receipt_id", "provider_request_id", "raw", "error_detail", "private-"} {
		if strings.Contains(body, forbidden) {
			t.Fatalf("response leaked %q: %s", forbidden, body)
		}
	}
}

func base64Cursor(t *testing.T, value string) string {
	t.Helper()
	return encodeRawCursor([]byte(value))
}

func encodeRawCursor(value []byte) string {
	return base64.RawURLEncoding.EncodeToString(value)
}

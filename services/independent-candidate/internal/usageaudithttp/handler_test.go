package usageaudithttp

import (
	"context"
	"crypto/tls"
	"encoding/base64"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageaudit"
)

type authenticatorStub struct {
	err      error
	calls    int
	evidence AuthenticationEvidence
}

func (authenticator *authenticatorStub) AuthenticateOperator(_ context.Context, evidence AuthenticationEvidence) error {
	authenticator.calls++
	authenticator.evidence = evidence
	return authenticator.err
}

type auditStub struct {
	page  usageaudit.Page
	err   error
	calls int
	query usageaudit.Query
}

func (audit *auditStub) List(_ context.Context, query usageaudit.Query) (usageaudit.Page, error) {
	audit.calls++
	audit.query = query
	return audit.page, audit.err
}

func TestOperatorAuditRequiresInjectedAuthenticationBeforeReading(t *testing.T) {
	authenticator := &authenticatorStub{err: errors.New("private auth detail")}
	audit := &auditStub{}
	handler := newTestHandler(t, authenticator, audit)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, CollectionPath, nil))
	if response.Code != http.StatusUnauthorized || authenticator.calls != 1 || audit.calls != 0 || strings.Contains(response.Body.String(), "private") {
		t.Fatalf("status=%d auth calls=%d audit calls=%d body=%q", response.Code, authenticator.calls, audit.calls, response.Body.String())
	}
	assertNoCache(t, response.Header())
}

func TestOperatorAuditPassesAuthorizationAndMTLSEvidenceToAuthenticator(t *testing.T) {
	now := time.Unix(1_800_000_000, 0).UTC()
	authenticator := &authenticatorStub{}
	audit := &auditStub{page: usageaudit.Page{Entries: []usageaudit.Entry{}, AsOf: now}}
	handler := newTestHandler(t, authenticator, audit)
	request := httptest.NewRequest(http.MethodGet, CollectionPath, nil)
	request.Header.Add("Authorization", "Bearer operator-proof")
	request.TLS = &tls.ConnectionState{Version: tls.VersionTLS13, ServerName: "operator.example"}
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK || authenticator.calls != 1 || audit.calls != 1 {
		t.Fatalf("status=%d auth calls=%d audit calls=%d body=%q", response.Code, authenticator.calls, audit.calls, response.Body.String())
	}
	if len(authenticator.evidence.Authorization) != 1 || authenticator.evidence.Authorization[0] != "Bearer operator-proof" || authenticator.evidence.TLS == nil || authenticator.evidence.TLS.ServerName != "operator.example" {
		t.Fatalf("evidence=%#v", authenticator.evidence)
	}
}

func TestOperatorAuditUsesBoundedLimitAndCanonicalCursor(t *testing.T) {
	now := time.Unix(1_800_000_000, 123).UTC()
	cursor := usageaudit.Cursor{PendingSince: now.Add(-time.Hour), RequestID: "request_cursor"}
	audit := &auditStub{page: usageaudit.Page{Entries: []usageaudit.Entry{}, AsOf: now}}
	handler := newTestHandler(t, &authenticatorStub{}, audit)
	request := httptest.NewRequest(http.MethodGet, CollectionPath+"?limit=7&cursor="+encodeCursor(cursor), nil)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK || audit.query.Limit != 7 || audit.query.After == nil || *audit.query.After != cursor {
		t.Fatalf("status=%d query=%#v body=%q", response.Code, audit.query, response.Body.String())
	}

	for _, query := range []string{
		"limit=0", "limit=101", "limit=01", "limit=1&limit=2", "cursor=", "cursor=bad", "cursor=" + encodeCursor(cursor) + "=", "unknown=x", "%zz=x",
	} {
		audit := &auditStub{}
		response := httptest.NewRecorder()
		newTestHandler(t, &authenticatorStub{}, audit).ServeHTTP(response, httptest.NewRequest(http.MethodGet, CollectionPath+"?"+query, nil))
		if response.Code != http.StatusBadRequest || audit.calls != 0 {
			t.Fatalf("query=%q status=%d calls=%d body=%q", query, response.Code, audit.calls, response.Body.String())
		}
	}
}

func TestOperatorAuditReturnsStableRedactedJSON(t *testing.T) {
	now := time.Unix(1_800_000_000, 0).UTC()
	entry := usageaudit.Entry{
		RequestID: "request_pending", Model: "vendor/model", ReservedMicroUSD: 250,
		PendingSince: now.Add(-time.Hour), AgeSeconds: 3600, Action: usageaudit.ActionManualReview,
	}
	audit := &auditStub{page: usageaudit.Page{
		Entries: []usageaudit.Entry{entry}, Next: &usageaudit.Cursor{PendingSince: entry.PendingSince, RequestID: entry.RequestID},
		Summary: usageaudit.Summary{Total: 1, ManualReview: 1}, AsOf: now,
	}}
	response := httptest.NewRecorder()
	newTestHandler(t, &authenticatorStub{}, audit).ServeHTTP(response, httptest.NewRequest(http.MethodGet, CollectionPath, nil))
	body := response.Body.String()
	if response.Code != http.StatusOK || !strings.Contains(body, `"request_id":"request_pending"`) || !strings.Contains(body, `"action":"manual_review"`) || !strings.Contains(body, `"next_cursor":"`) {
		t.Fatalf("status=%d body=%s", response.Code, body)
	}
	for _, forbidden := range []string{"subject_id", "key_id", "provider", "receipt", "payload", "raw_error", "error_detail", "authorization", "operator-proof"} {
		if strings.Contains(strings.ToLower(body), forbidden) {
			t.Fatalf("response leaked %q: %s", forbidden, body)
		}
	}
	assertNoCache(t, response.Header())
}

func TestOperatorAuditMapsServiceFailureWithoutRetryOrLeak(t *testing.T) {
	audit := &auditStub{err: errors.New("postgres://user:secret@private")}
	response := httptest.NewRecorder()
	newTestHandler(t, &authenticatorStub{}, audit).ServeHTTP(response, httptest.NewRequest(http.MethodGet, CollectionPath, nil))
	if response.Code != http.StatusServiceUnavailable || audit.calls != 1 || strings.Contains(response.Body.String(), "postgres") || strings.Contains(response.Body.String(), "secret") {
		t.Fatalf("status=%d calls=%d body=%q", response.Code, audit.calls, response.Body.String())
	}
}

func TestOperatorAuditIsExactGETOnlyAndRejectsBodies(t *testing.T) {
	for _, current := range []struct {
		method string
		path   string
		body   string
		status int
	}{
		{method: http.MethodPost, path: CollectionPath, status: http.StatusMethodNotAllowed},
		{method: http.MethodGet, path: CollectionPath + "/extra", status: http.StatusNotFound},
		{method: http.MethodGet, path: CollectionPath, body: `{}`, status: http.StatusBadRequest},
	} {
		response := httptest.NewRecorder()
		request := httptest.NewRequest(current.method, current.path, strings.NewReader(current.body))
		newTestHandler(t, &authenticatorStub{}, &auditStub{}).ServeHTTP(response, request)
		if response.Code != current.status {
			t.Fatalf("%s %s status=%d want=%d", current.method, current.path, response.Code, current.status)
		}
	}
}

func newTestHandler(t *testing.T, authenticator OperatorAuthenticator, audit AuditService) http.Handler {
	t.Helper()
	handler, err := NewHandler(authenticator, audit)
	if err != nil {
		t.Fatal(err)
	}
	return handler
}

func encodeRawCursor(value string) string { return base64.RawURLEncoding.EncodeToString([]byte(value)) }

func assertNoCache(t *testing.T, header http.Header) {
	t.Helper()
	if header.Get("Cache-Control") != "no-store" || header.Get("Pragma") != "no-cache" || header.Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("security headers=%v", header)
	}
}

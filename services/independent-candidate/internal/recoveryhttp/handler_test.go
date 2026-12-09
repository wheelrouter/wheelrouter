package recoveryhttp

import (
	"context"
	"crypto/sha256"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/sessionhttp"
)

type exchangeManagerStub struct {
	created identity.CreatedSession
	err     error
	token   string
	calls   int
}

func (manager *exchangeManagerStub) Exchange(_ context.Context, token string, _ time.Time) (identity.CreatedSession, error) {
	manager.calls++
	manager.token = token
	return manager.created, manager.err
}

func TestRecoveryExchangeSetsTheHardenedHostCookieWithoutExposingSubject(t *testing.T) {
	now := time.Date(2026, 9, 22, 10, 0, 0, 0, time.UTC)
	plaintext := "wrs_ses_0123456789abcdef0123456789abcdef_" + strings.Repeat("A", 43)
	digest := sha256.Sum256([]byte(plaintext))
	manager := &exchangeManagerStub{created: identity.CreatedSession{Session: identity.Session{
		ID: "ses_0123456789abcdef0123456789abcdef", SubjectID: "sub_0123456789abcdef0123456789abcdef",
		Prefix: plaintext[:16], TokenDigest: digest, Status: identity.SessionActive, CreatedAt: now, ExpiresAt: now.Add(30 * 24 * time.Hour),
	}, Plaintext: plaintext}}
	handler, err := NewHandler(manager)
	if err != nil {
		t.Fatal(err)
	}
	handler.now = func() time.Time { return now }

	request := httptest.NewRequest(http.MethodPost, Path, strings.NewReader(`{"token":"wrr_rec_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi01234567"}`))
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusNoContent || response.Body.Len() != 0 {
		t.Fatalf("status=%d body=%q", response.Code, response.Body.String())
	}
	cookies := response.Result().Cookies()
	if len(cookies) != 1 || cookies[0].Name != sessionhttp.CookieName || cookies[0].Value != plaintext || cookies[0].Path != "/" || !cookies[0].Secure || !cookies[0].HttpOnly || cookies[0].SameSite != http.SameSiteLaxMode {
		t.Fatalf("cookie=%#v", cookies)
	}
	if strings.Contains(response.Body.String(), string(manager.created.Session.SubjectID)) {
		t.Fatal("subject leaked")
	}
}

func TestRecoveryExchangeAllowsSessionCreatedDuringTheExchange(t *testing.T) {
	startedAt := time.Date(2026, 9, 22, 10, 0, 0, 0, time.UTC)
	createdAt := startedAt.Add(time.Microsecond)
	plaintext := "wrs_ses_0123456789abcdef0123456789abcdef_" + strings.Repeat("B", 43)
	digest := sha256.Sum256([]byte(plaintext))
	manager := &exchangeManagerStub{created: identity.CreatedSession{Session: identity.Session{
		ID: "ses_0123456789abcdef0123456789abcdef", SubjectID: "sub_0123456789abcdef0123456789abcdef",
		Prefix: plaintext[:16], TokenDigest: digest, Status: identity.SessionActive, CreatedAt: createdAt, ExpiresAt: startedAt.Add(sessionLifetime),
	}, Plaintext: plaintext}}
	handler, err := NewHandler(manager)
	if err != nil {
		t.Fatal(err)
	}
	times := []time.Time{startedAt, createdAt.Add(time.Microsecond)}
	handler.now = func() time.Time {
		value := times[0]
		times = times[1:]
		return value
	}
	request := httptest.NewRequest(http.MethodPost, Path, strings.NewReader(`{"token":"wrr_rec_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi01234567"}`))
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusNoContent {
		t.Fatalf("status=%d body=%q", response.Code, response.Body.String())
	}
}

func TestRecoveryExchangeRejectsMissingRepeatedAndMalformedTokensIdentically(t *testing.T) {
	manager := &exchangeManagerStub{}
	handler, _ := NewHandler(manager)
	cases := []string{`{}`, `{"token":"a","token":"b"}`, `{"token":123}`, `{"token":"not-a-token"}`, `{"token":"x","subject_id":"sub_attacker"}`, `{`}
	for _, body := range cases {
		request := httptest.NewRequest(http.MethodPost, Path, strings.NewReader(body))
		request.Header.Set("Content-Type", "application/json")
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		if response.Code != http.StatusUnauthorized || response.Body.String() != "{\"error\":{\"code\":\"unauthorized\",\"message\":\"Unauthorized\"}}\n" {
			t.Fatalf("body %q => status=%d response=%q", body, response.Code, response.Body.String())
		}
	}
	if manager.calls != 0 {
		t.Fatalf("manager calls=%d", manager.calls)
	}
}

func TestRecoveryExchangeRejectsAmbiguousContentTypeBeforePersistence(t *testing.T) {
	manager := &exchangeManagerStub{}
	handler, _ := NewHandler(manager)
	for _, values := range [][]string{{}, {"text/plain"}, {"application/json; charset=iso-8859-1"}, {"application/json", "application/json"}} {
		request := httptest.NewRequest(http.MethodPost, Path, strings.NewReader(`{"token":"wrr_rec_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi01234567"}`))
		request.Header.Del("Content-Type")
		for _, value := range values {
			request.Header.Add("Content-Type", value)
		}
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		if response.Code != http.StatusUnauthorized {
			t.Fatalf("content types %v => status=%d", values, response.Code)
		}
	}
	if manager.calls != 0 {
		t.Fatalf("manager calls=%d", manager.calls)
	}
}

func TestRecoveryExchangeHidesCredentialDenialAndEmitsNoCookie(t *testing.T) {
	manager := &exchangeManagerStub{err: identity.ErrUnauthorized}
	handler, _ := NewHandler(manager)
	request := httptest.NewRequest(http.MethodPost, Path, strings.NewReader(`{"token":"wrr_rec_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi01234567"}`))
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusUnauthorized || len(response.Header().Values("Set-Cookie")) != 0 {
		t.Fatalf("status=%d cookies=%v", response.Code, response.Header().Values("Set-Cookie"))
	}
}

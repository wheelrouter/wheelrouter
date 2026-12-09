package operatorruntime

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageaudithttp"
)

type rejectingOperatorAuthenticator struct {
	calls int
}

type principalOperatorAuthenticator struct{}

func (principalOperatorAuthenticator) AuthenticateOperatorPrincipal(context.Context, usageaudithttp.AuthenticationEvidence) (string, error) {
	return "", errors.New("not an operator")
}

type decisionIDsStub struct{}

func (decisionIDsStub) ResolveDecisionID(context.Context, string, string) (string, error) {
	return "decision_1", nil
}

func (authenticator *rejectingOperatorAuthenticator) AuthenticateOperator(context.Context, usageaudithttp.AuthenticationEvidence) error {
	authenticator.calls++
	return errors.New("not an operator")
}

func TestNewPostgresOperatorCompositionFailsClosedAndDoesNotMountProductRoutes(t *testing.T) {
	now := func() time.Time { return time.Unix(1_800_000_000, 0).UTC() }
	complete := PostgresOperatorDependencies{Authenticator: principalOperatorAuthenticator{}, DecisionIDs: decisionIDsStub{}, ManualReviewAfter: time.Hour, Now: now}
	for _, dependencies := range []PostgresOperatorDependencies{
		{},
		{DecisionIDs: decisionIDsStub{}, ManualReviewAfter: time.Hour, Now: now},
		{Authenticator: principalOperatorAuthenticator{}, ManualReviewAfter: time.Hour, Now: now},
		{Authenticator: principalOperatorAuthenticator{}, DecisionIDs: decisionIDsStub{}, Now: now},
		{Authenticator: principalOperatorAuthenticator{}, DecisionIDs: decisionIDsStub{}, ManualReviewAfter: time.Hour},
	} {
		composition, err := NewPostgresOperatorComposition(&sql.DB{}, dependencies)
		if composition != nil || !errors.Is(err, ErrInvalidConfiguration) {
			t.Fatalf("composition=%#v err=%v", composition, err)
		}
	}
	composition, err := NewPostgresOperatorComposition(&sql.DB{}, complete)
	if err != nil {
		t.Fatal(err)
	}
	response := httptest.NewRecorder()
	composition.Handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/v1/models", nil))
	if response.Code != http.StatusNotFound {
		t.Fatalf("product route status=%d", response.Code)
	}
}

func TestNewPostgresUsageAuditCompositionFailsClosed(t *testing.T) {
	now := func() time.Time { return time.Unix(1_800_000_000, 0).UTC() }
	authenticator := &rejectingOperatorAuthenticator{}
	for _, dependencies := range []PostgresUsageAuditDependencies{
		{},
		{Authenticator: authenticator, Now: now},
		{Authenticator: authenticator, ManualReviewAfter: time.Hour},
	} {
		composition, err := NewPostgresUsageAuditComposition(&sql.DB{}, dependencies)
		if composition != nil || !errors.Is(err, ErrInvalidConfiguration) {
			t.Fatalf("composition=%#v err=%v", composition, err)
		}
	}
	if composition, err := NewPostgresUsageAuditComposition(nil, PostgresUsageAuditDependencies{
		Authenticator: authenticator, ManualReviewAfter: time.Hour, Now: now,
	}); composition != nil || !errors.Is(err, ErrInvalidConfiguration) {
		t.Fatalf("nil database composition=%#v err=%v", composition, err)
	}
}

func TestPostgresUsageAuditCompositionIsOperatorOnlyAndExactlyScoped(t *testing.T) {
	authenticator := &rejectingOperatorAuthenticator{}
	composition, err := NewPostgresUsageAuditComposition(&sql.DB{}, PostgresUsageAuditDependencies{
		Authenticator:     authenticator,
		ManualReviewAfter: time.Hour,
		Now:               func() time.Time { return time.Unix(1_800_000_000, 0).UTC() },
	})
	if err != nil {
		t.Fatal(err)
	}

	for _, request := range []*http.Request{
		httptest.NewRequest(http.MethodGet, usageaudithttp.CollectionPath, nil),
		httptest.NewRequest(http.MethodGet, usageaudithttp.CollectionPath, nil),
	} {
		request.Header.Set("Cookie", "candidate_session=ordinary-session")
		if authenticator.calls == 1 {
			request.Header.Set("Authorization", "Bearer ordinary-api-key")
		}
		response := httptest.NewRecorder()
		composition.Handler.ServeHTTP(response, request)
		if response.Code != http.StatusUnauthorized {
			t.Fatalf("status=%d body=%q", response.Code, response.Body.String())
		}
	}
	if authenticator.calls != 2 {
		t.Fatalf("operator authenticator calls=%d", authenticator.calls)
	}

	response := httptest.NewRecorder()
	composition.Handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/v1/usage", nil))
	if response.Code != http.StatusNotFound || authenticator.calls != 2 {
		t.Fatalf("out-of-scope status=%d auth calls=%d", response.Code, authenticator.calls)
	}
}

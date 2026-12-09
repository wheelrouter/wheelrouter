package usageaudithttp

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usagerecovery"
)

type principalAuthenticatorStub struct {
	principal string
	err       error
	calls     int
}

func (authenticator *principalAuthenticatorStub) AuthenticateOperatorPrincipal(context.Context, AuthenticationEvidence) (string, error) {
	authenticator.calls++
	return authenticator.principal, authenticator.err
}

type decisionIDStub struct {
	id             string
	err            error
	calls          int
	principal      string
	idempotencyKey string
}

func (ids *decisionIDStub) ResolveDecisionID(_ context.Context, principal, idempotencyKey string) (string, error) {
	ids.calls++
	ids.principal = principal
	ids.idempotencyKey = idempotencyKey
	return ids.id, ids.err
}

type recoveryStub struct {
	decision usagerecovery.Decision
	err      error
	calls    int
	command  usagerecovery.Command
}

func (recovery *recoveryStub) Resolve(_ context.Context, command usagerecovery.Command) (usagerecovery.Decision, error) {
	recovery.calls++
	recovery.command = command
	if recovery.err != nil {
		return usagerecovery.Decision{}, recovery.err
	}
	decision := usagerecovery.Decision{Command: command, DecidedAt: time.Unix(1_800_000_000, 0).UTC()}
	return decision, nil
}

func TestMutationHandlerAuthenticatesAndDerivesPrincipalAndDecisionID(t *testing.T) {
	auth := &principalAuthenticatorStub{principal: "operator_incident_commander"}
	ids := &decisionIDStub{id: "decision_generated"}
	recovery := &recoveryStub{}
	handler := newMutationTestHandler(t, auth, ids, recovery)
	request := httptest.NewRequest(http.MethodPost, RecoveryPath, strings.NewReader(`{"request_id":"request_1","attempt_id":"attempt_1","decision":"release","reason_code":"verified_no_usage"}`))
	request.Header.Set("Authorization", "Operator proof")
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Idempotency-Key", "incident-command-42")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK || auth.calls != 1 || ids.calls != 1 || recovery.calls != 1 {
		t.Fatalf("status=%d auth=%d ids=%d recovery=%d body=%q", response.Code, auth.calls, ids.calls, recovery.calls, response.Body.String())
	}
	if recovery.command.OperatorID != auth.principal || recovery.command.DecisionID != ids.id || recovery.command.Kind != usagerecovery.DecisionRelease {
		t.Fatalf("command=%#v", recovery.command)
	}
	if ids.principal != auth.principal || ids.idempotencyKey != "incident-command-42" {
		t.Fatalf("resolver principal=%q idempotency=%q", ids.principal, ids.idempotencyKey)
	}
	if strings.Contains(response.Body.String(), "operator_incident_commander") || strings.Contains(response.Body.String(), "Operator proof") {
		t.Fatalf("response leaked authentication attribution: %s", response.Body.String())
	}
}

func TestMutationHandlerRejectsUnauthorizedAndStrictBodiesBeforeMutation(t *testing.T) {
	valid := `{"request_id":"request_1","attempt_id":"attempt_1","decision":"release","reason_code":"verified_no_usage"}`
	for name, fixture := range map[string]struct {
		auth        *principalAuthenticatorStub
		contentType string
		body        string
	}{
		"unauthorized":       {auth: &principalAuthenticatorStub{err: errors.New("secret detail")}, contentType: "application/json", body: valid},
		"missing principal":  {auth: &principalAuthenticatorStub{}, contentType: "application/json", body: valid},
		"wrong content type": {auth: &principalAuthenticatorStub{principal: "operator_1"}, contentType: "text/plain", body: valid},
		"duplicate field":    {auth: &principalAuthenticatorStub{principal: "operator_1"}, contentType: "application/json", body: `{"request_id":"one","request_id":"two","attempt_id":"attempt_1","decision":"release","reason_code":"reason"}`},
		"unknown field":      {auth: &principalAuthenticatorStub{principal: "operator_1"}, contentType: "application/json", body: `{"request_id":"one","attempt_id":"attempt_1","decision":"release","reason_code":"reason","operator_id":"forged"}`},
		"release receipt":    {auth: &principalAuthenticatorStub{principal: "operator_1"}, contentType: "application/json", body: `{"request_id":"one","attempt_id":"attempt_1","decision":"release","reason_code":"reason","receipt":{"receipt_id":"r","input_tokens":0,"output_tokens":0,"actual_micro_usd":0}}`},
	} {
		t.Run(name, func(t *testing.T) {
			ids, recovery := &decisionIDStub{id: "decision_1"}, &recoveryStub{}
			request := httptest.NewRequest(http.MethodPost, RecoveryPath, strings.NewReader(fixture.body))
			request.Header.Set("Content-Type", fixture.contentType)
			request.Header.Set("Idempotency-Key", "incident-command-42")
			response := httptest.NewRecorder()
			newMutationTestHandler(t, fixture.auth, ids, recovery).ServeHTTP(response, request)
			if response.Code < 400 || recovery.calls != 0 || strings.Contains(response.Body.String(), "secret detail") {
				t.Fatalf("status=%d calls=%d body=%q", response.Code, recovery.calls, response.Body.String())
			}
		})
	}
}

func TestMutationHandlerAcceptsStrictSettlementAndMapsErrorsWithoutRetry(t *testing.T) {
	auth := &principalAuthenticatorStub{principal: "operator_1"}
	ids := &decisionIDStub{id: "decision_1"}
	recovery := &recoveryStub{err: usagerecovery.ErrConflict}
	handler := newMutationTestHandler(t, auth, ids, recovery)
	request := httptest.NewRequest(http.MethodPost, RecoveryPath, strings.NewReader(`{"request_id":"request_1","attempt_id":"attempt_1","decision":"settle","reason_code":"verified_receipt","receipt":{"receipt_id":"receipt_1","provider_request_id":"provider_request_1","input_tokens":2,"output_tokens":3,"actual_micro_usd":4}}`))
	request.Header.Set("Content-Type", "application/json; charset=utf-8")
	request.Header.Set("Idempotency-Key", "incident-command-42")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusConflict || recovery.calls != 1 || ids.calls != 1 || recovery.command.Settlement == nil || recovery.command.Settlement.ActualMicroUSD != 4 {
		t.Fatalf("status=%d calls=%d command=%#v body=%q", response.Code, recovery.calls, recovery.command, response.Body.String())
	}
	assertNoCache(t, response.Header())
}

func TestMutationHandlerRejectsNonCanonicalTransportAndOversizedOrNestedDuplicateJSON(t *testing.T) {
	valid := `{"request_id":"request_1","attempt_id":"attempt_1","decision":"release","reason_code":"verified_no_usage"}`
	for name, fixture := range map[string]struct {
		method         string
		target         string
		body           string
		idempotencyKey []string
	}{
		"wrong method":          {method: http.MethodPut, target: RecoveryPath, body: valid, idempotencyKey: []string{"one"}},
		"query":                 {method: http.MethodPost, target: RecoveryPath + "?force=true", body: valid, idempotencyKey: []string{"one"}},
		"escaped path":          {method: http.MethodPost, target: "/v1/operator/usage/%72ecovery", body: valid, idempotencyKey: []string{"one"}},
		"missing idempotency":   {method: http.MethodPost, target: RecoveryPath, body: valid},
		"duplicate idempotency": {method: http.MethodPost, target: RecoveryPath, body: valid, idempotencyKey: []string{"one", "two"}},
		"nested duplicate":      {method: http.MethodPost, target: RecoveryPath, body: `{"request_id":"request_1","attempt_id":"attempt_1","decision":"settle","reason_code":"verified_receipt","receipt":{"receipt_id":"one","receipt_id":"two","input_tokens":1,"output_tokens":1,"actual_micro_usd":1}}`, idempotencyKey: []string{"one"}},
		"oversized":             {method: http.MethodPost, target: RecoveryPath, body: `{"request_id":"` + strings.Repeat("x", maximumMutationRequestBytes) + `"}`, idempotencyKey: []string{"one"}},
	} {
		t.Run(name, func(t *testing.T) {
			auth := &principalAuthenticatorStub{principal: "operator_1"}
			ids, recovery := &decisionIDStub{id: "decision_1"}, &recoveryStub{}
			request := httptest.NewRequest(fixture.method, fixture.target, strings.NewReader(fixture.body))
			request.Header.Set("Content-Type", "application/json")
			for _, key := range fixture.idempotencyKey {
				request.Header.Add("Idempotency-Key", key)
			}
			response := httptest.NewRecorder()
			newMutationTestHandler(t, auth, ids, recovery).ServeHTTP(response, request)
			if response.Code < 400 || ids.calls != 0 || recovery.calls != 0 {
				t.Fatalf("status=%d ids=%d recovery=%d body=%q", response.Code, ids.calls, recovery.calls, response.Body.String())
			}
			assertNoCache(t, response.Header())
		})
	}
}

func TestMutationHandlerHidesResolverAndServiceErrors(t *testing.T) {
	for name, fixture := range map[string]struct {
		ids      *decisionIDStub
		recovery *recoveryStub
	}{
		"resolver": {ids: &decisionIDStub{err: errors.New("raw resolver secret")}, recovery: &recoveryStub{}},
		"service":  {ids: &decisionIDStub{id: "decision_1"}, recovery: &recoveryStub{err: errors.New("raw database DSN")}},
	} {
		t.Run(name, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodPost, RecoveryPath, strings.NewReader(`{"request_id":"request_1","attempt_id":"attempt_1","decision":"release","reason_code":"verified_no_usage"}`))
			request.Header.Set("Content-Type", "application/json")
			request.Header.Set("Idempotency-Key", "incident-command-42")
			response := httptest.NewRecorder()
			newMutationTestHandler(t, &principalAuthenticatorStub{principal: "operator_1"}, fixture.ids, fixture.recovery).ServeHTTP(response, request)
			if response.Code != http.StatusServiceUnavailable || strings.Contains(response.Body.String(), "raw") || strings.Contains(response.Body.String(), "secret") || strings.Contains(response.Body.String(), "DSN") {
				t.Fatalf("status=%d body=%q", response.Code, response.Body.String())
			}
		})
	}
}

func TestPrincipalAuthenticatorAdapterFailsClosedForBlankPrincipal(t *testing.T) {
	adapter, err := AsReadOnlyAuthenticator(&principalAuthenticatorStub{})
	if err != nil {
		t.Fatal(err)
	}
	if err := adapter.AuthenticateOperator(context.Background(), AuthenticationEvidence{}); err == nil {
		t.Fatal("blank operator principal authenticated on read-only boundary")
	}
}

func newMutationTestHandler(t *testing.T, auth OperatorPrincipalAuthenticator, ids DecisionIDResolver, recovery RecoveryService) http.Handler {
	t.Helper()
	handler, err := NewMutationHandler(auth, ids, recovery)
	if err != nil {
		t.Fatal(err)
	}
	return handler
}

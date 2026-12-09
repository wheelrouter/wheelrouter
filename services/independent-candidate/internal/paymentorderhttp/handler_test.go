package paymentorderhttp

import (
	"context"
	"errors"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/paymentorder"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

const subject = identity.SubjectID("sub_11111111111111111111111111111111")

type resolver struct {
	subject identity.SubjectID
	err     error
}

func (r resolver) ResolveSubject(context.Context) (identity.SubjectID, error) {
	return r.subject, r.err
}

type authenticator struct {
	got    PaymentEvidence
	result AuthenticatedOutcome
	err    error
}

func (a *authenticator) Authenticate(_ context.Context, e PaymentEvidence) (AuthenticatedOutcome, error) {
	a.got = e
	return a.result, a.err
}

type orders struct {
	create paymentorder.CreateCommand
	out    paymentorder.OutcomeCommand
	o      paymentorder.Order
	err    error
}

func (s *orders) Create(_ context.Context, c paymentorder.CreateCommand) (paymentorder.Order, error) {
	s.create = c
	return s.o, s.err
}
func (s *orders) Fulfill(_ context.Context, c paymentorder.OutcomeCommand) (paymentorder.Order, error) {
	s.out = c
	return s.o, s.err
}
func (s *orders) Fail(_ context.Context, c paymentorder.OutcomeCommand) (paymentorder.Order, error) {
	s.out = c
	return s.o, s.err
}
func (s *orders) Get(context.Context, identity.SubjectID, string) (paymentorder.Order, error) {
	return s.o, s.err
}
func order(state paymentorder.State) paymentorder.Order {
	o := paymentorder.Order{OrderID: "ord_1", SubjectID: subject, AmountMicroUSD: 100, State: state, CreatedAt: time.Now(), UpdatedAt: time.Now()}
	if state != paymentorder.StatePending {
		o.Provider = "testpay"
	}
	if state == paymentorder.StateFulfilled {
		o.GrantCreditEventID = 1
	}
	return o
}
func TestOwnerCreateDerivesSubjectAndRejectsDuplicateJSON(t *testing.T) {
	a := &authenticator{}
	s := &orders{o: order(paymentorder.StatePending)}
	h, _ := NewHandler(resolver{subject: subject}, a, s)
	r := httptest.NewRequest("POST", CollectionPath, strings.NewReader(`{"order_id":"ord_1","amount_micro_usd":100,"customer_reference":"ref","idempotency_key":"idem"}`))
	r.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 201 || s.create.SubjectID != subject {
		t.Fatalf("status=%d command=%#v", w.Code, s.create)
	}
	r = httptest.NewRequest("POST", CollectionPath, strings.NewReader(`{"order_id":"a","order_id":"b","amount_micro_usd":1,"customer_reference":"r","idempotency_key":"i"}`))
	r.Header.Set("Content-Type", "application/json")
	w = httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 400 {
		t.Fatalf("duplicate status=%d", w.Code)
	}
}
func TestWebhookTrustsOnlyAuthenticatorFacts(t *testing.T) {
	a := &authenticator{result: AuthenticatedOutcome{Outcome: paymentorder.OutcomeFulfill, OrderID: "ord_1", SubjectID: subject, Provider: "testpay", ProviderEventID: "trusted-event", ProviderReference: "trusted-ref"}}
	s := &orders{o: order(paymentorder.StateFulfilled)}
	h, _ := NewHandler(resolver{err: errors.New("unused")}, a, s)
	r := httptest.NewRequest("POST", CollectionPath+"/ord_1/outcome", strings.NewReader(`{"subject_id":"forged","amount_micro_usd":999,"provider_event_id":"forged"}`))
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("X-Signature", "secret-signature")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 200 || s.out.SubjectID != subject || s.out.ProviderEventID != "trusted-event" {
		t.Fatalf("status=%d command=%#v", w.Code, s.out)
	}
	if !strings.Contains(string(a.got.Body), "forged") || a.got.Header.Get("X-Signature") != "secret-signature" || strings.Contains(w.Body.String(), "secret-signature") || strings.Contains(w.Body.String(), "trusted-event") {
		t.Fatalf("unsafe evidence/response body=%s", w.Body.String())
	}
}

func TestWebhookRejectsInvalidAuthenticatedSubjectAndNonCanonicalJSON(t *testing.T) {
	valid := AuthenticatedOutcome{Outcome: paymentorder.OutcomeFulfill, OrderID: "ord_1", SubjectID: subject, Provider: "testpay", ProviderEventID: "event", ProviderReference: "reference"}
	for _, tc := range []struct {
		body, contentType string
		authenticated     AuthenticatedOutcome
		want              int
	}{
		{`{"x":1,"x":2}`, "application/json", valid, 400},
		{`{} {}`, "application/json", valid, 400},
		{strings.Repeat(" ", int(maxBody)+1), "application/json", valid, 400},
		{`{}`, "text/plain", valid, 400},
		{`{}`, "application/json", AuthenticatedOutcome{Outcome: paymentorder.OutcomeFulfill, OrderID: "ord_1", SubjectID: "forged", Provider: "testpay", ProviderEventID: "event", ProviderReference: "reference"}, 401},
	} {
		a := &authenticator{result: tc.authenticated}
		h, _ := NewHandler(resolver{subject: subject}, a, &orders{})
		r := httptest.NewRequest("POST", CollectionPath+"/ord_1/outcome", strings.NewReader(tc.body))
		r.Header.Set("Content-Type", tc.contentType)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != tc.want {
			t.Fatalf("body=%q status=%d want=%d", tc.body, w.Code, tc.want)
		}
	}
}
func TestBoundaryRejectsWrongPathQueryMethodAndOversize(t *testing.T) {
	h, _ := NewHandler(resolver{subject: subject}, &authenticator{}, &orders{})
	for _, tc := range []struct {
		method, path, body string
		want               int
	}{{"GET", CollectionPath + "?subject_id=x", "", 404}, {"PUT", CollectionPath, "", 405}, {"GET", CollectionPath + "/%2f", "", 404}, {"POST", CollectionPath, strings.Repeat("x", int(maxBody)+1), 400}} {
		r := httptest.NewRequest(tc.method, tc.path, strings.NewReader(tc.body))
		if tc.method == "POST" {
			r.Header.Set("Content-Type", "application/json")
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != tc.want {
			t.Fatalf("%s %s status=%d", tc.method, tc.path, w.Code)
		}
	}
}

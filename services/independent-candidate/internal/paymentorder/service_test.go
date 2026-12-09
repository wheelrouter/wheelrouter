package paymentorder

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"strings"
	"testing"
	"time"
)

const testSubject = identity.SubjectID("sub_11111111111111111111111111111111")

type stub struct {
	create CreateRequest
	out    OutcomeRequest
	o      Order
	e      error
}

func (s *stub) Create(_ context.Context, r CreateRequest) (Order, error) {
	s.create = r
	return s.o, s.e
}
func (s *stub) Fulfill(_ context.Context, r OutcomeRequest) (Order, error) {
	s.out = r
	return s.o, s.e
}
func (s *stub) Fail(_ context.Context, r OutcomeRequest) (Order, error)        { s.out = r; return s.o, s.e }
func (s *stub) Get(context.Context, identity.SubjectID, string) (Order, error) { return s.o, s.e }
func TestServiceHashesSensitivePaymentIdentifiers(t *testing.T) {
	c := CreateCommand{"ord_1", testSubject, 100, "raw-customer", "raw-idem"}
	r := &stub{o: Order{"ord_1", testSubject, 100, StatePending, "", 0, time.Now(), time.Now()}}
	s, _ := NewService(r)
	if _, e := s.Create(context.Background(), c); e != nil {
		t.Fatal(e)
	}
	b, _ := json.Marshal(r.create)
	if strings.Contains(string(b), "raw-") || !ValidateCreateRequest(r.create) {
		t.Fatalf("unsafe request %s", b)
	}
	r.o = Order{"ord_1", testSubject, 100, StateFulfilled, "testpay", 7, time.Now(), time.Now()}
	if _, e := s.Fulfill(context.Background(), OutcomeCommand{"ord_1", testSubject, "testpay", "raw-event", "raw-provider-reference"}); e != nil {
		t.Fatal(e)
	}
	b, _ = json.Marshal(r.out)
	if strings.Contains(string(b), "raw-") || !ValidateOutcomeRequest(r.out) {
		t.Fatalf("unsafe outcome request %s", b)
	}
}
func TestServiceRedactsUnknownErrors(t *testing.T) {
	s, _ := NewService(&stub{e: errors.New("provider secret")})
	_, e := s.Create(context.Background(), CreateCommand{"ord_1", testSubject, 100, "ref", "idem"})
	if !errors.Is(e, ErrUnavailable) || strings.Contains(e.Error(), "secret") {
		t.Fatalf("error=%v", e)
	}
}

// Package paymentorder defines payment-neutral orders that grant customer credit.
package paymentorder

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

var (
	ErrInvalidConfiguration = errors.New("invalid payment order configuration")
	ErrInvalidInput         = errors.New("invalid payment order input")
	ErrConflict             = errors.New("payment order conflict")
	ErrInvalidTransition    = errors.New("invalid payment order transition")
	ErrNotFound             = errors.New("payment order not found")
	ErrSubjectUnavailable   = errors.New("payment order subject unavailable")
	ErrUnavailable          = errors.New("payment order unavailable")
)

type State string

const (
	StatePending   State = "pending"
	StateFulfilled State = "fulfilled"
	StateFailed    State = "failed"
)

type Outcome string

const (
	OutcomeFulfill Outcome = "fulfill"
	OutcomeFail    Outcome = "fail"
)

type CreateCommand struct {
	OrderID                           string
	SubjectID                         identity.SubjectID
	AmountMicroUSD                    int64
	CustomerReference, IdempotencyKey string
}
type OutcomeCommand struct {
	OrderID                                      string
	SubjectID                                    identity.SubjectID
	Provider, ProviderEventID, ProviderReference string
}
type CreateRequest struct {
	OrderID                                                        string
	SubjectID                                                      identity.SubjectID
	AmountMicroUSD                                                 int64
	CustomerReferenceDigest, IdempotencyDigest, RequestFingerprint [sha256.Size]byte
	GrantReference                                                 string
	GrantIdempotencyDigest, GrantRequestFingerprint                [sha256.Size]byte
}
type OutcomeRequest struct {
	Outcome                                                          Outcome
	OrderID                                                          string
	SubjectID                                                        identity.SubjectID
	Provider                                                         string
	ProviderEventDigest, ProviderReferenceDigest, RequestFingerprint [sha256.Size]byte
}
type Order struct {
	OrderID              string
	SubjectID            identity.SubjectID
	AmountMicroUSD       int64
	State                State
	Provider             string
	GrantCreditEventID   int64
	CreatedAt, UpdatedAt time.Time
}
type Repository interface {
	Create(context.Context, CreateRequest) (Order, error)
	Fulfill(context.Context, OutcomeRequest) (Order, error)
	Fail(context.Context, OutcomeRequest) (Order, error)
	Get(context.Context, identity.SubjectID, string) (Order, error)
}
type Service struct{ repository Repository }

func NewService(repository Repository) (*Service, error) {
	if repository == nil {
		return nil, ErrInvalidConfiguration
	}
	return &Service{repository}, nil
}
func (s *Service) Create(ctx context.Context, c CreateCommand) (Order, error) {
	if s == nil || s.repository == nil {
		return Order{}, ErrInvalidConfiguration
	}
	if ctx == nil || ctx.Err() != nil || !validCreate(c) {
		return Order{}, ErrInvalidInput
	}
	r := buildCreate(c)
	o, e := s.repository.Create(ctx, r)
	return validateResult(o, e, c.SubjectID, c.OrderID, StatePending, "")
}
func (s *Service) Fulfill(ctx context.Context, c OutcomeCommand) (Order, error) {
	return s.outcome(ctx, c, OutcomeFulfill)
}
func (s *Service) Fail(ctx context.Context, c OutcomeCommand) (Order, error) {
	return s.outcome(ctx, c, OutcomeFail)
}
func (s *Service) outcome(ctx context.Context, c OutcomeCommand, k Outcome) (Order, error) {
	if s == nil || s.repository == nil {
		return Order{}, ErrInvalidConfiguration
	}
	if ctx == nil || ctx.Err() != nil || !validOutcome(c) {
		return Order{}, ErrInvalidInput
	}
	r := buildOutcome(c, k)
	var o Order
	var e error
	if k == OutcomeFulfill {
		o, e = s.repository.Fulfill(ctx, r)
	} else {
		o, e = s.repository.Fail(ctx, r)
	}
	state := StateFulfilled
	if k == OutcomeFail {
		state = StateFailed
	}
	return validateResult(o, e, c.SubjectID, c.OrderID, state, c.Provider)
}
func (s *Service) Get(ctx context.Context, subject identity.SubjectID, id string) (Order, error) {
	if s == nil || s.repository == nil {
		return Order{}, ErrInvalidConfiguration
	}
	if ctx == nil || ctx.Err() != nil || !validSubject(subject) || !opaque(id) {
		return Order{}, ErrInvalidInput
	}
	o, e := s.repository.Get(ctx, subject, id)
	return validateResult(o, e, subject, id, o.State, o.Provider)
}
func validateResult(o Order, e error, subject identity.SubjectID, id string, state State, provider string) (Order, error) {
	if e != nil {
		return Order{}, safe(e)
	}
	if !ValidOrder(o) || o.SubjectID != subject || o.OrderID != id || o.State != state || (provider != "" && o.Provider != provider) {
		return Order{}, ErrUnavailable
	}
	return o, nil
}
func ValidateCreateRequest(r CreateRequest) bool {
	grantDigest := digest("grant-reference", r.OrderID)
	wantReference := "payment_order_grant_" + hex.EncodeToString(grantDigest[:])
	return validSubject(r.SubjectID) && r.AmountMicroUSD > 0 && opaque(r.OrderID) && r.CustomerReferenceDigest != ([32]byte{}) && r.IdempotencyDigest != ([32]byte{}) && r.RequestFingerprint == createFingerprint(r) && regexp.MustCompile(`^payment_order_grant_[0-9a-f]{64}$`).MatchString(r.GrantReference) && r.GrantReference == wantReference && r.GrantIdempotencyDigest == digest("grant-idempotency", r.OrderID) && r.GrantRequestFingerprint == digest("grant-request", string(r.SubjectID), r.GrantReference)
}
func ValidateOutcomeRequest(r OutcomeRequest) bool {
	return (r.Outcome == OutcomeFulfill || r.Outcome == OutcomeFail) && validSubject(r.SubjectID) && opaque(r.OrderID) && validProvider(r.Provider) && r.ProviderEventDigest != ([32]byte{}) && r.ProviderReferenceDigest != ([32]byte{}) && r.RequestFingerprint == outcomeFingerprint(r)
}
func ValidOrder(o Order) bool {
	if !validSubject(o.SubjectID) || !opaque(o.OrderID) || o.AmountMicroUSD <= 0 || o.CreatedAt.IsZero() || o.UpdatedAt.Before(o.CreatedAt) {
		return false
	}
	switch o.State {
	case StatePending:
		return o.Provider == "" && o.GrantCreditEventID == 0
	case StateFulfilled:
		return validProvider(o.Provider) && o.GrantCreditEventID > 0
	case StateFailed:
		return validProvider(o.Provider) && o.GrantCreditEventID == 0
	}
	return false
}
func buildCreate(c CreateCommand) CreateRequest {
	r := CreateRequest{OrderID: c.OrderID, SubjectID: c.SubjectID, AmountMicroUSD: c.AmountMicroUSD, CustomerReferenceDigest: digest("customer-reference", c.CustomerReference), IdempotencyDigest: digest("create-idempotency", c.IdempotencyKey)}
	r.RequestFingerprint = createFingerprint(r)
	d := digest("grant-reference", c.OrderID)
	r.GrantReference = "payment_order_grant_" + hex.EncodeToString(d[:])
	r.GrantIdempotencyDigest = digest("grant-idempotency", c.OrderID)
	r.GrantRequestFingerprint = digest("grant-request", string(r.SubjectID), r.GrantReference)
	return r
}
func buildOutcome(c OutcomeCommand, o Outcome) OutcomeRequest {
	r := OutcomeRequest{Outcome: o, OrderID: c.OrderID, SubjectID: c.SubjectID, Provider: c.Provider, ProviderEventDigest: digest("provider-event", c.Provider, c.ProviderEventID), ProviderReferenceDigest: digest("provider-reference", c.Provider, c.ProviderReference)}
	r.RequestFingerprint = outcomeFingerprint(r)
	return r
}
func createFingerprint(r CreateRequest) [32]byte {
	return jsonDigest(struct {
		V string
		S identity.SubjectID
		O string
		A int64
		R [32]byte
	}{"v1", r.SubjectID, r.OrderID, r.AmountMicroUSD, r.CustomerReferenceDigest})
}
func outcomeFingerprint(r OutcomeRequest) [32]byte {
	return jsonDigest(struct {
		V     string
		O     Outcome
		S     identity.SubjectID
		ID, P string
		E, R  [32]byte
	}{"v1", r.Outcome, r.SubjectID, r.OrderID, r.Provider, r.ProviderEventDigest, r.ProviderReferenceDigest})
}
func jsonDigest(v any) [32]byte { b, _ := json.Marshal(v); return sha256.Sum256(b) }
func digest(domain string, values ...string) [32]byte {
	h := sha256.New()
	h.Write([]byte("wheelrouter-payment-order-" + domain + "-v1"))
	for _, v := range values {
		h.Write([]byte{0})
		h.Write([]byte(v))
	}
	var out [32]byte
	copy(out[:], h.Sum(nil))
	return out
}
func validCreate(c CreateCommand) bool {
	return validSubject(c.SubjectID) && c.AmountMicroUSD > 0 && opaque(c.OrderID) && opaque(c.CustomerReference) && opaque(c.IdempotencyKey)
}
func validOutcome(c OutcomeCommand) bool {
	return validSubject(c.SubjectID) && opaque(c.OrderID) && validProvider(c.Provider) && opaque(c.ProviderEventID) && opaque(c.ProviderReference)
}
func validProvider(v string) bool { return regexp.MustCompile(`^[a-z0-9_-]{1,64}$`).MatchString(v) }
func validSubject(v identity.SubjectID) bool {
	p, e := identity.ParseSubjectID(string(v))
	return e == nil && p == v
}
func opaque(v string) bool {
	if v == "" || len(v) > 256 || !utf8.ValidString(v) || strings.TrimSpace(v) != v {
		return false
	}
	for _, r := range v {
		if r < 0x21 || r == 0x7f {
			return false
		}
	}
	return true
}
func safe(e error) error {
	for _, x := range []error{ErrInvalidInput, ErrConflict, ErrInvalidTransition, ErrNotFound, ErrSubjectUnavailable, ErrUnavailable} {
		if errors.Is(e, x) {
			return x
		}
	}
	return ErrUnavailable
}

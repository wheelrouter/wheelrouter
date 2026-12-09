// Package paymentorderhttp exposes an unmounted strict HTTP boundary for payment orders.
package paymentorderhttp

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/paymentorder"
)

const CollectionPath = "/v1/payment-orders"
const pathPrefix = CollectionPath + "/"
const maxBody = int64(256 * 1024)

var ErrInvalidConfiguration = errors.New("invalid payment order HTTP configuration")

type SubjectResolver interface {
	ResolveSubject(context.Context) (identity.SubjectID, error)
}
type PaymentEvidence struct {
	Header http.Header
	Body   []byte
}
type AuthenticatedOutcome struct {
	Outcome                                      paymentorder.Outcome
	OrderID                                      string
	SubjectID                                    identity.SubjectID
	Provider, ProviderEventID, ProviderReference string
}
type PaymentAuthenticator interface {
	Authenticate(context.Context, PaymentEvidence) (AuthenticatedOutcome, error)
}
type OrderService interface {
	Create(context.Context, paymentorder.CreateCommand) (paymentorder.Order, error)
	Fulfill(context.Context, paymentorder.OutcomeCommand) (paymentorder.Order, error)
	Fail(context.Context, paymentorder.OutcomeCommand) (paymentorder.Order, error)
	Get(context.Context, identity.SubjectID, string) (paymentorder.Order, error)
}
type Handler struct {
	subjects SubjectResolver
	auth     PaymentAuthenticator
	orders   OrderService
}

func NewHandler(subjects SubjectResolver, auth PaymentAuthenticator, orders OrderService) (*Handler, error) {
	if subjects == nil || auth == nil || orders == nil {
		return nil, ErrInvalidConfiguration
	}
	return &Handler{subjects, auth, orders}, nil
}
func (h *Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	headers(w.Header())
	p := r.URL.EscapedPath()
	if p != r.URL.Path || r.URL.RawQuery != "" || r.URL.ForceQuery {
		http.NotFound(w, r)
		return
	}
	if p == CollectionPath {
		if r.Method != http.MethodPost {
			allow(w, http.MethodPost)
			return
		}
		h.create(w, r)
		return
	}
	if !strings.HasPrefix(p, pathPrefix) {
		http.NotFound(w, r)
		return
	}
	rest := strings.TrimPrefix(p, pathPrefix)
	if strings.HasSuffix(rest, "/outcome") {
		id := strings.TrimSuffix(rest, "/outcome")
		if !validID(id) || strings.Contains(id, "/") {
			http.NotFound(w, r)
			return
		}
		if r.Method != http.MethodPost {
			allow(w, http.MethodPost)
			return
		}
		h.outcome(w, r, id)
		return
	}
	if !validID(rest) || strings.Contains(rest, "/") {
		http.NotFound(w, r)
		return
	}
	if r.Method != http.MethodGet {
		allow(w, http.MethodGet)
		return
	}
	if hasBody(r) {
		bad(w)
		return
	}
	subject, ok := h.subject(w, r)
	if !ok {
		return
	}
	o, e := h.orders.Get(r.Context(), subject, rest)
	if e != nil {
		serviceError(w, e)
		return
	}
	write(w, http.StatusOK, responseOf(o))
}
func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	if !jsonType(r.Header) {
		bad(w)
		return
	}
	subject, ok := h.subject(w, r)
	if !ok {
		return
	}
	body, e := readBody(w, r)
	if e != nil {
		bad(w)
		return
	}
	fields, e := unique(body)
	if e != nil {
		bad(w)
		return
	}
	allowed := map[string]bool{"order_id": true, "amount_micro_usd": true, "customer_reference": true, "idempotency_key": true}
	for k := range fields {
		if !allowed[k] {
			bad(w)
			return
		}
	}
	var x struct {
		OrderID                string
		Amount                 int64
		Reference, Idempotency string
	}
	if len(fields) != 4 || json.Unmarshal(fields["order_id"], &x.OrderID) != nil || json.Unmarshal(fields["amount_micro_usd"], &x.Amount) != nil || json.Unmarshal(fields["customer_reference"], &x.Reference) != nil || json.Unmarshal(fields["idempotency_key"], &x.Idempotency) != nil {
		bad(w)
		return
	}
	o, e := h.orders.Create(r.Context(), paymentorder.CreateCommand{OrderID: x.OrderID, SubjectID: subject, AmountMicroUSD: x.Amount, CustomerReference: x.Reference, IdempotencyKey: x.Idempotency})
	if e != nil {
		serviceError(w, e)
		return
	}
	write(w, http.StatusCreated, responseOf(o))
}
func (h *Handler) outcome(w http.ResponseWriter, r *http.Request, id string) {
	if !jsonType(r.Header) {
		bad(w)
		return
	}
	body, e := readBody(w, r)
	if e != nil {
		bad(w)
		return
	}
	if _, e := unique(body); e != nil {
		bad(w)
		return
	}
	a, e := h.auth.Authenticate(r.Context(), PaymentEvidence{r.Header.Clone(), body})
	if e != nil || a.OrderID != id || !validAuthenticatedOutcome(a) {
		writeErr(w, http.StatusUnauthorized, "unauthorized", "Unauthorized")
		return
	}
	c := paymentorder.OutcomeCommand{OrderID: a.OrderID, SubjectID: a.SubjectID, Provider: a.Provider, ProviderEventID: a.ProviderEventID, ProviderReference: a.ProviderReference}
	var o paymentorder.Order
	if a.Outcome == paymentorder.OutcomeFulfill {
		o, e = h.orders.Fulfill(r.Context(), c)
	} else if a.Outcome == paymentorder.OutcomeFail {
		o, e = h.orders.Fail(r.Context(), c)
	} else {
		writeErr(w, http.StatusUnauthorized, "unauthorized", "Unauthorized")
		return
	}
	if e != nil {
		serviceError(w, e)
		return
	}
	write(w, http.StatusOK, responseOf(o))
}
func (h *Handler) subject(w http.ResponseWriter, r *http.Request) (identity.SubjectID, bool) {
	s, e := h.subjects.ResolveSubject(r.Context())
	parsed, parseErr := identity.ParseSubjectID(string(s))
	if e != nil || parseErr != nil || parsed != s {
		writeErr(w, 401, "unauthorized", "Unauthorized")
		return "", false
	}
	return s, true
}

type response struct {
	Object         string             `json:"object"`
	OrderID        string             `json:"order_id"`
	AmountMicroUSD int64              `json:"amount_micro_usd"`
	State          paymentorder.State `json:"state"`
	Provider       string             `json:"provider,omitempty"`
	CreatedAt      time.Time          `json:"created_at"`
	UpdatedAt      time.Time          `json:"updated_at"`
}

func responseOf(o paymentorder.Order) response {
	return response{"wheelrouter.payment_order.v1", o.OrderID, o.AmountMicroUSD, o.State, o.Provider, o.CreatedAt.UTC(), o.UpdatedAt.UTC()}
}
func serviceError(w http.ResponseWriter, e error) {
	switch {
	case errors.Is(e, paymentorder.ErrInvalidInput):
		bad(w)
	case errors.Is(e, paymentorder.ErrConflict), errors.Is(e, paymentorder.ErrInvalidTransition):
		writeErr(w, 409, "conflict", "Conflict")
	case errors.Is(e, paymentorder.ErrNotFound):
		writeErr(w, 404, "not_found", "Payment order not found")
	default:
		writeErr(w, 503, "service_unavailable", "Service unavailable")
	}
}
func readBody(w http.ResponseWriter, r *http.Request) ([]byte, error) {
	r.Body = http.MaxBytesReader(w, r.Body, maxBody)
	b, e := io.ReadAll(r.Body)
	if e != nil || len(b) == 0 {
		return nil, errors.New("invalid")
	}
	return b, nil
}
func unique(b []byte) (map[string]json.RawMessage, error) {
	d := json.NewDecoder(bytes.NewReader(b))
	tok, e := d.Token()
	if e != nil || tok != json.Delim('{') {
		return nil, errors.New("invalid")
	}
	m := map[string]json.RawMessage{}
	for d.More() {
		t, e := d.Token()
		k, ok := t.(string)
		if e != nil || !ok || m[k] != nil {
			return nil, errors.New("invalid")
		}
		var v json.RawMessage
		if d.Decode(&v) != nil {
			return nil, errors.New("invalid")
		}
		m[k] = v
	}
	if _, e = d.Token(); e != nil {
		return nil, e
	}
	var x any
	if e = d.Decode(&x); !errors.Is(e, io.EOF) {
		return nil, errors.New("invalid")
	}
	return m, nil
}
func jsonType(h http.Header) bool {
	v := h.Values("Content-Type")
	if len(v) != 1 {
		return false
	}
	m, p, e := mime.ParseMediaType(v[0])
	return e == nil && m == "application/json" && (len(p) == 0 || len(p) == 1 && strings.EqualFold(p["charset"], "utf-8"))
}
func validID(s string) bool { return s != "" && len(s) <= 256 && strings.TrimSpace(s) == s }
func validAuthenticatedOutcome(a AuthenticatedOutcome) bool {
	parsed, err := identity.ParseSubjectID(string(a.SubjectID))
	providerOK, _ := regexp.MatchString(`^[a-z0-9_-]{1,64}$`, a.Provider)
	return err == nil && parsed == a.SubjectID && validID(a.OrderID) && providerOK && validID(a.ProviderEventID) && validID(a.ProviderReference) && (a.Outcome == paymentorder.OutcomeFulfill || a.Outcome == paymentorder.OutcomeFail)
}
func hasBody(r *http.Request) bool {
	return r.Body != nil && r.Body != http.NoBody || r.ContentLength != 0 || len(r.TransferEncoding) > 0
}
func allow(w http.ResponseWriter, m string) {
	w.Header().Set("Allow", m)
	writeErr(w, 405, "method_not_allowed", "Method not allowed")
}
func bad(w http.ResponseWriter) { writeErr(w, 400, "invalid_request", "Invalid request") }
func headers(h http.Header) {
	h.Set("Cache-Control", "no-store")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Referrer-Policy", "no-referrer")
}
func writeErr(w http.ResponseWriter, s int, c, m string) {
	write(w, s, map[string]any{"error": map[string]string{"code": c, "message": m}})
}
func write(w http.ResponseWriter, s int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(s)
	_ = json.NewEncoder(w).Encode(v)
}

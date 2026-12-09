package persistence

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/creditledger"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/paymentorder"
	"strings"
)

const paymentOrderColumns = `order_id, subject_id, amount_micro_usd, state, provider, grant_credit_event_id, created_at, updated_at`
const findPaymentOrderSQL = `SELECT ` + paymentOrderColumns + `, customer_reference_digest, create_idempotency_digest, create_request_digest, grant_reference, grant_idempotency_digest, grant_request_digest, provider_event_digest, provider_reference_digest, outcome_request_digest FROM independent_candidate_identity.payment_orders WHERE subject_id=$1 AND order_id=$2 FOR UPDATE`

type PostgresPaymentOrderRepository struct{ db *sql.DB }

var _ paymentorder.Repository = (*PostgresPaymentOrderRepository)(nil)

func NewPostgresPaymentOrderRepository(db *sql.DB) (*PostgresPaymentOrderRepository, error) {
	if db == nil {
		return nil, paymentorder.ErrInvalidConfiguration
	}
	return &PostgresPaymentOrderRepository{db}, nil
}
func (r *PostgresPaymentOrderRepository) Create(ctx context.Context, q paymentorder.CreateRequest) (paymentorder.Order, error) {
	if r == nil || r.db == nil || ctx == nil || ctx.Err() != nil || !paymentorder.ValidateCreateRequest(q) {
		return paymentorder.Order{}, paymentorder.ErrInvalidInput
	}
	tx, e := r.db.BeginTx(ctx, nil)
	if e != nil {
		return paymentorder.Order{}, paymentorder.ErrUnavailable
	}
	defer tx.Rollback()
	if e = lockPaymentSubject(ctx, tx, q.SubjectID); e != nil {
		return paymentorder.Order{}, e
	}
	o, s, e := scanStoredOrder(tx.QueryRowContext(ctx, `SELECT `+paymentOrderColumns+`, customer_reference_digest, create_idempotency_digest, create_request_digest, grant_reference, grant_idempotency_digest, grant_request_digest, provider_event_digest, provider_reference_digest, outcome_request_digest FROM independent_candidate_identity.payment_orders WHERE subject_id=$1 AND create_idempotency_digest=$2`, q.SubjectID, q.IdempotencyDigest[:]))
	if e == nil {
		if !createMatches(o, s, q) {
			return paymentorder.Order{}, paymentorder.ErrConflict
		}
		if e = tx.Commit(); e != nil {
			return paymentorder.Order{}, paymentorder.ErrUnavailable
		}
		return o, nil
	}
	if !errors.Is(e, sql.ErrNoRows) {
		return paymentorder.Order{}, paymentorder.ErrUnavailable
	}
	o, e = scanOrder(tx.QueryRowContext(ctx, `INSERT INTO independent_candidate_identity.payment_orders(order_id,subject_id,amount_micro_usd,customer_reference_digest,create_idempotency_digest,create_request_digest,grant_reference,grant_idempotency_digest,grant_request_digest) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING `+paymentOrderColumns, q.OrderID, q.SubjectID, q.AmountMicroUSD, q.CustomerReferenceDigest[:], q.IdempotencyDigest[:], q.RequestFingerprint[:], q.GrantReference, q.GrantIdempotencyDigest[:], q.GrantRequestFingerprint[:]))
	if errors.Is(e, paymentorder.ErrConflict) {
		return paymentorder.Order{}, e
	}
	if e != nil {
		return paymentorder.Order{}, paymentorder.ErrUnavailable
	}
	if e = tx.Commit(); e != nil {
		return paymentorder.Order{}, paymentorder.ErrUnavailable
	}
	return o, nil
}
func (r *PostgresPaymentOrderRepository) Fulfill(ctx context.Context, q paymentorder.OutcomeRequest) (paymentorder.Order, error) {
	if q.Outcome != paymentorder.OutcomeFulfill {
		return paymentorder.Order{}, paymentorder.ErrInvalidInput
	}
	return r.outcome(ctx, q)
}
func (r *PostgresPaymentOrderRepository) Fail(ctx context.Context, q paymentorder.OutcomeRequest) (paymentorder.Order, error) {
	if q.Outcome != paymentorder.OutcomeFail {
		return paymentorder.Order{}, paymentorder.ErrInvalidInput
	}
	return r.outcome(ctx, q)
}
func (r *PostgresPaymentOrderRepository) outcome(ctx context.Context, q paymentorder.OutcomeRequest) (paymentorder.Order, error) {
	if r == nil || r.db == nil || ctx == nil || ctx.Err() != nil || !paymentorder.ValidateOutcomeRequest(q) {
		return paymentorder.Order{}, paymentorder.ErrInvalidInput
	}
	tx, e := r.db.BeginTx(ctx, nil)
	if e != nil {
		return paymentorder.Order{}, paymentorder.ErrUnavailable
	}
	defer tx.Rollback()
	if e = lockPaymentSubject(ctx, tx, q.SubjectID); e != nil {
		return paymentorder.Order{}, e
	}
	o, s, e := scanStoredOrder(tx.QueryRowContext(ctx, findPaymentOrderSQL, q.SubjectID, q.OrderID))
	if errors.Is(e, sql.ErrNoRows) {
		return paymentorder.Order{}, paymentorder.ErrNotFound
	}
	if e != nil {
		return paymentorder.Order{}, paymentorder.ErrUnavailable
	}
	want := paymentorder.StateFulfilled
	if q.Outcome == paymentorder.OutcomeFail {
		want = paymentorder.StateFailed
	}
	if o.State != paymentorder.StatePending {
		if o.State != want {
			return paymentorder.Order{}, paymentorder.ErrInvalidTransition
		}
		if !outcomeMatches(s, q) {
			return paymentorder.Order{}, paymentorder.ErrConflict
		}
		tx.Commit()
		return o, nil
	}
	var event any
	if q.Outcome == paymentorder.OutcomeFulfill {
		credit, e := scanCreditEvent(tx.QueryRowContext(ctx, insertCreditEventSQL, q.SubjectID, string(creditledger.EventGrant), o.AmountMicroUSD, s.grantReference, s.grantID, s.grantRequest))
		if errors.Is(e, creditledger.ErrConflict) {
			return paymentorder.Order{}, paymentorder.ErrConflict
		}
		if e != nil {
			return paymentorder.Order{}, paymentorder.ErrUnavailable
		}
		event = credit.ID
	}
	o, e = scanOrder(tx.QueryRowContext(ctx, `UPDATE independent_candidate_identity.payment_orders SET state=$3,provider=$4,provider_event_digest=$5,provider_reference_digest=$6,outcome_request_digest=$7,grant_credit_event_id=$8,updated_at=CURRENT_TIMESTAMP WHERE subject_id=$1 AND order_id=$2 AND state='pending' RETURNING `+paymentOrderColumns, q.SubjectID, q.OrderID, string(want), q.Provider, q.ProviderEventDigest[:], q.ProviderReferenceDigest[:], q.RequestFingerprint[:], event))
	if e != nil {
		return paymentorder.Order{}, e
	}
	if e = tx.Commit(); e != nil {
		return paymentorder.Order{}, paymentorder.ErrUnavailable
	}
	return o, nil
}
func (r *PostgresPaymentOrderRepository) Get(ctx context.Context, s identity.SubjectID, id string) (paymentorder.Order, error) {
	parsed, parseErr := identity.ParseSubjectID(string(s))
	if r == nil || r.db == nil || ctx == nil || ctx.Err() != nil || parseErr != nil || parsed != s || id == "" || strings.TrimSpace(id) != id {
		return paymentorder.Order{}, paymentorder.ErrInvalidInput
	}
	o, e := scanOrder(r.db.QueryRowContext(ctx, `SELECT `+paymentOrderColumns+` FROM independent_candidate_identity.payment_orders WHERE subject_id=$1 AND order_id=$2`, s, id))
	if errors.Is(e, sql.ErrNoRows) {
		return o, paymentorder.ErrNotFound
	}
	return o, e
}

type storedOrder struct {
	customer, createID, createRequest                        []byte
	grantReference                                           string
	grantID, grantRequest, event, providerReference, outcome []byte
}

func scanStoredOrder(row rowScanner) (paymentorder.Order, storedOrder, error) {
	var o paymentorder.Order
	var subject, state string
	var provider sql.NullString
	var grant sql.NullInt64
	var s storedOrder
	if e := row.Scan(&o.OrderID, &subject, &o.AmountMicroUSD, &state, &provider, &grant, &o.CreatedAt, &o.UpdatedAt, &s.customer, &s.createID, &s.createRequest, &s.grantReference, &s.grantID, &s.grantRequest, &s.event, &s.providerReference, &s.outcome); e != nil {
		if errors.Is(e, sql.ErrNoRows) {
			return o, s, sql.ErrNoRows
		}
		return o, s, paymentorder.ErrUnavailable
	}
	return hydrateOrder(o, subject, state, provider, grant), s, nil
}
func scanOrder(row rowScanner) (paymentorder.Order, error) {
	var o paymentorder.Order
	var subject, state string
	var provider sql.NullString
	var grant sql.NullInt64
	if e := row.Scan(&o.OrderID, &subject, &o.AmountMicroUSD, &state, &provider, &grant, &o.CreatedAt, &o.UpdatedAt); e != nil {
		if errors.Is(e, sql.ErrNoRows) {
			return o, sql.ErrNoRows
		}
		if isUniqueViolation(e) {
			return o, paymentorder.ErrConflict
		}
		return o, paymentorder.ErrUnavailable
	}
	o = hydrateOrder(o, subject, state, provider, grant)
	if !paymentorder.ValidOrder(o) {
		return o, paymentorder.ErrUnavailable
	}
	return o, nil
}
func hydrateOrder(o paymentorder.Order, subject, state string, provider sql.NullString, grant sql.NullInt64) paymentorder.Order {
	o.SubjectID = identity.SubjectID(subject)
	o.State = paymentorder.State(state)
	if provider.Valid {
		o.Provider = provider.String
	}
	if grant.Valid {
		o.GrantCreditEventID = grant.Int64
	}
	o.CreatedAt = o.CreatedAt.UTC()
	o.UpdatedAt = o.UpdatedAt.UTC()
	return o
}
func lockPaymentSubject(ctx context.Context, tx *sql.Tx, s identity.SubjectID) error {
	var status string
	if e := tx.QueryRowContext(ctx, lockCreditSubjectSQL, s).Scan(&status); e != nil {
		if errors.Is(e, sql.ErrNoRows) {
			return paymentorder.ErrSubjectUnavailable
		}
		return paymentorder.ErrUnavailable
	}
	if status != string(identity.SubjectActive) {
		return paymentorder.ErrSubjectUnavailable
	}
	return nil
}
func createMatches(o paymentorder.Order, s storedOrder, q paymentorder.CreateRequest) bool {
	return o.OrderID == q.OrderID && o.SubjectID == q.SubjectID && o.AmountMicroUSD == q.AmountMicroUSD && bytes.Equal(s.customer, q.CustomerReferenceDigest[:]) && bytes.Equal(s.createID, q.IdempotencyDigest[:]) && bytes.Equal(s.createRequest, q.RequestFingerprint[:]) && s.grantReference == q.GrantReference && bytes.Equal(s.grantID, q.GrantIdempotencyDigest[:]) && bytes.Equal(s.grantRequest, q.GrantRequestFingerprint[:])
}
func outcomeMatches(s storedOrder, q paymentorder.OutcomeRequest) bool {
	return bytes.Equal(s.event, q.ProviderEventDigest[:]) && bytes.Equal(s.providerReference, q.ProviderReferenceDigest[:]) && bytes.Equal(s.outcome, q.RequestFingerprint[:])
}

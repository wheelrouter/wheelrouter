package persistence

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"math"
	"strconv"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/creditledger"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

const creditEventColumns = `event_id, subject_id, event_kind, amount_micro_usd,
external_reference, balance_after_micro_usd, created_at`

const lockCreditSubjectSQL = `
SELECT status
FROM independent_candidate_identity.subjects
WHERE id = $1
FOR UPDATE`

const findCreditEventByIdempotencySQL = `
SELECT ` + creditEventColumns + `, request_digest
FROM independent_candidate_identity.customer_credit_events
WHERE subject_id = $1 AND idempotency_digest = $2`

const findCreditEventByReferenceSQL = `
SELECT 1
FROM independent_candidate_identity.customer_credit_events
WHERE subject_id = $1 AND external_reference = $2`

const creditBalanceSQL = `
SELECT COALESCE(SUM(
    CASE event_kind WHEN 'grant' THEN amount_micro_usd::numeric ELSE -amount_micro_usd::numeric END
), 0)::text
FROM independent_candidate_identity.customer_credit_events
WHERE subject_id = $1`

const insertCreditEventSQL = `
INSERT INTO independent_candidate_identity.customer_credit_events
    (subject_id, event_kind, amount_micro_usd, external_reference, idempotency_digest, request_digest)
VALUES ($1, $2, $3, $4, $5, $6)
RETURNING ` + creditEventColumns

type PostgresCustomerCreditRepository struct{ db *sql.DB }

var _ creditledger.Repository = (*PostgresCustomerCreditRepository)(nil)

func NewPostgresCustomerCreditRepository(db *sql.DB) (*PostgresCustomerCreditRepository, error) {
	if db == nil {
		return nil, creditledger.ErrInvalidConfiguration
	}
	return &PostgresCustomerCreditRepository{db: db}, nil
}

func (repository *PostgresCustomerCreditRepository) ApplyEvent(ctx context.Context, request creditledger.EventRequest) (creditledger.Result, error) {
	if repository == nil || repository.db == nil || ctx == nil || ctx.Err() != nil || !creditledger.ValidateEventRequest(request) {
		return creditledger.Result{}, creditledger.ErrInvalidInput
	}
	transaction, err := repository.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return creditledger.Result{}, creditledger.ErrUnavailable
	}
	defer func() { _ = transaction.Rollback() }()

	var subjectStatus string
	if err := transaction.QueryRowContext(ctx, lockCreditSubjectSQL, string(request.SubjectID)).Scan(&subjectStatus); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return creditledger.Result{}, creditledger.ErrSubjectUnavailable
		}
		return creditledger.Result{}, creditledger.ErrUnavailable
	}
	if subjectStatus != string(identity.SubjectActive) {
		return creditledger.Result{}, creditledger.ErrSubjectUnavailable
	}

	existing, requestDigest, err := scanCreditEventWithDigest(transaction.QueryRowContext(
		ctx, findCreditEventByIdempotencySQL, string(request.SubjectID), request.IdempotencyDigest[:],
	))
	if err == nil {
		if !bytes.Equal(requestDigest, request.RequestFingerprint[:]) || !creditEventMatchesRequest(existing, request) {
			return creditledger.Result{}, creditledger.ErrConflict
		}
		if err := transaction.Commit(); err != nil {
			return creditledger.Result{}, creditledger.ErrUnavailable
		}
		return creditledger.Result{Event: existing, BalanceMicroUSD: existing.BalanceAfterMicroUSD}, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return creditledger.Result{}, err
	}

	var marker int
	err = transaction.QueryRowContext(ctx, findCreditEventByReferenceSQL, string(request.SubjectID), request.ExternalReference).Scan(&marker)
	if err == nil {
		return creditledger.Result{}, creditledger.ErrConflict
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return creditledger.Result{}, creditledger.ErrUnavailable
	}

	balance, err := scanCreditBalance(transaction.QueryRowContext(ctx, creditBalanceSQL, string(request.SubjectID)))
	if err != nil {
		return creditledger.Result{}, err
	}
	nextBalance, err := calculateNextCreditBalance(balance, request.Kind, request.AmountMicroUSD)
	if err != nil {
		return creditledger.Result{}, err
	}
	event, err := scanCreditEvent(transaction.QueryRowContext(ctx, insertCreditEventSQL,
		string(request.SubjectID), string(request.Kind), request.AmountMicroUSD, request.ExternalReference,
		request.IdempotencyDigest[:], request.RequestFingerprint[:],
	))
	if isUniqueViolation(err) {
		return creditledger.Result{}, creditledger.ErrConflict
	}
	if err != nil {
		return creditledger.Result{}, err
	}
	if !creditEventMatchesRequest(event, request) || event.BalanceAfterMicroUSD != nextBalance {
		return creditledger.Result{}, creditledger.ErrUnavailable
	}
	if err := transaction.Commit(); err != nil {
		return creditledger.Result{}, creditledger.ErrUnavailable
	}
	return creditledger.Result{Event: event, BalanceMicroUSD: event.BalanceAfterMicroUSD}, nil
}

func (repository *PostgresCustomerCreditRepository) Balance(ctx context.Context, subjectID identity.SubjectID) (int64, error) {
	if repository == nil || repository.db == nil || ctx == nil || ctx.Err() != nil {
		return 0, creditledger.ErrInvalidInput
	}
	parsed, err := identity.ParseSubjectID(string(subjectID))
	if err != nil || parsed != subjectID {
		return 0, creditledger.ErrInvalidInput
	}
	var exists int
	if err := repository.db.QueryRowContext(ctx, `SELECT 1 FROM independent_candidate_identity.subjects WHERE id = $1`, string(subjectID)).Scan(&exists); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return 0, creditledger.ErrSubjectUnavailable
		}
		return 0, creditledger.ErrUnavailable
	}
	return scanCreditBalance(repository.db.QueryRowContext(ctx, creditBalanceSQL, string(subjectID)))
}

func scanCreditEventWithDigest(row rowScanner) (creditledger.Event, []byte, error) {
	var (
		event         creditledger.Event
		subjectID     string
		kind          string
		requestDigest []byte
	)
	if err := row.Scan(
		&event.ID, &subjectID, &kind, &event.AmountMicroUSD, &event.ExternalReference,
		&event.BalanceAfterMicroUSD, &event.CreatedAt, &requestDigest,
	); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return creditledger.Event{}, nil, sql.ErrNoRows
		}
		return creditledger.Event{}, nil, creditledger.ErrUnavailable
	}
	parsedSubject, err := identity.ParseSubjectID(subjectID)
	if err != nil || len(requestDigest) != 32 {
		return creditledger.Event{}, nil, creditledger.ErrUnavailable
	}
	event.SubjectID, event.Kind, event.CreatedAt = parsedSubject, creditledger.EventKind(kind), event.CreatedAt.UTC()
	if !creditledger.ValidEvent(event) {
		return creditledger.Event{}, nil, creditledger.ErrUnavailable
	}
	return event, append([]byte(nil), requestDigest...), nil
}

func scanCreditEvent(row rowScanner) (creditledger.Event, error) {
	var (
		event     creditledger.Event
		subjectID string
		kind      string
	)
	if err := row.Scan(
		&event.ID, &subjectID, &kind, &event.AmountMicroUSD, &event.ExternalReference,
		&event.BalanceAfterMicroUSD, &event.CreatedAt,
	); err != nil {
		if isUniqueViolation(err) {
			return creditledger.Event{}, creditledger.ErrConflict
		}
		return creditledger.Event{}, creditledger.ErrUnavailable
	}
	parsedSubject, err := identity.ParseSubjectID(subjectID)
	if err != nil {
		return creditledger.Event{}, creditledger.ErrUnavailable
	}
	event.SubjectID, event.Kind, event.CreatedAt = parsedSubject, creditledger.EventKind(kind), event.CreatedAt.UTC()
	if !creditledger.ValidEvent(event) {
		return creditledger.Event{}, creditledger.ErrUnavailable
	}
	return event, nil
}

func scanCreditBalance(row rowScanner) (int64, error) {
	var raw string
	if err := row.Scan(&raw); err != nil {
		return 0, creditledger.ErrUnavailable
	}
	balance, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || balance < 0 {
		return 0, creditledger.ErrUnavailable
	}
	return balance, nil
}

func calculateNextCreditBalance(balance int64, kind creditledger.EventKind, amount int64) (int64, error) {
	switch kind {
	case creditledger.EventGrant:
		if amount > math.MaxInt64-balance {
			return 0, creditledger.ErrBalanceLimit
		}
		return balance + amount, nil
	case creditledger.EventDebit:
		if amount > balance {
			return 0, creditledger.ErrInsufficientCredit
		}
		return balance - amount, nil
	default:
		return 0, creditledger.ErrInvalidInput
	}
}

func creditEventMatchesRequest(event creditledger.Event, request creditledger.EventRequest) bool {
	return event.SubjectID == request.SubjectID && event.Kind == request.Kind && event.AmountMicroUSD == request.AmountMicroUSD &&
		event.ExternalReference == request.ExternalReference
}

package persistence

import (
	"bytes"
	"context"
	"database/sql"
	"errors"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/creditledger"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/creditreservation"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

const creditReservationColumns = `reservation_id, subject_id, amount_micro_usd, reserve_reference,
state, terminal_reference, captured_amount_micro_usd, captured_credit_event_id, created_at, updated_at`

const findCreditReservationForUpdateSQL = `
SELECT ` + creditReservationColumns + `, reserve_idempotency_digest, reserve_request_digest,
       terminal_idempotency_digest, terminal_request_digest
FROM independent_candidate_identity.credit_reservations
WHERE subject_id = $1 AND reservation_id = $2
FOR UPDATE`

const findCreditReservationByReserveIdempotencySQL = `
SELECT ` + creditReservationColumns + `, reserve_idempotency_digest, reserve_request_digest,
       terminal_idempotency_digest, terminal_request_digest
FROM independent_candidate_identity.credit_reservations
WHERE subject_id = $1 AND reserve_idempotency_digest = $2`

const activeCreditReservationsSQL = `
SELECT COALESCE(SUM(amount_micro_usd::numeric), 0)::text
FROM independent_candidate_identity.credit_reservations
WHERE subject_id = $1 AND state = 'reserved'`

const insertCreditReservationSQL = `
INSERT INTO independent_candidate_identity.credit_reservations
    (reservation_id, subject_id, amount_micro_usd, reserve_reference, reserve_idempotency_digest, reserve_request_digest)
VALUES ($1, $2, $3, $4, $5, $6)
RETURNING ` + creditReservationColumns

const updateCreditReservationTerminalSQL = `
UPDATE independent_candidate_identity.credit_reservations
SET state = $3, terminal_reference = $4, terminal_idempotency_digest = $5,
    terminal_request_digest = $6, captured_amount_micro_usd = $7,
    captured_credit_event_id = $8, updated_at = CURRENT_TIMESTAMP
WHERE subject_id = $1 AND reservation_id = $2 AND state = 'reserved'
RETURNING ` + creditReservationColumns

type PostgresCreditReservationRepository struct{ db *sql.DB }

var _ creditreservation.Repository = (*PostgresCreditReservationRepository)(nil)

func NewPostgresCreditReservationRepository(db *sql.DB) (*PostgresCreditReservationRepository, error) {
	if db == nil {
		return nil, creditreservation.ErrInvalidConfiguration
	}
	return &PostgresCreditReservationRepository{db: db}, nil
}

func (repository *PostgresCreditReservationRepository) Reserve(ctx context.Context, request creditreservation.ReserveRequest) (creditreservation.Reservation, error) {
	if repository == nil || repository.db == nil || ctx == nil || ctx.Err() != nil || !creditreservation.ValidateReserveRequest(request) {
		return creditreservation.Reservation{}, creditreservation.ErrInvalidInput
	}
	tx, err := repository.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return creditreservation.Reservation{}, creditreservation.ErrUnavailable
	}
	defer func() { _ = tx.Rollback() }()
	if err := lockActiveCreditSubject(ctx, tx, request.SubjectID); err != nil {
		return creditreservation.Reservation{}, err
	}
	existing, stored, err := scanStoredCreditReservation(tx.QueryRowContext(ctx, findCreditReservationByReserveIdempotencySQL, request.SubjectID, request.IdempotencyDigest[:]))
	if err == nil {
		if !reserveMatches(existing, stored, request) {
			return creditreservation.Reservation{}, creditreservation.ErrConflict
		}
		if err := tx.Commit(); err != nil {
			return creditreservation.Reservation{}, creditreservation.ErrUnavailable
		}
		return existing, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return creditreservation.Reservation{}, creditreservation.ErrUnavailable
	}
	available, err := availableCredit(ctx, tx, request.SubjectID)
	if err != nil {
		return creditreservation.Reservation{}, err
	}
	if request.AmountMicroUSD > available {
		return creditreservation.Reservation{}, creditreservation.ErrInsufficientCredit
	}
	result, err := scanCreditReservation(tx.QueryRowContext(ctx, insertCreditReservationSQL, request.ReservationID, request.SubjectID, request.AmountMicroUSD, request.ExternalReference, request.IdempotencyDigest[:], request.RequestFingerprint[:]))
	if isUniqueViolation(err) || errors.Is(err, creditreservation.ErrConflict) {
		return creditreservation.Reservation{}, creditreservation.ErrConflict
	}
	if err != nil {
		return creditreservation.Reservation{}, creditreservation.ErrUnavailable
	}
	if !reservationMatchesReserve(result, request) {
		return creditreservation.Reservation{}, creditreservation.ErrUnavailable
	}
	if err := tx.Commit(); err != nil {
		return creditreservation.Reservation{}, creditreservation.ErrUnavailable
	}
	return result, nil
}

func (repository *PostgresCreditReservationRepository) Capture(ctx context.Context, request creditreservation.TerminalRequest) (creditreservation.Reservation, error) {
	if request.Operation != creditreservation.OperationCapture {
		return creditreservation.Reservation{}, creditreservation.ErrInvalidInput
	}
	return repository.terminal(ctx, request)
}

func (repository *PostgresCreditReservationRepository) Release(ctx context.Context, request creditreservation.TerminalRequest) (creditreservation.Reservation, error) {
	if request.Operation != creditreservation.OperationRelease {
		return creditreservation.Reservation{}, creditreservation.ErrInvalidInput
	}
	return repository.terminal(ctx, request)
}

func (repository *PostgresCreditReservationRepository) terminal(ctx context.Context, request creditreservation.TerminalRequest) (creditreservation.Reservation, error) {
	if repository == nil || repository.db == nil || ctx == nil || ctx.Err() != nil || !creditreservation.ValidateTerminalRequest(request) {
		return creditreservation.Reservation{}, creditreservation.ErrInvalidInput
	}
	tx, err := repository.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return creditreservation.Reservation{}, creditreservation.ErrUnavailable
	}
	defer func() { _ = tx.Rollback() }()
	if err := lockActiveCreditSubject(ctx, tx, request.SubjectID); err != nil {
		return creditreservation.Reservation{}, err
	}
	existing, stored, err := scanStoredCreditReservation(tx.QueryRowContext(ctx, findCreditReservationForUpdateSQL, request.SubjectID, request.ReservationID))
	if errors.Is(err, sql.ErrNoRows) {
		return creditreservation.Reservation{}, creditreservation.ErrNotFound
	}
	if err != nil {
		return creditreservation.Reservation{}, creditreservation.ErrUnavailable
	}
	expectedState := creditreservation.StateCaptured
	if request.Operation == creditreservation.OperationRelease {
		expectedState = creditreservation.StateReleased
	}
	if existing.State != creditreservation.StateReserved {
		if existing.State != expectedState {
			return creditreservation.Reservation{}, creditreservation.ErrInvalidTransition
		}
		if !terminalMatches(existing, stored, request) {
			return creditreservation.Reservation{}, creditreservation.ErrConflict
		}
		if err := tx.Commit(); err != nil {
			return creditreservation.Reservation{}, creditreservation.ErrUnavailable
		}
		return existing, nil
	}
	if request.Operation == creditreservation.OperationCapture && request.ActualAmountMicroUSD > existing.AmountMicroUSD {
		return creditreservation.Reservation{}, creditreservation.ErrInvalidInput
	}
	var captureEventID any
	var capturedAmount any
	if request.Operation == creditreservation.OperationCapture {
		balance, err := scanCreditBalance(tx.QueryRowContext(ctx, creditBalanceSQL, request.SubjectID))
		if err != nil {
			return creditreservation.Reservation{}, creditreservation.ErrUnavailable
		}
		if request.ActualAmountMicroUSD > balance {
			return creditreservation.Reservation{}, creditreservation.ErrInsufficientCredit
		}
		event, err := scanCreditEvent(tx.QueryRowContext(ctx, insertCreditEventSQL, request.SubjectID, string(creditledger.EventDebit), request.ActualAmountMicroUSD, request.ExternalReference, request.IdempotencyDigest[:], request.RequestFingerprint[:]))
		if isUniqueViolation(err) || errors.Is(err, creditledger.ErrConflict) {
			return creditreservation.Reservation{}, creditreservation.ErrConflict
		}
		if err != nil {
			return creditreservation.Reservation{}, creditreservation.ErrUnavailable
		}
		captureEventID = event.ID
		capturedAmount = request.ActualAmountMicroUSD
	}
	result, err := scanCreditReservation(tx.QueryRowContext(ctx, updateCreditReservationTerminalSQL, request.SubjectID, request.ReservationID, string(expectedState), request.ExternalReference, request.IdempotencyDigest[:], request.RequestFingerprint[:], capturedAmount, captureEventID))
	if isUniqueViolation(err) || errors.Is(err, creditreservation.ErrConflict) {
		return creditreservation.Reservation{}, creditreservation.ErrConflict
	}
	if err != nil {
		return creditreservation.Reservation{}, creditreservation.ErrUnavailable
	}
	if result.State != expectedState || result.TerminalReference != request.ExternalReference {
		return creditreservation.Reservation{}, creditreservation.ErrUnavailable
	}
	if err := tx.Commit(); err != nil {
		return creditreservation.Reservation{}, creditreservation.ErrUnavailable
	}
	return result, nil
}

func (repository *PostgresCreditReservationRepository) Get(ctx context.Context, subjectID identity.SubjectID, reservationID string) (creditreservation.Reservation, error) {
	if repository == nil || repository.db == nil || ctx == nil || ctx.Err() != nil {
		return creditreservation.Reservation{}, creditreservation.ErrInvalidInput
	}
	parsed, err := identity.ParseSubjectID(string(subjectID))
	if err != nil || parsed != subjectID || reservationID == "" {
		return creditreservation.Reservation{}, creditreservation.ErrInvalidInput
	}
	result, err := scanCreditReservation(repository.db.QueryRowContext(ctx, `SELECT `+creditReservationColumns+` FROM independent_candidate_identity.credit_reservations WHERE subject_id = $1 AND reservation_id = $2`, subjectID, reservationID))
	if errors.Is(err, sql.ErrNoRows) {
		return creditreservation.Reservation{}, creditreservation.ErrNotFound
	}
	return result, err
}

func (repository *PostgresCreditReservationRepository) Available(ctx context.Context, subjectID identity.SubjectID) (int64, error) {
	if repository == nil || repository.db == nil || ctx == nil || ctx.Err() != nil {
		return 0, creditreservation.ErrInvalidInput
	}
	parsed, err := identity.ParseSubjectID(string(subjectID))
	if err != nil || parsed != subjectID {
		return 0, creditreservation.ErrInvalidInput
	}
	tx, err := repository.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return 0, creditreservation.ErrUnavailable
	}
	defer func() { _ = tx.Rollback() }()
	var exists int
	if err := tx.QueryRowContext(ctx, `SELECT 1 FROM independent_candidate_identity.subjects WHERE id = $1`, subjectID).Scan(&exists); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return 0, creditreservation.ErrSubjectUnavailable
		}
		return 0, creditreservation.ErrUnavailable
	}
	available, err := availableCredit(ctx, tx, subjectID)
	if err != nil {
		return 0, err
	}
	if err := tx.Commit(); err != nil {
		return 0, creditreservation.ErrUnavailable
	}
	return available, nil
}

type creditReservationStoreFields struct{ reserveID, reserveRequest, terminalID, terminalRequest []byte }

func scanStoredCreditReservation(row rowScanner) (creditreservation.Reservation, creditReservationStoreFields, error) {
	var result creditreservation.Reservation
	var subject, state string
	var terminal sql.NullString
	var capturedAmount, capture sql.NullInt64
	var stored creditReservationStoreFields
	if err := row.Scan(&result.ReservationID, &subject, &result.AmountMicroUSD, &result.ReserveReference, &state, &terminal, &capturedAmount, &capture, &result.CreatedAt, &result.UpdatedAt, &stored.reserveID, &stored.reserveRequest, &stored.terminalID, &stored.terminalRequest); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return result, stored, sql.ErrNoRows
		}
		return result, stored, creditreservation.ErrUnavailable
	}
	if err := hydrateCreditReservation(&result, subject, state, terminal, capturedAmount, capture); err != nil {
		return creditreservation.Reservation{}, stored, err
	}
	return result, stored, nil
}

func scanCreditReservation(row rowScanner) (creditreservation.Reservation, error) {
	var result creditreservation.Reservation
	var subject, state string
	var terminal sql.NullString
	var capturedAmount, capture sql.NullInt64
	if err := row.Scan(&result.ReservationID, &subject, &result.AmountMicroUSD, &result.ReserveReference, &state, &terminal, &capturedAmount, &capture, &result.CreatedAt, &result.UpdatedAt); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return result, sql.ErrNoRows
		}
		if isUniqueViolation(err) {
			return result, creditreservation.ErrConflict
		}
		return result, creditreservation.ErrUnavailable
	}
	if err := hydrateCreditReservation(&result, subject, state, terminal, capturedAmount, capture); err != nil {
		return creditreservation.Reservation{}, err
	}
	return result, nil
}

func hydrateCreditReservation(result *creditreservation.Reservation, subject, state string, terminal sql.NullString, capturedAmount, capture sql.NullInt64) error {
	parsed, err := identity.ParseSubjectID(subject)
	if err != nil {
		return creditreservation.ErrUnavailable
	}
	result.SubjectID, result.State, result.CreatedAt, result.UpdatedAt = parsed, creditreservation.State(state), result.CreatedAt.UTC(), result.UpdatedAt.UTC()
	if terminal.Valid {
		result.TerminalReference = terminal.String
	}
	if capturedAmount.Valid {
		result.CapturedAmountMicroUSD = capturedAmount.Int64
	}
	if capture.Valid {
		result.CapturedCreditEventID = capture.Int64
	}
	if !creditreservation.ValidReservation(*result) {
		return creditreservation.ErrUnavailable
	}
	return nil
}

func lockActiveCreditSubject(ctx context.Context, tx *sql.Tx, subjectID identity.SubjectID) error {
	var status string
	if err := tx.QueryRowContext(ctx, lockCreditSubjectSQL, subjectID).Scan(&status); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return creditreservation.ErrSubjectUnavailable
		}
		return creditreservation.ErrUnavailable
	}
	if status != string(identity.SubjectActive) {
		return creditreservation.ErrSubjectUnavailable
	}
	return nil
}

func availableCredit(ctx context.Context, tx *sql.Tx, subjectID identity.SubjectID) (int64, error) {
	balance, err := scanCreditBalance(tx.QueryRowContext(ctx, creditBalanceSQL, subjectID))
	if err != nil {
		return 0, creditreservation.ErrUnavailable
	}
	reserved, err := scanCreditBalance(tx.QueryRowContext(ctx, activeCreditReservationsSQL, subjectID))
	if err != nil {
		return 0, creditreservation.ErrUnavailable
	}
	if reserved > balance {
		return 0, creditreservation.ErrUnavailable
	}
	return balance - reserved, nil
}

func reserveMatches(existing creditreservation.Reservation, stored creditReservationStoreFields, request creditreservation.ReserveRequest) bool {
	return reservationMatchesReserve(existing, request) && bytes.Equal(stored.reserveID, request.IdempotencyDigest[:]) && bytes.Equal(stored.reserveRequest, request.RequestFingerprint[:])
}
func reservationMatchesReserve(existing creditreservation.Reservation, request creditreservation.ReserveRequest) bool {
	return existing.ReservationID == request.ReservationID && existing.SubjectID == request.SubjectID && existing.AmountMicroUSD == request.AmountMicroUSD && existing.ReserveReference == request.ExternalReference
}
func terminalMatches(existing creditreservation.Reservation, stored creditReservationStoreFields, request creditreservation.TerminalRequest) bool {
	return existing.ReservationID == request.ReservationID && existing.SubjectID == request.SubjectID && existing.TerminalReference == request.ExternalReference && bytes.Equal(stored.terminalID, request.IdempotencyDigest[:]) && bytes.Equal(stored.terminalRequest, request.RequestFingerprint[:])
}

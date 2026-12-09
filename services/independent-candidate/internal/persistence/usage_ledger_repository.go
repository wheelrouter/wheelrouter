package persistence

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"unicode/utf8"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageledger"
)

const usageLedgerColumns = `request_id, subject_id, key_id, model, reserved_micro_usd, state,
attempt_id, provider, receipt_id, provider_request_id, input_tokens, output_tokens,
settled_micro_usd, created_at, updated_at`

const insertUsageReservationSQL = `
INSERT INTO independent_candidate_identity.usage_ledger_records
    (request_id, subject_id, key_id, model, reserved_micro_usd)
SELECT $1, subject.id, api_key.id, $4, $5
FROM independent_candidate_identity.subjects AS subject
JOIN independent_candidate_identity.api_keys AS api_key
  ON api_key.subject_id = subject.id AND api_key.id = $3
WHERE subject.id = $2
  AND subject.status = 'active' AND subject.disabled_at IS NULL
  AND api_key.status = 'active' AND api_key.revoked_at IS NULL
ON CONFLICT (request_id) DO NOTHING`

const lockUsageRecordSQL = `
SELECT ` + usageLedgerColumns + `
FROM independent_candidate_identity.usage_ledger_records
WHERE request_id = $1
FOR UPDATE`

const findUsageRecordSQL = `
SELECT ` + usageLedgerColumns + `
FROM independent_candidate_identity.usage_ledger_records
WHERE request_id = $1`

const dispatchUsageRecordSQL = `
UPDATE independent_candidate_identity.usage_ledger_records
SET state = 'dispatched', attempt_id = $2, provider = $3,
    updated_at = CURRENT_TIMESTAMP, version = version + 1
WHERE request_id = $1 AND state = 'reserved'
RETURNING ` + usageLedgerColumns

const releaseUsageRecordSQL = `
UPDATE independent_candidate_identity.usage_ledger_records
SET state = 'released', updated_at = CURRENT_TIMESTAMP, version = version + 1
WHERE request_id = $1 AND state = 'reserved'
RETURNING ` + usageLedgerColumns

const pendingUsageRecordSQL = `
UPDATE independent_candidate_identity.usage_ledger_records
SET state = 'pending', updated_at = CURRENT_TIMESTAMP, version = version + 1
WHERE request_id = $1 AND state = 'dispatched' AND attempt_id = $2
RETURNING ` + usageLedgerColumns

const settleUsageRecordSQL = `
UPDATE independent_candidate_identity.usage_ledger_records
SET state = 'settled', receipt_id = $3, provider_request_id = NULLIF($4, ''),
    input_tokens = $5, output_tokens = $6, settled_micro_usd = $7,
    updated_at = CURRENT_TIMESTAMP, version = version + 1
WHERE request_id = $1 AND attempt_id = $2 AND state IN ('dispatched', 'pending')
  AND $7 >= 0 AND $7 <= reserved_micro_usd
RETURNING ` + usageLedgerColumns

type PostgresUsageLedgerRepository struct{ db *sql.DB }

var _ usageledger.Repository = (*PostgresUsageLedgerRepository)(nil)

func NewPostgresUsageLedgerRepository(db *sql.DB) (*PostgresUsageLedgerRepository, error) {
	if db == nil {
		return nil, usageledger.ErrInvalidConfiguration
	}
	return &PostgresUsageLedgerRepository{db: db}, nil
}

func (repository *PostgresUsageLedgerRepository) Reserve(ctx context.Context, reservation usageledger.Reservation) (usageledger.Record, error) {
	if ctx == nil || !validUsageReservation(reservation) {
		return usageledger.Record{}, usageledger.ErrInvalidInput
	}
	transaction, err := repository.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return usageledger.Record{}, ErrRepositoryUnavailable
	}
	defer func() { _ = transaction.Rollback() }()
	if _, err := transaction.ExecContext(ctx, insertUsageReservationSQL,
		reservation.RequestID, string(reservation.SubjectID), string(reservation.KeyID), reservation.Model, reservation.ReservedMicroUSD,
	); err != nil {
		return usageledger.Record{}, ErrRepositoryUnavailable
	}
	record, err := scanUsageRecord(transaction.QueryRowContext(ctx, lockUsageRecordSQL, reservation.RequestID))
	if err != nil {
		return usageledger.Record{}, err
	}
	if record.Reservation != reservation {
		return usageledger.Record{}, usageledger.ErrConflict
	}
	if err := transaction.Commit(); err != nil {
		return usageledger.Record{}, ErrRepositoryUnavailable
	}
	return record, nil
}

func (repository *PostgresUsageLedgerRepository) Dispatch(ctx context.Context, requestID string, dispatch usageledger.Dispatch) (usageledger.Record, error) {
	if ctx == nil || !validUsageName(requestID) || !validUsageName(dispatch.AttemptID) || !validUsageName(dispatch.Provider) {
		return usageledger.Record{}, usageledger.ErrInvalidInput
	}
	return repository.transition(ctx, requestID, func(ctx context.Context, transaction *sql.Tx, current usageledger.Record) (usageledger.Record, error) {
		switch current.State {
		case usageledger.StateReserved:
			return scanUsageRecord(transaction.QueryRowContext(ctx, dispatchUsageRecordSQL, requestID, dispatch.AttemptID, dispatch.Provider))
		case usageledger.StateDispatched:
			if current.AttemptID == dispatch.AttemptID && current.Provider == dispatch.Provider {
				return current, nil
			}
			return usageledger.Record{}, usageledger.ErrConflict
		default:
			return usageledger.Record{}, usageledger.ErrInvalidTransition
		}
	})
}

func (repository *PostgresUsageLedgerRepository) Release(ctx context.Context, requestID string) (usageledger.Record, error) {
	if ctx == nil || !validUsageName(requestID) {
		return usageledger.Record{}, usageledger.ErrInvalidInput
	}
	return repository.transition(ctx, requestID, func(ctx context.Context, transaction *sql.Tx, current usageledger.Record) (usageledger.Record, error) {
		switch current.State {
		case usageledger.StateReserved:
			return scanUsageRecord(transaction.QueryRowContext(ctx, releaseUsageRecordSQL, requestID))
		case usageledger.StateReleased:
			return current, nil
		default:
			return usageledger.Record{}, usageledger.ErrInvalidTransition
		}
	})
}

func (repository *PostgresUsageLedgerRepository) MarkAmbiguous(ctx context.Context, requestID, attemptID string) (usageledger.Record, error) {
	if ctx == nil || !validUsageName(requestID) || !validUsageName(attemptID) {
		return usageledger.Record{}, usageledger.ErrInvalidInput
	}
	return repository.transition(ctx, requestID, func(ctx context.Context, transaction *sql.Tx, current usageledger.Record) (usageledger.Record, error) {
		if current.AttemptID != attemptID {
			return usageledger.Record{}, usageledger.ErrConflict
		}
		switch current.State {
		case usageledger.StateDispatched:
			return scanUsageRecord(transaction.QueryRowContext(ctx, pendingUsageRecordSQL, requestID, attemptID))
		case usageledger.StatePending:
			return current, nil
		default:
			return usageledger.Record{}, usageledger.ErrInvalidTransition
		}
	})
}

func (repository *PostgresUsageLedgerRepository) Settle(ctx context.Context, requestID string, receipt usageledger.SettlementReceipt) (usageledger.Record, error) {
	if ctx == nil || !validUsageName(requestID) || !validUsageReceipt(receipt) {
		return usageledger.Record{}, usageledger.ErrInvalidInput
	}
	return repository.transition(ctx, requestID, func(ctx context.Context, transaction *sql.Tx, current usageledger.Record) (usageledger.Record, error) {
		switch current.State {
		case usageledger.StateDispatched, usageledger.StatePending:
			if current.AttemptID != receipt.AttemptID || receipt.AmountMicroUSD > current.ReservedMicroUSD {
				return usageledger.Record{}, usageledger.ErrConflict
			}
			settled, err := scanUsageRecord(transaction.QueryRowContext(ctx, settleUsageRecordSQL,
				requestID, receipt.AttemptID, receipt.ReceiptID, receipt.ProviderRequestID,
				receipt.InputTokens, receipt.OutputTokens, receipt.AmountMicroUSD,
			))
			if isUniqueViolation(err) {
				return usageledger.Record{}, usageledger.ErrConflict
			}
			return settled, err
		case usageledger.StateSettled:
			if current.Settlement != nil && *current.Settlement == receipt {
				return current, nil
			}
			return usageledger.Record{}, usageledger.ErrConflict
		default:
			return usageledger.Record{}, usageledger.ErrInvalidTransition
		}
	})
}

func (repository *PostgresUsageLedgerRepository) Get(ctx context.Context, requestID string) (usageledger.Record, error) {
	if ctx == nil || !validUsageName(requestID) {
		return usageledger.Record{}, usageledger.ErrInvalidInput
	}
	return scanUsageRecord(repository.db.QueryRowContext(ctx, findUsageRecordSQL, requestID))
}

func (repository *PostgresUsageLedgerRepository) transition(ctx context.Context, requestID string, apply func(context.Context, *sql.Tx, usageledger.Record) (usageledger.Record, error)) (usageledger.Record, error) {
	transaction, err := repository.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return usageledger.Record{}, ErrRepositoryUnavailable
	}
	defer func() { _ = transaction.Rollback() }()
	current, err := scanUsageRecord(transaction.QueryRowContext(ctx, lockUsageRecordSQL, requestID))
	if err != nil {
		return usageledger.Record{}, err
	}
	updated, err := apply(ctx, transaction, current)
	if err != nil {
		return usageledger.Record{}, err
	}
	if err := transaction.Commit(); err != nil {
		return usageledger.Record{}, ErrRepositoryUnavailable
	}
	return updated, nil
}

func scanUsageRecord(row rowScanner) (usageledger.Record, error) {
	var (
		record                                            usageledger.Record
		subjectID, keyID, state                           string
		attemptID, provider, receiptID, providerRequestID sql.NullString
		inputTokens, outputTokens, settledMicroUSD        sql.NullInt64
	)
	if err := row.Scan(
		&record.RequestID, &subjectID, &keyID, &record.Model, &record.ReservedMicroUSD, &state,
		&attemptID, &provider, &receiptID, &providerRequestID, &inputTokens, &outputTokens,
		&settledMicroUSD, &record.CreatedAt, &record.UpdatedAt,
	); err != nil {
		if isUniqueViolation(err) {
			return usageledger.Record{}, usageledger.ErrConflict
		}
		if errors.Is(err, sql.ErrNoRows) {
			return usageledger.Record{}, usageledger.ErrNotFound
		}
		return usageledger.Record{}, ErrRepositoryUnavailable
	}
	parsedSubjectID, err := identity.ParseSubjectID(subjectID)
	if err != nil {
		return usageledger.Record{}, ErrRepositoryUnavailable
	}
	parsedKeyID, err := identity.ParseKeyID(keyID)
	if err != nil {
		return usageledger.Record{}, ErrRepositoryUnavailable
	}
	record.SubjectID, record.KeyID = parsedSubjectID, parsedKeyID
	record.State = usageledger.State(state)
	record.AttemptID, record.Provider = attemptID.String, provider.String
	record.CreatedAt, record.UpdatedAt = record.CreatedAt.UTC(), record.UpdatedAt.UTC()
	if receiptID.Valid && inputTokens.Valid && outputTokens.Valid && settledMicroUSD.Valid {
		record.Settlement = &usageledger.SettlementReceipt{
			ReceiptID: receiptID.String, AttemptID: attemptID.String, ProviderRequestID: providerRequestID.String,
			InputTokens: inputTokens.Int64, OutputTokens: outputTokens.Int64, AmountMicroUSD: settledMicroUSD.Int64,
		}
	}
	if !validPersistedUsageRecord(record) {
		return usageledger.Record{}, ErrRepositoryUnavailable
	}
	return record, nil
}

func validPersistedUsageRecord(record usageledger.Record) bool {
	if !validUsageReservation(record.Reservation) || record.CreatedAt.IsZero() || record.UpdatedAt.Before(record.CreatedAt) {
		return false
	}
	switch record.State {
	case usageledger.StateReserved:
		return record.AttemptID == "" && record.Provider == "" && record.Settlement == nil
	case usageledger.StateReleased:
		return ((record.AttemptID == "" && record.Provider == "") ||
			(validUsageName(record.AttemptID) && validUsageName(record.Provider))) && record.Settlement == nil
	case usageledger.StateDispatched, usageledger.StatePending:
		return validUsageName(record.AttemptID) && validUsageName(record.Provider) && record.Settlement == nil
	case usageledger.StateSettled:
		return validUsageName(record.AttemptID) && validUsageName(record.Provider) && record.Settlement != nil &&
			validUsageReceipt(*record.Settlement) && record.Settlement.AttemptID == record.AttemptID && record.Settlement.AmountMicroUSD <= record.ReservedMicroUSD
	default:
		return false
	}
}

func validUsageReservation(value usageledger.Reservation) bool {
	_, subjectErr := identity.ParseSubjectID(string(value.SubjectID))
	_, keyErr := identity.ParseKeyID(string(value.KeyID))
	return validUsageName(value.RequestID) && subjectErr == nil && keyErr == nil && validUsageName(value.Model) && value.ReservedMicroUSD >= 0
}

func validUsageReceipt(value usageledger.SettlementReceipt) bool {
	return validUsageName(value.ReceiptID) && validUsageName(value.AttemptID) &&
		(value.ProviderRequestID == "" || validUsageName(value.ProviderRequestID)) &&
		value.InputTokens >= 0 && value.OutputTokens >= 0 && value.AmountMicroUSD >= 0
}

func validUsageName(value string) bool {
	if value == "" || len(value) > 256 || !utf8.ValidString(value) || strings.TrimSpace(value) != value {
		return false
	}
	for _, char := range value {
		if char < 0x21 || char == 0x7f {
			return false
		}
	}
	return true
}

func isUniqueViolation(err error) bool {
	var postgresError interface{ SQLState() string }
	return errors.As(err, &postgresError) && postgresError.SQLState() == "23505"
}

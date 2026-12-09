package persistence

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageledger"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usagerecovery"
)

const findUsageOperatorDecisionSQL = `
SELECT decision_id, request_id, attempt_id, operator_id, reason_code, decision,
       receipt_id, provider_request_id, input_tokens, output_tokens, actual_micro_usd, decided_at
FROM independent_candidate_identity.usage_operator_decisions
WHERE request_id = $1`

const settlePendingUsageByOperatorSQL = `
UPDATE independent_candidate_identity.usage_ledger_records
SET state = 'settled', receipt_id = $3, provider_request_id = NULLIF($4, ''),
    input_tokens = $5, output_tokens = $6, settled_micro_usd = $7,
    updated_at = $8, version = version + 1
WHERE request_id = $1 AND state = 'pending' AND attempt_id = $2
  AND $7 >= 0 AND $7 <= reserved_micro_usd
RETURNING ` + usageLedgerColumns

const releasePendingUsageByOperatorSQL = `
UPDATE independent_candidate_identity.usage_ledger_records
SET state = 'released', updated_at = $3, version = version + 1
WHERE request_id = $1 AND state = 'pending' AND attempt_id = $2
RETURNING ` + usageLedgerColumns

const insertUsageOperatorDecisionSQL = `
INSERT INTO independent_candidate_identity.usage_operator_decisions
    (decision_id, request_id, attempt_id, operator_id, reason_code, decision,
     receipt_id, provider_request_id, input_tokens, output_tokens, actual_micro_usd, decided_at)
VALUES ($1, $2, $3, $4, $5, $6, NULLIF($7, ''), NULLIF($8, ''), $9, $10, $11, $12)`

type PostgresUsageRecoveryRepository struct{ db *sql.DB }

var _ usagerecovery.Repository = (*PostgresUsageRecoveryRepository)(nil)

func NewPostgresUsageRecoveryRepository(database *sql.DB) (*PostgresUsageRecoveryRepository, error) {
	if database == nil {
		return nil, usagerecovery.ErrInvalidConfiguration
	}
	return &PostgresUsageRecoveryRepository{db: database}, nil
}

func (repository *PostgresUsageRecoveryRepository) Resolve(ctx context.Context, command usagerecovery.Command, decidedAt time.Time) (usagerecovery.Decision, error) {
	if repository == nil || repository.db == nil || ctx == nil || ctx.Err() != nil || usagerecovery.ValidateCommand(command) != nil || decidedAt.IsZero() {
		return usagerecovery.Decision{}, usagerecovery.ErrInvalidInput
	}
	decidedAt = decidedAt.UTC()
	transaction, err := repository.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return usagerecovery.Decision{}, usagerecovery.ErrUnavailable
	}
	defer func() { _ = transaction.Rollback() }()

	current, err := scanUsageRecord(transaction.QueryRowContext(ctx, lockUsageRecordSQL, command.RequestID))
	if errors.Is(err, usageledger.ErrNotFound) {
		return usagerecovery.Decision{}, usagerecovery.ErrNotFound
	}
	if err != nil {
		return usagerecovery.Decision{}, usagerecovery.ErrUnavailable
	}
	existing, err := scanUsageOperatorDecision(transaction.QueryRowContext(ctx, findUsageOperatorDecisionSQL, command.RequestID))
	if err == nil {
		if !sameUsageRecoveryCommand(existing.Command, command) {
			return usagerecovery.Decision{}, usagerecovery.ErrConflict
		}
		if !usageRecoveryDecisionMatchesRecord(existing, current) {
			return usagerecovery.Decision{}, usagerecovery.ErrUnavailable
		}
		if err := transaction.Commit(); err != nil {
			return usagerecovery.Decision{}, usagerecovery.ErrUnavailable
		}
		return existing, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return usagerecovery.Decision{}, usagerecovery.ErrUnavailable
	}
	if current.State != usageledger.StatePending {
		return usagerecovery.Decision{}, usagerecovery.ErrInvalidTransition
	}
	if current.AttemptID != command.AttemptID {
		return usagerecovery.Decision{}, usagerecovery.ErrConflict
	}
	// Database and process clocks can differ slightly. Never move durable
	// ledger time backwards when recording the trusted operator decision.
	if current.UpdatedAt.After(decidedAt) {
		decidedAt = current.UpdatedAt
	}

	switch command.Kind {
	case usagerecovery.DecisionSettle:
		if command.Settlement.ActualMicroUSD > current.ReservedMicroUSD {
			return usagerecovery.Decision{}, usagerecovery.ErrConflict
		}
		_, err = scanUsageRecord(transaction.QueryRowContext(ctx, settlePendingUsageByOperatorSQL,
			command.RequestID, command.AttemptID, command.Settlement.ReceiptID, command.Settlement.ProviderRequestID,
			command.Settlement.InputTokens, command.Settlement.OutputTokens, command.Settlement.ActualMicroUSD, decidedAt,
		))
	case usagerecovery.DecisionRelease:
		_, err = scanUsageRecord(transaction.QueryRowContext(ctx, releasePendingUsageByOperatorSQL,
			command.RequestID, command.AttemptID, decidedAt,
		))
	default:
		return usagerecovery.Decision{}, usagerecovery.ErrInvalidInput
	}
	if isUniqueViolation(err) || errors.Is(err, usageledger.ErrConflict) {
		return usagerecovery.Decision{}, usagerecovery.ErrConflict
	}
	if err != nil {
		return usagerecovery.Decision{}, usagerecovery.ErrUnavailable
	}

	var receiptID, providerRequestID string
	var inputTokens, outputTokens, actualMicroUSD any
	if command.Settlement != nil {
		receiptID, providerRequestID = command.Settlement.ReceiptID, command.Settlement.ProviderRequestID
		inputTokens, outputTokens, actualMicroUSD = command.Settlement.InputTokens, command.Settlement.OutputTokens, command.Settlement.ActualMicroUSD
	}
	if _, err := transaction.ExecContext(ctx, insertUsageOperatorDecisionSQL,
		command.DecisionID, command.RequestID, command.AttemptID, command.OperatorID, command.ReasonCode, string(command.Kind),
		receiptID, providerRequestID, inputTokens, outputTokens, actualMicroUSD, decidedAt,
	); err != nil {
		if isUniqueViolation(err) {
			return usagerecovery.Decision{}, usagerecovery.ErrConflict
		}
		return usagerecovery.Decision{}, usagerecovery.ErrUnavailable
	}
	if err := transaction.Commit(); err != nil {
		return usagerecovery.Decision{}, usagerecovery.ErrUnavailable
	}
	return usagerecovery.Decision{Command: cloneUsageRecoveryCommand(command), DecidedAt: decidedAt}, nil
}

func scanUsageOperatorDecision(row *sql.Row) (usagerecovery.Decision, error) {
	var (
		decision                                  usagerecovery.Decision
		kind                                      string
		receiptID, providerRequestID              sql.NullString
		inputTokens, outputTokens, actualMicroUSD sql.NullInt64
	)
	if err := row.Scan(
		&decision.DecisionID, &decision.RequestID, &decision.AttemptID, &decision.OperatorID, &decision.ReasonCode, &kind,
		&receiptID, &providerRequestID, &inputTokens, &outputTokens, &actualMicroUSD, &decision.DecidedAt,
	); err != nil {
		return usagerecovery.Decision{}, err
	}
	decision.Kind = usagerecovery.DecisionKind(kind)
	decision.DecidedAt = decision.DecidedAt.UTC()
	if receiptID.Valid && inputTokens.Valid && outputTokens.Valid && actualMicroUSD.Valid {
		decision.Settlement = &usagerecovery.Settlement{
			ReceiptID: receiptID.String, ProviderRequestID: providerRequestID.String,
			InputTokens: inputTokens.Int64, OutputTokens: outputTokens.Int64, ActualMicroUSD: actualMicroUSD.Int64,
		}
	}
	if usagerecovery.ValidateCommand(decision.Command) != nil || decision.DecidedAt.IsZero() {
		return usagerecovery.Decision{}, usagerecovery.ErrUnavailable
	}
	return decision, nil
}

func sameUsageRecoveryCommand(left, right usagerecovery.Command) bool {
	if left.DecisionID != right.DecisionID || left.RequestID != right.RequestID || left.AttemptID != right.AttemptID || left.OperatorID != right.OperatorID || left.ReasonCode != right.ReasonCode || left.Kind != right.Kind {
		return false
	}
	if left.Settlement == nil || right.Settlement == nil {
		return left.Settlement == nil && right.Settlement == nil
	}
	return *left.Settlement == *right.Settlement
}

func usageRecoveryDecisionMatchesRecord(decision usagerecovery.Decision, record usageledger.Record) bool {
	if record.RequestID != decision.RequestID || record.AttemptID != decision.AttemptID {
		return false
	}
	switch decision.Kind {
	case usagerecovery.DecisionRelease:
		return record.State == usageledger.StateReleased && record.Settlement == nil
	case usagerecovery.DecisionSettle:
		if record.State != usageledger.StateSettled || record.Settlement == nil || decision.Settlement == nil {
			return false
		}
		return record.Settlement.ReceiptID == decision.Settlement.ReceiptID &&
			record.Settlement.AttemptID == decision.AttemptID &&
			record.Settlement.ProviderRequestID == decision.Settlement.ProviderRequestID &&
			record.Settlement.InputTokens == decision.Settlement.InputTokens &&
			record.Settlement.OutputTokens == decision.Settlement.OutputTokens &&
			record.Settlement.AmountMicroUSD == decision.Settlement.ActualMicroUSD
	default:
		return false
	}
}

func cloneUsageRecoveryCommand(command usagerecovery.Command) usagerecovery.Command {
	if command.Settlement != nil {
		settlement := *command.Settlement
		command.Settlement = &settlement
	}
	return command
}

package meteredexecution

import (
	"context"
	"errors"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/execution"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/httpauth"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageledger"
)

type MeteredResponseResult struct {
	Response execution.ResponseResult
	Receipt  *ProviderUsageReceipt
}

type MeteredResponseProvider interface {
	RespondMetered(context.Context, execution.ResponseRequest) (MeteredResponseResult, error)
}

type MeteredResponseProviderFunc func(context.Context, execution.ResponseRequest) (MeteredResponseResult, error)

func (respond MeteredResponseProviderFunc) RespondMetered(ctx context.Context, request execution.ResponseRequest) (MeteredResponseResult, error) {
	return respond(ctx, request)
}

// ResponseCoordinator implements execution.ResponseProvider while keeping
// reservation, dispatch attribution and receipt settlement provider-neutral.
// It never retries an already-dispatched request.
type ResponseCoordinator struct {
	ledger       UsageLedger
	identifiers  IDGenerator
	provider     MeteredResponseProvider
	providerName string
}

func NewResponseCoordinator(ledger UsageLedger, identifiers IDGenerator, provider MeteredResponseProvider, providerName string) (*ResponseCoordinator, error) {
	if ledger == nil || identifiers == nil || provider == nil || !validName(providerName) {
		return nil, ErrInvalidConfiguration
	}
	return &ResponseCoordinator{ledger: ledger, identifiers: identifiers, provider: provider, providerName: providerName}, nil
}

func (coordinator *ResponseCoordinator) Respond(ctx context.Context, request execution.ResponseRequest) (execution.ResponseResult, error) {
	if coordinator == nil || coordinator.ledger == nil || coordinator.identifiers == nil || coordinator.provider == nil || ctx == nil {
		return execution.ResponseResult{}, ErrInvalidConfiguration
	}
	authorized, requirements, ok := httpauth.AuthorizedOpenAIRequestFromContext(ctx)
	if !ok || requirements.Model != request.Model || requirements.EstimatedCostMicroUSD < 0 {
		return execution.ResponseResult{}, ErrUnauthorized
	}

	requestID, err := coordinator.identifiers.NewID(IDRequest)
	if err != nil || !validName(requestID) {
		return execution.ResponseResult{}, ErrIdentifierUnavailable
	}
	record, err := coordinator.ledger.Reserve(ctx, usageledger.Reservation{
		RequestID: requestID, SubjectID: authorized.SubjectID, KeyID: authorized.ID,
		Model: request.Model, ReservedMicroUSD: requirements.EstimatedCostMicroUSD,
	})
	if err != nil {
		return execution.ResponseResult{}, ErrLedgerUnavailable
	}
	if record.State != usageledger.StateReserved {
		return execution.ResponseResult{}, ErrAlreadyProcessed
	}

	attemptID, err := coordinator.identifiers.NewID(IDAttempt)
	if err != nil || !validName(attemptID) {
		return execution.ResponseResult{}, coordinator.releaseBeforeDispatch(ctx, requestID, ErrIdentifierUnavailable)
	}
	if _, err := coordinator.ledger.Dispatch(ctx, requestID, usageledger.Dispatch{AttemptID: attemptID, Provider: coordinator.providerName}); err != nil {
		return execution.ResponseResult{}, coordinator.releaseBeforeDispatch(ctx, requestID, ErrLedgerUnavailable)
	}

	result, providerErr := coordinator.provider.RespondMetered(ctx, request)
	if providerErr != nil {
		coordinator.markAmbiguous(ctx, requestID, attemptID)
		if errors.Is(providerErr, context.Canceled) || errors.Is(providerErr, context.DeadlineExceeded) {
			return execution.ResponseResult{}, errors.Join(ErrProviderAmbiguous, providerErr)
		}
		return execution.ResponseResult{}, ErrProviderAmbiguous
	}
	if !validResponseReceipt(result, request.Model, requirements.EstimatedCostMicroUSD) {
		coordinator.markAmbiguous(ctx, requestID, attemptID)
		return execution.ResponseResult{}, ErrInvalidReceipt
	}

	receiptID, err := coordinator.identifiers.NewID(IDReceipt)
	if err != nil || !validName(receiptID) {
		coordinator.markAmbiguous(ctx, requestID, attemptID)
		return execution.ResponseResult{}, ErrIdentifierUnavailable
	}
	receipt := usageledger.SettlementReceipt{
		ReceiptID: receiptID, AttemptID: attemptID, ProviderRequestID: result.Receipt.ProviderRequestID,
		InputTokens: result.Receipt.InputTokens, OutputTokens: result.Receipt.OutputTokens, AmountMicroUSD: result.Receipt.AmountMicroUSD,
	}
	cleanup, cancel := lifecycleContext(ctx)
	defer cancel()
	if _, err := coordinator.ledger.Settle(cleanup, requestID, receipt); err != nil {
		coordinator.markAmbiguous(ctx, requestID, attemptID)
		return execution.ResponseResult{}, ErrLedgerUnavailable
	}
	return result.Response, nil
}

func (coordinator *ResponseCoordinator) releaseBeforeDispatch(ctx context.Context, requestID string, cause error) error {
	cleanup, cancel := lifecycleContext(ctx)
	defer cancel()
	if _, err := coordinator.ledger.Release(cleanup, requestID); err != nil {
		if errors.Is(err, usageledger.ErrInvalidTransition) || errors.Is(err, usageledger.ErrConflict) {
			return ErrAlreadyProcessed
		}
		return errors.Join(cause, ErrLedgerUnavailable)
	}
	return cause
}

func (coordinator *ResponseCoordinator) markAmbiguous(ctx context.Context, requestID, attemptID string) {
	cleanup, cancel := lifecycleContext(ctx)
	defer cancel()
	_, _ = coordinator.ledger.MarkAmbiguous(cleanup, requestID, attemptID)
}

func validResponseReceipt(result MeteredResponseResult, model string, reserved int64) bool {
	if result.Receipt == nil || !validName(result.Receipt.ProviderRequestID) || result.Receipt.InputTokens < 0 || result.Receipt.OutputTokens < 0 || result.Receipt.AmountMicroUSD < 0 || result.Receipt.AmountMicroUSD > reserved {
		return false
	}
	if !execution.ValidateResponseResult(result.Response, model) {
		return false
	}
	usage := result.Response.Usage
	return int64(usage.InputTokens) == result.Receipt.InputTokens && int64(usage.OutputTokens) == result.Receipt.OutputTokens
}

var _ execution.ResponseProvider = (*ResponseCoordinator)(nil)

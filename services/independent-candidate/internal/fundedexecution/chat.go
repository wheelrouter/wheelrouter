// Package fundedexecution coordinates provider-neutral execution against both
// a credit hold and the usage ledger. The two durable stores are intentionally
// separate: failures between their transitions remain recoverable, never
// trigger provider replay, and are surfaced as stable errors.
package fundedexecution

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/creditreservation"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/execution"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/httpauth"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/meteredexecution"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageledger"
)

var (
	ErrInvalidConfiguration  = errors.New("invalid funded execution configuration")
	ErrUnauthorized          = errors.New("funded execution requires authorization")
	ErrIdentifierUnavailable = errors.New("funded execution identifier unavailable")
	ErrInsufficientCredit    = errors.New("insufficient available customer credit")
	ErrCreditUnavailable     = errors.New("credit reservation unavailable")
	ErrUsageUnavailable      = errors.New("usage ledger unavailable")
	ErrProviderAmbiguous     = errors.New("provider execution outcome ambiguous")
	ErrInvalidReceipt        = errors.New("invalid provider usage receipt")
	ErrAlreadyProcessed      = errors.New("funded request already processed")
	ErrRecoveryRequired      = errors.New("funded execution requires reconciliation")
)

// CreditReservations is satisfied by creditreservation.Service. A reserved
// hold deliberately remains reserved after provider dispatch until both the
// usage receipt and the debit capture are durable.
type CreditReservations interface {
	Reserve(context.Context, creditreservation.ReserveCommand) (creditreservation.Reservation, error)
	Capture(context.Context, creditreservation.TerminalCommand) (creditreservation.Reservation, error)
	Release(context.Context, creditreservation.TerminalCommand) (creditreservation.Reservation, error)
}

// RequestIdentityResolver supplies a trusted, replay-stable identity for the
// admitted request. HTTP adapters must derive this from trusted ingress state;
// the coordinator deliberately does not read caller-controlled headers.
type RequestIdentityResolver interface {
	ResolveRequestID(context.Context) (string, error)
}

type RequestIdentityResolverFunc func(context.Context) (string, error)

func (resolve RequestIdentityResolverFunc) ResolveRequestID(ctx context.Context) (string, error) {
	return resolve(ctx)
}

// ChatCoordinator implements execution.ChatProvider without retries. Since
// credit and usage are separate stores, successful usage settlement followed
// by failed credit capture is an explicit reconciliation state.
type ChatCoordinator struct {
	credits      CreditReservations
	usage        meteredexecution.UsageLedger
	requestIDs   RequestIdentityResolver
	identifiers  meteredexecution.IDGenerator
	provider     meteredexecution.MeteredChatProvider
	providerName string
}

func NewChatCoordinator(credits CreditReservations, usage meteredexecution.UsageLedger, requestIDs RequestIdentityResolver, identifiers meteredexecution.IDGenerator, provider meteredexecution.MeteredChatProvider, providerName string) (*ChatCoordinator, error) {
	if credits == nil || usage == nil || requestIDs == nil || identifiers == nil || provider == nil || !validName(providerName) {
		return nil, ErrInvalidConfiguration
	}
	return &ChatCoordinator{credits: credits, usage: usage, requestIDs: requestIDs, identifiers: identifiers, provider: provider, providerName: providerName}, nil
}

func (coordinator *ChatCoordinator) Complete(ctx context.Context, request execution.ChatRequest) (execution.ChatCompletion, error) {
	if coordinator == nil || coordinator.credits == nil || coordinator.usage == nil || coordinator.requestIDs == nil || coordinator.identifiers == nil || coordinator.provider == nil || ctx == nil {
		return execution.ChatCompletion{}, ErrInvalidConfiguration
	}
	authorized, requirements, ok := httpauth.AuthorizedOpenAIRequestFromContext(ctx)
	if !ok || requirements.Model != request.Model || requirements.EstimatedCostMicroUSD <= 0 {
		return execution.ChatCompletion{}, ErrUnauthorized
	}

	requestID, err := coordinator.requestIDs.ResolveRequestID(ctx)
	if err != nil || !validName(requestID) {
		return execution.ChatCompletion{}, ErrIdentifierUnavailable
	}
	creditCommand := creditreservation.ReserveCommand{
		ReservationID: requestID, SubjectID: authorized.SubjectID, AmountMicroUSD: requirements.EstimatedCostMicroUSD,
		ExternalReference: requestID, IdempotencyKey: requestID,
	}
	creditHold, err := coordinator.credits.Reserve(ctx, creditCommand)
	if err != nil {
		if errors.Is(err, creditreservation.ErrInsufficientCredit) {
			return execution.ChatCompletion{}, ErrInsufficientCredit
		}
		return execution.ChatCompletion{}, ErrCreditUnavailable
	}
	if !creditreservation.ValidReservation(creditHold) || creditHold.ReservationID != requestID || creditHold.SubjectID != authorized.SubjectID || creditHold.AmountMicroUSD != requirements.EstimatedCostMicroUSD || creditHold.ReserveReference != requestID {
		return execution.ChatCompletion{}, ErrCreditUnavailable
	}
	if creditHold.State != creditreservation.StateReserved {
		return execution.ChatCompletion{}, ErrAlreadyProcessed
	}

	usageRecord, err := coordinator.usage.Reserve(ctx, usageledger.Reservation{
		RequestID: requestID, SubjectID: authorized.SubjectID, KeyID: authorized.ID,
		Model: request.Model, ReservedMicroUSD: requirements.EstimatedCostMicroUSD,
	})
	if err != nil {
		// The usage write may have committed before the error became visible.
		// Retaining the hold is the only safe cross-store outcome.
		return execution.ChatCompletion{}, errors.Join(ErrUsageUnavailable, ErrRecoveryRequired)
	}
	if !validUsageReservation(usageRecord, requestID, authorized.SubjectID, authorized.ID, request.Model, requirements.EstimatedCostMicroUSD) {
		return execution.ChatCompletion{}, errors.Join(ErrUsageUnavailable, ErrRecoveryRequired)
	}
	if usageRecord.State != usageledger.StateReserved {
		return execution.ChatCompletion{}, ErrAlreadyProcessed
	}

	attemptID, err := coordinator.identifiers.NewID(meteredexecution.IDAttempt)
	if err != nil || !validName(attemptID) {
		return execution.ChatCompletion{}, coordinator.releaseBeforeDispatch(ctx, requestID, "", authorized.SubjectID, ErrIdentifierUnavailable)
	}
	dispatched, err := coordinator.usage.Dispatch(ctx, requestID, usageledger.Dispatch{AttemptID: attemptID, Provider: coordinator.providerName})
	if err != nil {
		return execution.ChatCompletion{}, coordinator.releaseBeforeDispatch(ctx, requestID, attemptID, authorized.SubjectID, ErrUsageUnavailable)
	}
	if !validUsageReservation(dispatched, requestID, authorized.SubjectID, authorized.ID, request.Model, requirements.EstimatedCostMicroUSD) || dispatched.State != usageledger.StateDispatched || dispatched.AttemptID != attemptID || dispatched.Provider != coordinator.providerName || dispatched.Settlement != nil {
		coordinator.markAmbiguous(ctx, requestID, attemptID)
		return execution.ChatCompletion{}, errors.Join(ErrUsageUnavailable, ErrRecoveryRequired)
	}

	result, providerErr := coordinator.provider.CompleteMetered(ctx, request)
	if providerErr != nil {
		coordinator.markAmbiguous(ctx, requestID, attemptID)
		if errors.Is(providerErr, context.Canceled) || errors.Is(providerErr, context.DeadlineExceeded) {
			return execution.ChatCompletion{}, errors.Join(ErrProviderAmbiguous, providerErr)
		}
		return execution.ChatCompletion{}, ErrProviderAmbiguous
	}
	if !validResult(result, request.Model, requirements.EstimatedCostMicroUSD) {
		coordinator.markAmbiguous(ctx, requestID, attemptID)
		return execution.ChatCompletion{}, ErrInvalidReceipt
	}
	receiptID, err := coordinator.identifiers.NewID(meteredexecution.IDReceipt)
	if err != nil || !validName(receiptID) {
		coordinator.markAmbiguous(ctx, requestID, attemptID)
		return execution.ChatCompletion{}, ErrIdentifierUnavailable
	}

	cleanup, cancel := lifecycleContext(ctx)
	defer cancel()
	receipt := usageledger.SettlementReceipt{
		ReceiptID: receiptID, AttemptID: attemptID, ProviderRequestID: result.Receipt.ProviderRequestID,
		InputTokens: result.Receipt.InputTokens, OutputTokens: result.Receipt.OutputTokens, AmountMicroUSD: result.Receipt.AmountMicroUSD,
	}
	settled, err := coordinator.usage.Settle(cleanup, requestID, receipt)
	if err != nil {
		coordinator.markAmbiguous(ctx, requestID, attemptID)
		return execution.ChatCompletion{}, errors.Join(ErrUsageUnavailable, ErrRecoveryRequired)
	}
	if !validUsageReservation(settled, requestID, authorized.SubjectID, authorized.ID, request.Model, requirements.EstimatedCostMicroUSD) || settled.State != usageledger.StateSettled || settled.Settlement == nil || *settled.Settlement != receipt {
		return execution.ChatCompletion{}, errors.Join(ErrUsageUnavailable, ErrRecoveryRequired)
	}
	captured, err := coordinator.credits.Capture(cleanup, creditreservation.TerminalCommand{
		ReservationID: requestID, SubjectID: authorized.SubjectID, ExternalReference: requestID,
		IdempotencyKey: requestID, ActualAmountMicroUSD: result.Receipt.AmountMicroUSD,
	})
	if err != nil {
		// Usage is already settled. The idempotent capture can be reconciled by
		// request ID, but this execution must never call the provider again.
		return execution.ChatCompletion{}, ErrRecoveryRequired
	}
	if !creditreservation.ValidReservation(captured) || captured.ReservationID != requestID || captured.SubjectID != authorized.SubjectID || captured.AmountMicroUSD != requirements.EstimatedCostMicroUSD || captured.State != creditreservation.StateCaptured || captured.TerminalReference != requestID || captured.CapturedAmountMicroUSD != result.Receipt.AmountMicroUSD {
		return execution.ChatCompletion{}, ErrRecoveryRequired
	}
	return result.Completion, nil
}

func (coordinator *ChatCoordinator) releaseBeforeDispatch(ctx context.Context, requestID, attemptID string, subjectID identity.SubjectID, cause error) error {
	cleanup, cancel := lifecycleContext(ctx)
	defer cancel()
	record, err := coordinator.usage.Release(cleanup, requestID)
	if err != nil || record.State != usageledger.StateReleased {
		if attemptID != "" {
			coordinator.markAmbiguous(ctx, requestID, attemptID)
		}
		return errors.Join(cause, ErrRecoveryRequired)
	}
	reservation, err := coordinator.credits.Release(cleanup, creditreservation.TerminalCommand{
		ReservationID: requestID, SubjectID: subjectID, ExternalReference: requestID, IdempotencyKey: requestID,
	})
	if err != nil || reservation.State != creditreservation.StateReleased {
		return errors.Join(cause, ErrRecoveryRequired)
	}
	return cause
}

func (coordinator *ChatCoordinator) markAmbiguous(ctx context.Context, requestID, attemptID string) {
	cleanup, cancel := lifecycleContext(ctx)
	defer cancel()
	_, _ = coordinator.usage.MarkAmbiguous(cleanup, requestID, attemptID)
}

func lifecycleContext(ctx context.Context) (context.Context, context.CancelFunc) {
	return context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
}

func validResult(result meteredexecution.MeteredChatResult, model string, ceiling int64) bool {
	if result.Receipt == nil || !validName(result.Receipt.ProviderRequestID) || result.Receipt.InputTokens < 0 || result.Receipt.OutputTokens < 0 || result.Receipt.AmountMicroUSD <= 0 || result.Receipt.AmountMicroUSD > ceiling {
		return false
	}
	if !execution.ValidateChatCompletion(result.Completion, model) {
		return false
	}
	usage := result.Completion.Usage
	return int64(usage.PromptTokens) == result.Receipt.InputTokens && int64(usage.CompletionTokens) == result.Receipt.OutputTokens
}

func validUsageReservation(record usageledger.Record, requestID string, subjectID identity.SubjectID, keyID identity.KeyID, model string, ceiling int64) bool {
	return record.RequestID == requestID && record.SubjectID == subjectID && record.KeyID == keyID &&
		record.Model == model && record.ReservedMicroUSD == ceiling && !record.CreatedAt.IsZero() && !record.UpdatedAt.Before(record.CreatedAt)
}

func validName(value string) bool {
	if value == "" || len(value) > 256 || !utf8.ValidString(value) || strings.TrimSpace(value) != value {
		return false
	}
	for _, character := range value {
		if character < 0x21 || character == 0x7f {
			return false
		}
	}
	return true
}

var _ execution.ChatProvider = (*ChatCoordinator)(nil)
var _ CreditReservations = (*creditreservation.Service)(nil)

// Package meteredexecution coordinates provider-neutral execution with the
// durable usage-ledger state machine. It deliberately does not retry, route,
// charge a balance, or contact a provider by itself.
package meteredexecution

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/execution"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/httpauth"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageledger"
)

var (
	ErrInvalidConfiguration  = errors.New("invalid metered execution configuration")
	ErrUnauthorized          = errors.New("metered execution requires authorization")
	ErrIdentifierUnavailable = errors.New("metered execution identifier unavailable")
	ErrLedgerUnavailable     = errors.New("usage ledger unavailable")
	ErrProviderAmbiguous     = errors.New("provider execution outcome ambiguous")
	ErrInvalidReceipt        = errors.New("invalid provider usage receipt")
	ErrAlreadyProcessed      = errors.New("usage request already processed")
)

type IDKind string

const (
	IDRequest IDKind = "request"
	IDAttempt IDKind = "attempt"
	IDReceipt IDKind = "receipt"
)

// IDGenerator is a trusted source. Attempt IDs must be unique per execution
// invocation, including concurrent invocations sharing a request ID.
type IDGenerator interface {
	NewID(IDKind) (string, error)
}

type UsageLedger interface {
	Reserve(context.Context, usageledger.Reservation) (usageledger.Record, error)
	Dispatch(context.Context, string, usageledger.Dispatch) (usageledger.Record, error)
	Release(context.Context, string) (usageledger.Record, error)
	MarkAmbiguous(context.Context, string, string) (usageledger.Record, error)
	Settle(context.Context, string, usageledger.SettlementReceipt) (usageledger.Record, error)
}

type ProviderUsageReceipt struct {
	ProviderRequestID string
	InputTokens       int64
	OutputTokens      int64
	AmountMicroUSD    int64
}

type MeteredChatResult struct {
	Completion execution.ChatCompletion
	Receipt    *ProviderUsageReceipt
}

type MeteredChatProvider interface {
	CompleteMetered(context.Context, execution.ChatRequest) (MeteredChatResult, error)
}

type MeteredChatProviderFunc func(context.Context, execution.ChatRequest) (MeteredChatResult, error)

func (complete MeteredChatProviderFunc) CompleteMetered(ctx context.Context, request execution.ChatRequest) (MeteredChatResult, error) {
	return complete(ctx, request)
}

// ChatCoordinator implements execution.ChatProvider while keeping lifecycle
// ordering, durable attribution, and failure classification private.
type ChatCoordinator struct {
	ledger       UsageLedger
	identifiers  IDGenerator
	provider     MeteredChatProvider
	providerName string
}

func NewChatCoordinator(ledger UsageLedger, identifiers IDGenerator, provider MeteredChatProvider, providerName string) (*ChatCoordinator, error) {
	if ledger == nil || identifiers == nil || provider == nil || !validName(providerName) {
		return nil, ErrInvalidConfiguration
	}
	return &ChatCoordinator{ledger: ledger, identifiers: identifiers, provider: provider, providerName: providerName}, nil
}

func (coordinator *ChatCoordinator) Complete(ctx context.Context, request execution.ChatRequest) (execution.ChatCompletion, error) {
	if coordinator == nil || coordinator.ledger == nil || coordinator.identifiers == nil || coordinator.provider == nil || ctx == nil {
		return execution.ChatCompletion{}, ErrInvalidConfiguration
	}
	authorized, requirements, ok := httpauth.AuthorizedOpenAIRequestFromContext(ctx)
	if !ok || requirements.Model != request.Model || requirements.EstimatedCostMicroUSD < 0 {
		return execution.ChatCompletion{}, ErrUnauthorized
	}

	requestID, err := coordinator.identifiers.NewID(IDRequest)
	if err != nil || !validName(requestID) {
		return execution.ChatCompletion{}, ErrIdentifierUnavailable
	}
	record, err := coordinator.ledger.Reserve(ctx, usageledger.Reservation{
		RequestID: requestID, SubjectID: authorized.SubjectID, KeyID: authorized.ID,
		Model: request.Model, ReservedMicroUSD: requirements.EstimatedCostMicroUSD,
	})
	if err != nil {
		return execution.ChatCompletion{}, ErrLedgerUnavailable
	}
	if record.State != usageledger.StateReserved {
		return execution.ChatCompletion{}, ErrAlreadyProcessed
	}

	attemptID, err := coordinator.identifiers.NewID(IDAttempt)
	if err != nil || !validName(attemptID) {
		return execution.ChatCompletion{}, coordinator.releaseBeforeDispatch(ctx, requestID, ErrIdentifierUnavailable)
	}
	if _, err := coordinator.ledger.Dispatch(ctx, requestID, usageledger.Dispatch{AttemptID: attemptID, Provider: coordinator.providerName}); err != nil {
		return execution.ChatCompletion{}, coordinator.releaseBeforeDispatch(ctx, requestID, ErrLedgerUnavailable)
	}

	result, providerErr := coordinator.provider.CompleteMetered(ctx, request)
	if providerErr != nil {
		coordinator.markAmbiguous(ctx, requestID, attemptID)
		if errors.Is(providerErr, context.Canceled) || errors.Is(providerErr, context.DeadlineExceeded) {
			return execution.ChatCompletion{}, errors.Join(ErrProviderAmbiguous, providerErr)
		}
		return execution.ChatCompletion{}, ErrProviderAmbiguous
	}
	if !validReceipt(result, request.Model, requirements.EstimatedCostMicroUSD) {
		coordinator.markAmbiguous(ctx, requestID, attemptID)
		return execution.ChatCompletion{}, ErrInvalidReceipt
	}
	receiptID, err := coordinator.identifiers.NewID(IDReceipt)
	if err != nil || !validName(receiptID) {
		coordinator.markAmbiguous(ctx, requestID, attemptID)
		return execution.ChatCompletion{}, ErrIdentifierUnavailable
	}
	receipt := usageledger.SettlementReceipt{
		ReceiptID: receiptID, AttemptID: attemptID, ProviderRequestID: result.Receipt.ProviderRequestID,
		InputTokens: result.Receipt.InputTokens, OutputTokens: result.Receipt.OutputTokens, AmountMicroUSD: result.Receipt.AmountMicroUSD,
	}
	cleanup, cancel := lifecycleContext(ctx)
	defer cancel()
	if _, err := coordinator.ledger.Settle(cleanup, requestID, receipt); err != nil {
		coordinator.markAmbiguous(ctx, requestID, attemptID)
		return execution.ChatCompletion{}, ErrLedgerUnavailable
	}
	return result.Completion, nil
}

func (coordinator *ChatCoordinator) releaseBeforeDispatch(ctx context.Context, requestID string, cause error) error {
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

func (coordinator *ChatCoordinator) markAmbiguous(ctx context.Context, requestID, attemptID string) {
	cleanup, cancel := lifecycleContext(ctx)
	defer cancel()
	_, _ = coordinator.ledger.MarkAmbiguous(cleanup, requestID, attemptID)
}

func lifecycleContext(ctx context.Context) (context.Context, context.CancelFunc) {
	return context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
}

func validReceipt(result MeteredChatResult, model string, reserved int64) bool {
	if result.Receipt == nil || !validName(result.Receipt.ProviderRequestID) || result.Receipt.InputTokens < 0 || result.Receipt.OutputTokens < 0 || result.Receipt.AmountMicroUSD < 0 || result.Receipt.AmountMicroUSD > reserved {
		return false
	}
	if !execution.ValidateChatCompletion(result.Completion, model) {
		return false
	}
	usage := result.Completion.Usage
	return int64(usage.PromptTokens) == result.Receipt.InputTokens && int64(usage.CompletionTokens) == result.Receipt.OutputTokens
}

func validName(value string) bool {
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

var _ execution.ChatProvider = (*ChatCoordinator)(nil)
var _ UsageLedger = (*usageledger.Service)(nil)

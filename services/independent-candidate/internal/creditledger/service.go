// Package creditledger defines the append-only customer credit domain. All
// monetary values are integer micro-USD; no floating-point amount enters this
// boundary.
package creditledger

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

var (
	ErrInvalidConfiguration = errors.New("invalid credit ledger configuration")
	ErrInvalidInput         = errors.New("invalid credit ledger input")
	ErrConflict             = errors.New("credit ledger conflict")
	ErrInsufficientCredit   = errors.New("insufficient customer credit")
	ErrBalanceLimit         = errors.New("customer credit balance limit exceeded")
	ErrSubjectUnavailable   = errors.New("credit ledger subject unavailable")
	ErrUnavailable          = errors.New("credit ledger unavailable")
)

type EventKind string

const (
	EventGrant EventKind = "grant"
	EventDebit EventKind = "debit"
)

type Command struct {
	SubjectID         identity.SubjectID
	Kind              EventKind
	AmountMicroUSD    int64
	ExternalReference string
	IdempotencyKey    string
}

// EventRequest contains only digests of reusable idempotency material.
type EventRequest struct {
	SubjectID          identity.SubjectID
	Kind               EventKind
	AmountMicroUSD     int64
	ExternalReference  string
	IdempotencyDigest  [sha256.Size]byte
	RequestFingerprint [sha256.Size]byte
}

type Event struct {
	ID                   int64
	SubjectID            identity.SubjectID
	Kind                 EventKind
	AmountMicroUSD       int64
	ExternalReference    string
	BalanceAfterMicroUSD int64
	CreatedAt            time.Time
}

type Result struct {
	Event           Event
	BalanceMicroUSD int64
}

type Repository interface {
	ApplyEvent(context.Context, EventRequest) (Result, error)
	Balance(context.Context, identity.SubjectID) (int64, error)
}

type Service struct{ repository Repository }

func NewService(repository Repository) (*Service, error) {
	if repository == nil {
		return nil, ErrInvalidConfiguration
	}
	return &Service{repository: repository}, nil
}

func (service *Service) Apply(ctx context.Context, command Command) (Result, error) {
	if service == nil || service.repository == nil {
		return Result{}, ErrInvalidConfiguration
	}
	if ctx == nil || ctx.Err() != nil || !validCommand(command) {
		return Result{}, ErrInvalidInput
	}
	request := buildRequest(command)
	result, err := service.repository.ApplyEvent(ctx, request)
	if err != nil {
		return Result{}, safeRepositoryError(err)
	}
	if !ValidEvent(result.Event) || result.Event.SubjectID != command.SubjectID ||
		result.Event.Kind != command.Kind || result.Event.AmountMicroUSD != command.AmountMicroUSD ||
		result.Event.ExternalReference != command.ExternalReference || result.BalanceMicroUSD != result.Event.BalanceAfterMicroUSD {
		return Result{}, ErrUnavailable
	}
	return result, nil
}

func (service *Service) Balance(ctx context.Context, subjectID identity.SubjectID) (int64, error) {
	if service == nil || service.repository == nil {
		return 0, ErrInvalidConfiguration
	}
	if ctx == nil || ctx.Err() != nil || !validSubject(subjectID) {
		return 0, ErrInvalidInput
	}
	balance, err := service.repository.Balance(ctx, subjectID)
	if err != nil {
		return 0, safeRepositoryError(err)
	}
	if balance < 0 {
		return 0, ErrUnavailable
	}
	return balance, nil
}

func ValidateEventRequest(request EventRequest) bool {
	if !validSubject(request.SubjectID) || !validKind(request.Kind) || request.AmountMicroUSD <= 0 || !validOpaque(request.ExternalReference) ||
		request.IdempotencyDigest == ([sha256.Size]byte{}) || request.RequestFingerprint == ([sha256.Size]byte{}) {
		return false
	}
	return request.RequestFingerprint == fingerprint(request.SubjectID, request.Kind, request.AmountMicroUSD, request.ExternalReference)
}

func ValidEvent(event Event) bool {
	return event.ID > 0 && validSubject(event.SubjectID) && validKind(event.Kind) && event.AmountMicroUSD > 0 &&
		validOpaque(event.ExternalReference) && event.BalanceAfterMicroUSD >= 0 && !event.CreatedAt.IsZero()
}

func validCommand(command Command) bool {
	return validSubject(command.SubjectID) && validKind(command.Kind) && command.AmountMicroUSD > 0 &&
		validOpaque(command.ExternalReference) && validOpaque(command.IdempotencyKey)
}

func buildRequest(command Command) EventRequest {
	return EventRequest{
		SubjectID: command.SubjectID, Kind: command.Kind, AmountMicroUSD: command.AmountMicroUSD,
		ExternalReference:  command.ExternalReference,
		IdempotencyDigest:  sha256.Sum256([]byte("wheelrouter-credit-idempotency-v1\x00" + command.IdempotencyKey)),
		RequestFingerprint: fingerprint(command.SubjectID, command.Kind, command.AmountMicroUSD, command.ExternalReference),
	}
}

func fingerprint(subjectID identity.SubjectID, kind EventKind, amount int64, reference string) [sha256.Size]byte {
	canonical, _ := json.Marshal(struct {
		Version   string             `json:"version"`
		SubjectID identity.SubjectID `json:"subject_id"`
		Kind      EventKind          `json:"kind"`
		Amount    int64              `json:"amount_micro_usd"`
		Reference string             `json:"external_reference"`
	}{Version: "v1", SubjectID: subjectID, Kind: kind, Amount: amount, Reference: reference})
	return sha256.Sum256(canonical)
}

func validSubject(subjectID identity.SubjectID) bool {
	parsed, err := identity.ParseSubjectID(string(subjectID))
	return err == nil && parsed == subjectID
}

func validKind(kind EventKind) bool { return kind == EventGrant || kind == EventDebit }

func safeRepositoryError(err error) error {
	for _, safe := range []error{
		ErrInvalidInput, ErrConflict, ErrInsufficientCredit, ErrBalanceLimit, ErrSubjectUnavailable, ErrUnavailable,
	} {
		if errors.Is(err, safe) {
			return safe
		}
	}
	return ErrUnavailable
}

func validOpaque(value string) bool {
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

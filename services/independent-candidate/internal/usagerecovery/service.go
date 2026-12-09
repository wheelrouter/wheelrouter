// Package usagerecovery resolves ambiguous usage without replaying provider
// work. It accepts only an explicit, attributable operator decision.
package usagerecovery

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode/utf8"
)

var (
	ErrInvalidConfiguration = errors.New("invalid usage recovery configuration")
	ErrInvalidInput         = errors.New("invalid usage recovery input")
	ErrNotFound             = errors.New("usage recovery target not found")
	ErrInvalidTransition    = errors.New("invalid usage recovery transition")
	ErrConflict             = errors.New("usage recovery conflict")
	ErrUnavailable          = errors.New("usage recovery unavailable")
)

type DecisionKind string

const (
	DecisionSettle  DecisionKind = "settle"
	DecisionRelease DecisionKind = "release"
)

// Settlement is verified provider usage evidence supplied by a trusted
// operator. It contains no provider credential or raw provider response.
type Settlement struct {
	ReceiptID         string
	ProviderRequestID string
	InputTokens       int64
	OutputTokens      int64
	ActualMicroUSD    int64
}

// Command identifies the exact pending attempt being resolved. OperatorID is
// a stable non-secret principal identifier, never an Authorization value.
type Command struct {
	DecisionID string
	RequestID  string
	AttemptID  string
	OperatorID string
	ReasonCode string
	Kind       DecisionKind
	Settlement *Settlement
}

type Decision struct {
	Command
	DecidedAt time.Time
}

type Repository interface {
	Resolve(context.Context, Command, time.Time) (Decision, error)
}

type Service struct {
	repository Repository
	now        func() time.Time
}

func NewService(repository Repository, now func() time.Time) (*Service, error) {
	if repository == nil || now == nil {
		return nil, ErrInvalidConfiguration
	}
	return &Service{repository: repository, now: now}, nil
}

func (service *Service) Resolve(ctx context.Context, command Command) (Decision, error) {
	if service == nil || service.repository == nil || service.now == nil {
		return Decision{}, ErrInvalidConfiguration
	}
	if ctx == nil || ctx.Err() != nil || ValidateCommand(command) != nil {
		return Decision{}, ErrInvalidInput
	}
	at := service.now().UTC()
	if at.IsZero() {
		return Decision{}, ErrInvalidConfiguration
	}
	decision, err := service.repository.Resolve(ctx, cloneCommand(command), at)
	if err != nil {
		return Decision{}, normalizeRepositoryError(err)
	}
	return decision, nil
}

func normalizeRepositoryError(err error) error {
	for _, known := range []error{ErrInvalidInput, ErrNotFound, ErrInvalidTransition, ErrConflict, ErrUnavailable} {
		if errors.Is(err, known) {
			return known
		}
	}
	return ErrUnavailable
}

// ValidateCommand lets persistence adapters enforce the same boundary when
// invoked directly in tests or by another trusted process composition.
func ValidateCommand(command Command) error {
	if !validName(command.DecisionID) || !validName(command.RequestID) || !validName(command.AttemptID) || !validName(command.OperatorID) || !validName(command.ReasonCode) {
		return ErrInvalidInput
	}
	switch command.Kind {
	case DecisionRelease:
		if command.Settlement == nil {
			return nil
		}
	case DecisionSettle:
		if command.Settlement != nil && validName(command.Settlement.ReceiptID) &&
			(command.Settlement.ProviderRequestID == "" || validName(command.Settlement.ProviderRequestID)) &&
			command.Settlement.InputTokens >= 0 && command.Settlement.OutputTokens >= 0 && command.Settlement.ActualMicroUSD >= 0 {
			return nil
		}
	}
	return ErrInvalidInput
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

func cloneCommand(command Command) Command {
	if command.Settlement != nil {
		settlement := *command.Settlement
		command.Settlement = &settlement
	}
	return command
}

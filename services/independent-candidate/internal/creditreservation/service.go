// Package creditreservation defines provider-neutral holds over customer
// credit. Amounts are integer micro-USD and terminal outcomes are immutable.
package creditreservation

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
	ErrInvalidConfiguration = errors.New("invalid credit reservation configuration")
	ErrInvalidInput         = errors.New("invalid credit reservation input")
	ErrConflict             = errors.New("credit reservation conflict")
	ErrInsufficientCredit   = errors.New("insufficient available customer credit")
	ErrSubjectUnavailable   = errors.New("credit reservation subject unavailable")
	ErrInvalidTransition    = errors.New("invalid credit reservation transition")
	ErrNotFound             = errors.New("credit reservation not found")
	ErrUnavailable          = errors.New("credit reservation unavailable")
)

type State string

const (
	StateReserved State = "reserved"
	StateCaptured State = "captured"
	StateReleased State = "released"
)

type Operation string

const (
	OperationCapture Operation = "capture"
	OperationRelease Operation = "release"
)

type ReserveCommand struct {
	ReservationID, ExternalReference, IdempotencyKey string
	SubjectID                                        identity.SubjectID
	AmountMicroUSD                                   int64
}

type TerminalCommand struct {
	ReservationID, ExternalReference, IdempotencyKey string
	SubjectID                                        identity.SubjectID
	ActualAmountMicroUSD                             int64
}

type ReserveRequest struct {
	ReservationID      string
	SubjectID          identity.SubjectID
	AmountMicroUSD     int64
	ExternalReference  string
	IdempotencyDigest  [sha256.Size]byte
	RequestFingerprint [sha256.Size]byte
}

type TerminalRequest struct {
	Operation            Operation
	ReservationID        string
	SubjectID            identity.SubjectID
	ExternalReference    string
	ActualAmountMicroUSD int64
	IdempotencyDigest    [sha256.Size]byte
	RequestFingerprint   [sha256.Size]byte
}

type Reservation struct {
	ReservationID          string
	SubjectID              identity.SubjectID
	AmountMicroUSD         int64
	ReserveReference       string
	State                  State
	TerminalReference      string
	CapturedAmountMicroUSD int64
	CapturedCreditEventID  int64
	CreatedAt, UpdatedAt   time.Time
}

type Repository interface {
	Reserve(context.Context, ReserveRequest) (Reservation, error)
	Capture(context.Context, TerminalRequest) (Reservation, error)
	Release(context.Context, TerminalRequest) (Reservation, error)
	Get(context.Context, identity.SubjectID, string) (Reservation, error)
	Available(context.Context, identity.SubjectID) (int64, error)
}

type Service struct{ repository Repository }

func NewService(repository Repository) (*Service, error) {
	if repository == nil {
		return nil, ErrInvalidConfiguration
	}
	return &Service{repository: repository}, nil
}

func (service *Service) Reserve(ctx context.Context, command ReserveCommand) (Reservation, error) {
	if service == nil || service.repository == nil {
		return Reservation{}, ErrInvalidConfiguration
	}
	if ctx == nil || ctx.Err() != nil || !validReserveCommand(command) {
		return Reservation{}, ErrInvalidInput
	}
	result, err := service.repository.Reserve(ctx, buildReserveRequest(command))
	if err != nil {
		return Reservation{}, safeRepositoryError(err)
	}
	if !ValidReservation(result) || result.ReservationID != command.ReservationID || result.SubjectID != command.SubjectID || result.AmountMicroUSD != command.AmountMicroUSD || result.ReserveReference != command.ExternalReference || result.State != StateReserved {
		return Reservation{}, ErrUnavailable
	}
	return result, nil
}

func (service *Service) Capture(ctx context.Context, command TerminalCommand) (Reservation, error) {
	return service.terminal(ctx, command, OperationCapture)
}

func (service *Service) Release(ctx context.Context, command TerminalCommand) (Reservation, error) {
	return service.terminal(ctx, command, OperationRelease)
}

func (service *Service) terminal(ctx context.Context, command TerminalCommand, operation Operation) (Reservation, error) {
	if service == nil || service.repository == nil {
		return Reservation{}, ErrInvalidConfiguration
	}
	if ctx == nil || ctx.Err() != nil || !validTerminalCommand(command, operation) {
		return Reservation{}, ErrInvalidInput
	}
	request := buildTerminalRequest(command, operation)
	var result Reservation
	var err error
	if operation == OperationCapture {
		result, err = service.repository.Capture(ctx, request)
	} else {
		result, err = service.repository.Release(ctx, request)
	}
	if err != nil {
		return Reservation{}, safeRepositoryError(err)
	}
	expected := StateCaptured
	if operation == OperationRelease {
		expected = StateReleased
	}
	if !ValidReservation(result) || result.ReservationID != command.ReservationID || result.SubjectID != command.SubjectID || result.TerminalReference != command.ExternalReference || result.State != expected || (operation == OperationCapture && result.CapturedAmountMicroUSD != command.ActualAmountMicroUSD) {
		return Reservation{}, ErrUnavailable
	}
	return result, nil
}

func (service *Service) Get(ctx context.Context, subjectID identity.SubjectID, reservationID string) (Reservation, error) {
	if service == nil || service.repository == nil {
		return Reservation{}, ErrInvalidConfiguration
	}
	if ctx == nil || ctx.Err() != nil || !validSubject(subjectID) || !validOpaque(reservationID) {
		return Reservation{}, ErrInvalidInput
	}
	result, err := service.repository.Get(ctx, subjectID, reservationID)
	if err != nil {
		return Reservation{}, safeRepositoryError(err)
	}
	if !ValidReservation(result) || result.SubjectID != subjectID || result.ReservationID != reservationID {
		return Reservation{}, ErrUnavailable
	}
	return result, nil
}

func (service *Service) Available(ctx context.Context, subjectID identity.SubjectID) (int64, error) {
	if service == nil || service.repository == nil {
		return 0, ErrInvalidConfiguration
	}
	if ctx == nil || ctx.Err() != nil || !validSubject(subjectID) {
		return 0, ErrInvalidInput
	}
	available, err := service.repository.Available(ctx, subjectID)
	if err != nil {
		return 0, safeRepositoryError(err)
	}
	if available < 0 {
		return 0, ErrUnavailable
	}
	return available, nil
}

func ValidateReserveRequest(request ReserveRequest) bool {
	return validSubject(request.SubjectID) && request.AmountMicroUSD > 0 && validOpaque(request.ReservationID) && validOpaque(request.ExternalReference) && request.IdempotencyDigest != ([sha256.Size]byte{}) && request.RequestFingerprint == reserveFingerprint(request)
}

func ValidateTerminalRequest(request TerminalRequest) bool {
	validAmount := (request.Operation == OperationCapture && request.ActualAmountMicroUSD > 0) || (request.Operation == OperationRelease && request.ActualAmountMicroUSD == 0)
	return validSubject(request.SubjectID) && validAmount && validOpaque(request.ReservationID) && validOpaque(request.ExternalReference) && request.IdempotencyDigest != ([sha256.Size]byte{}) && request.RequestFingerprint == terminalFingerprint(request)
}

func ValidReservation(reservation Reservation) bool {
	if !validSubject(reservation.SubjectID) || !validOpaque(reservation.ReservationID) || reservation.AmountMicroUSD <= 0 || !validOpaque(reservation.ReserveReference) || reservation.CreatedAt.IsZero() || reservation.UpdatedAt.Before(reservation.CreatedAt) {
		return false
	}
	switch reservation.State {
	case StateReserved:
		return reservation.TerminalReference == "" && reservation.CapturedAmountMicroUSD == 0 && reservation.CapturedCreditEventID == 0
	case StateCaptured:
		return validOpaque(reservation.TerminalReference) && reservation.CapturedAmountMicroUSD > 0 && reservation.CapturedAmountMicroUSD <= reservation.AmountMicroUSD && reservation.CapturedCreditEventID > 0
	case StateReleased:
		return validOpaque(reservation.TerminalReference) && reservation.CapturedAmountMicroUSD == 0 && reservation.CapturedCreditEventID == 0
	default:
		return false
	}
}

func buildReserveRequest(command ReserveCommand) ReserveRequest {
	request := ReserveRequest{ReservationID: command.ReservationID, SubjectID: command.SubjectID, AmountMicroUSD: command.AmountMicroUSD, ExternalReference: command.ExternalReference, IdempotencyDigest: sha256.Sum256([]byte("wheelrouter-credit-reserve-idempotency-v1\x00" + command.IdempotencyKey))}
	request.RequestFingerprint = reserveFingerprint(request)
	return request
}

func buildTerminalRequest(command TerminalCommand, operation Operation) TerminalRequest {
	request := TerminalRequest{Operation: operation, ReservationID: command.ReservationID, SubjectID: command.SubjectID, ExternalReference: command.ExternalReference, ActualAmountMicroUSD: command.ActualAmountMicroUSD, IdempotencyDigest: sha256.Sum256([]byte("wheelrouter-credit-" + string(operation) + "-idempotency-v1\x00" + command.IdempotencyKey))}
	request.RequestFingerprint = terminalFingerprint(request)
	return request
}

func reserveFingerprint(request ReserveRequest) [sha256.Size]byte {
	canonical, _ := json.Marshal(struct {
		Version       string             `json:"version"`
		SubjectID     identity.SubjectID `json:"subject_id"`
		ReservationID string             `json:"reservation_id"`
		Amount        int64              `json:"amount_micro_usd"`
		Reference     string             `json:"external_reference"`
	}{"reserve-v1", request.SubjectID, request.ReservationID, request.AmountMicroUSD, request.ExternalReference})
	return sha256.Sum256(canonical)
}

func terminalFingerprint(request TerminalRequest) [sha256.Size]byte {
	canonical, _ := json.Marshal(struct {
		Version       string             `json:"version"`
		Operation     Operation          `json:"operation"`
		SubjectID     identity.SubjectID `json:"subject_id"`
		ReservationID string             `json:"reservation_id"`
		Reference     string             `json:"external_reference"`
		ActualAmount  int64              `json:"actual_amount_micro_usd"`
	}{"terminal-v1", request.Operation, request.SubjectID, request.ReservationID, request.ExternalReference, request.ActualAmountMicroUSD})
	return sha256.Sum256(canonical)
}

func validReserveCommand(command ReserveCommand) bool {
	return validSubject(command.SubjectID) && command.AmountMicroUSD > 0 && validOpaque(command.ReservationID) && validOpaque(command.ExternalReference) && validOpaque(command.IdempotencyKey)
}
func validTerminalCommand(command TerminalCommand, operation Operation) bool {
	validAmount := (operation == OperationCapture && command.ActualAmountMicroUSD > 0) || (operation == OperationRelease && command.ActualAmountMicroUSD == 0)
	return validAmount && validSubject(command.SubjectID) && validOpaque(command.ReservationID) && validOpaque(command.ExternalReference) && validOpaque(command.IdempotencyKey)
}
func validSubject(subjectID identity.SubjectID) bool {
	parsed, err := identity.ParseSubjectID(string(subjectID))
	return err == nil && parsed == subjectID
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
func safeRepositoryError(err error) error {
	for _, safe := range []error{ErrInvalidInput, ErrConflict, ErrInsufficientCredit, ErrSubjectUnavailable, ErrInvalidTransition, ErrNotFound, ErrUnavailable} {
		if errors.Is(err, safe) {
			return safe
		}
	}
	return ErrUnavailable
}

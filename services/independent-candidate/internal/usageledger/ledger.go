// Package usageledger defines the provider-neutral request reservation and
// settlement state machine. This in-memory implementation is an executable
// domain contract; it is not durable storage or a production money ledger.
package usageledger

import (
	"context"
	"errors"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

var (
	ErrInvalidConfiguration = errors.New("invalid usage ledger configuration")
	ErrInvalidInput         = errors.New("invalid usage ledger input")
	ErrInvalidTransition    = errors.New("invalid usage ledger transition")
	ErrConflict             = errors.New("usage ledger conflict")
	ErrNotFound             = errors.New("usage ledger record not found")
)

type State string

const (
	StateReserved   State = "reserved"
	StateDispatched State = "dispatched"
	StatePending    State = "pending"
	StateSettled    State = "settled"
	StateReleased   State = "released"
)

type Reservation struct {
	RequestID        string
	SubjectID        identity.SubjectID
	KeyID            identity.KeyID
	Model            string
	ReservedMicroUSD int64
}

type Dispatch struct {
	AttemptID string
	Provider  string
}

type SettlementReceipt struct {
	ReceiptID         string
	AttemptID         string
	ProviderRequestID string
	InputTokens       int64
	OutputTokens      int64
	AmountMicroUSD    int64
}

type Record struct {
	Reservation
	State      State
	AttemptID  string
	Provider   string
	Settlement *SettlementReceipt
	CreatedAt  time.Time
	UpdatedAt  time.Time
}

// Ledger serializes transitions per process. A future persistence adapter must
// preserve the same compare-and-transition and receipt-idempotency semantics.
type Ledger struct {
	mu      sync.RWMutex
	now     func() time.Time
	records map[string]Record
}

func NewLedger(now func() time.Time) (*Ledger, error) {
	if now == nil {
		return nil, ErrInvalidConfiguration
	}
	return &Ledger{now: now, records: make(map[string]Record)}, nil
}

func (ledger *Ledger) Reserve(ctx context.Context, reservation Reservation) (Record, error) {
	if err := contextError(ctx); err != nil {
		return Record{}, err
	}
	if !validReservation(reservation) {
		return Record{}, ErrInvalidInput
	}
	ledger.mu.Lock()
	defer ledger.mu.Unlock()
	if err := contextError(ctx); err != nil {
		return Record{}, err
	}
	if existing, ok := ledger.records[reservation.RequestID]; ok {
		if existing.Reservation == reservation {
			return cloneRecord(existing), nil
		}
		return Record{}, ErrConflict
	}
	now := ledger.now().UTC()
	if now.IsZero() {
		return Record{}, ErrInvalidConfiguration
	}
	record := Record{Reservation: reservation, State: StateReserved, CreatedAt: now, UpdatedAt: now}
	ledger.records[reservation.RequestID] = record
	return cloneRecord(record), nil
}

func (ledger *Ledger) Dispatch(ctx context.Context, requestID string, dispatch Dispatch) (Record, error) {
	if !validName(requestID) || !validName(dispatch.AttemptID) || !validName(dispatch.Provider) {
		return Record{}, ErrInvalidInput
	}
	return ledger.transition(ctx, requestID, func(record Record) (Record, error) {
		switch record.State {
		case StateReserved:
			record.State = StateDispatched
			record.AttemptID = dispatch.AttemptID
			record.Provider = dispatch.Provider
			return record, nil
		case StateDispatched:
			if record.AttemptID == dispatch.AttemptID && record.Provider == dispatch.Provider {
				return record, nil
			}
			return Record{}, ErrConflict
		default:
			return Record{}, ErrInvalidTransition
		}
	})
}

func (ledger *Ledger) Release(ctx context.Context, requestID string) (Record, error) {
	if !validName(requestID) {
		return Record{}, ErrInvalidInput
	}
	return ledger.transition(ctx, requestID, func(record Record) (Record, error) {
		switch record.State {
		case StateReserved:
			record.State = StateReleased
			return record, nil
		case StateReleased:
			return record, nil
		default:
			return Record{}, ErrInvalidTransition
		}
	})
}

func (ledger *Ledger) MarkAmbiguous(ctx context.Context, requestID, attemptID string) (Record, error) {
	if !validName(requestID) || !validName(attemptID) {
		return Record{}, ErrInvalidInput
	}
	return ledger.transition(ctx, requestID, func(record Record) (Record, error) {
		if record.AttemptID != attemptID {
			return Record{}, ErrConflict
		}
		switch record.State {
		case StateDispatched:
			record.State = StatePending
			return record, nil
		case StatePending:
			return record, nil
		default:
			return Record{}, ErrInvalidTransition
		}
	})
}

func (ledger *Ledger) Settle(ctx context.Context, requestID string, receipt SettlementReceipt) (Record, error) {
	if !validName(requestID) || !validReceipt(receipt) {
		return Record{}, ErrInvalidInput
	}
	return ledger.transition(ctx, requestID, func(record Record) (Record, error) {
		switch record.State {
		case StateDispatched, StatePending:
			if record.AttemptID != receipt.AttemptID || receipt.AmountMicroUSD > record.ReservedMicroUSD {
				return Record{}, ErrConflict
			}
			record.State = StateSettled
			copy := receipt
			record.Settlement = &copy
			return record, nil
		case StateSettled:
			if record.Settlement != nil && *record.Settlement == receipt {
				return record, nil
			}
			return Record{}, ErrConflict
		default:
			return Record{}, ErrInvalidTransition
		}
	})
}

func (ledger *Ledger) Get(ctx context.Context, requestID string) (Record, error) {
	if err := contextError(ctx); err != nil {
		return Record{}, err
	}
	if !validName(requestID) {
		return Record{}, ErrInvalidInput
	}
	ledger.mu.RLock()
	defer ledger.mu.RUnlock()
	if err := contextError(ctx); err != nil {
		return Record{}, err
	}
	record, ok := ledger.records[requestID]
	if !ok {
		return Record{}, ErrNotFound
	}
	return cloneRecord(record), nil
}

func (ledger *Ledger) transition(ctx context.Context, requestID string, apply func(Record) (Record, error)) (Record, error) {
	if err := contextError(ctx); err != nil {
		return Record{}, err
	}
	ledger.mu.Lock()
	defer ledger.mu.Unlock()
	if err := contextError(ctx); err != nil {
		return Record{}, err
	}
	record, ok := ledger.records[requestID]
	if !ok {
		return Record{}, ErrNotFound
	}
	updated, err := apply(record)
	if err != nil {
		return Record{}, err
	}
	if updated != record {
		updated.UpdatedAt = ledger.now().UTC()
		if updated.UpdatedAt.IsZero() {
			return Record{}, ErrInvalidConfiguration
		}
		ledger.records[requestID] = updated
	}
	return cloneRecord(updated), nil
}

func validReservation(reservation Reservation) bool {
	_, subjectErr := identity.ParseSubjectID(string(reservation.SubjectID))
	_, keyErr := identity.ParseKeyID(string(reservation.KeyID))
	return validName(reservation.RequestID) && subjectErr == nil && keyErr == nil && validName(reservation.Model) && reservation.ReservedMicroUSD >= 0
}

func validReceipt(receipt SettlementReceipt) bool {
	return validName(receipt.ReceiptID) && validName(receipt.AttemptID) &&
		(receipt.ProviderRequestID == "" || validName(receipt.ProviderRequestID)) &&
		receipt.InputTokens >= 0 && receipt.OutputTokens >= 0 && receipt.AmountMicroUSD >= 0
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

func contextError(ctx context.Context) error {
	if ctx == nil {
		return ErrInvalidInput
	}
	return ctx.Err()
}

func cloneRecord(record Record) Record {
	if record.Settlement != nil {
		settlement := *record.Settlement
		record.Settlement = &settlement
	}
	return record
}

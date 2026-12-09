package creditreservation

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

const testSubjectID = identity.SubjectID("sub_11111111111111111111111111111111")

type repositoryStub struct {
	reserveRequest  ReserveRequest
	terminalRequest TerminalRequest
	reservation     Reservation
	available       int64
	err             error
}

func (repository *repositoryStub) Reserve(_ context.Context, request ReserveRequest) (Reservation, error) {
	repository.reserveRequest = request
	return repository.reservation, repository.err
}
func (repository *repositoryStub) Capture(_ context.Context, request TerminalRequest) (Reservation, error) {
	repository.terminalRequest = request
	return repository.reservation, repository.err
}
func (repository *repositoryStub) Release(_ context.Context, request TerminalRequest) (Reservation, error) {
	repository.terminalRequest = request
	return repository.reservation, repository.err
}
func (repository *repositoryStub) Get(context.Context, identity.SubjectID, string) (Reservation, error) {
	return repository.reservation, repository.err
}
func (repository *repositoryStub) Available(context.Context, identity.SubjectID) (int64, error) {
	return repository.available, repository.err
}

func TestServiceHashesReserveIdempotencyAndBindsExactRequest(t *testing.T) {
	command := ReserveCommand{ReservationID: "rsv_1", SubjectID: testSubjectID, AmountMicroUSD: 500, ExternalReference: "checkout_1", IdempotencyKey: "raw-secret"}
	repository := &repositoryStub{reservation: validReservation(StateReserved)}
	service, err := NewService(repository)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := service.Reserve(context.Background(), command); err != nil {
		t.Fatal(err)
	}
	if !ValidateReserveRequest(repository.reserveRequest) {
		t.Fatal("repository received invalid reserve request")
	}
	encoded, _ := json.Marshal(repository.reserveRequest)
	if strings.Contains(string(encoded), command.IdempotencyKey) {
		t.Fatalf("raw idempotency key reached repository: %s", encoded)
	}
	changed := command
	changed.AmountMicroUSD++
	if buildReserveRequest(changed).IdempotencyDigest != repository.reserveRequest.IdempotencyDigest || buildReserveRequest(changed).RequestFingerprint == repository.reserveRequest.RequestFingerprint {
		t.Fatal("idempotency digest and request fingerprint are not independently bound")
	}
}

func TestServiceUsesOperationSeparatedTerminalFingerprints(t *testing.T) {
	command := TerminalCommand{ReservationID: "rsv_1", SubjectID: testSubjectID, ExternalReference: "finish_1", IdempotencyKey: "same-key", ActualAmountMicroUSD: 350}
	captured := validReservation(StateCaptured)
	captured.TerminalReference, captured.CapturedAmountMicroUSD, captured.CapturedCreditEventID = command.ExternalReference, command.ActualAmountMicroUSD, 9
	repository := &repositoryStub{reservation: captured}
	service, _ := NewService(repository)
	if _, err := service.Capture(context.Background(), command); err != nil {
		t.Fatal(err)
	}
	capture := repository.terminalRequest
	released := validReservation(StateReleased)
	released.TerminalReference = command.ExternalReference
	repository.reservation = released
	command.ActualAmountMicroUSD = 0
	if _, err := service.Release(context.Background(), command); err != nil {
		t.Fatal(err)
	}
	release := repository.terminalRequest
	if capture.Operation != OperationCapture || release.Operation != OperationRelease || capture.IdempotencyDigest == release.IdempotencyDigest || capture.RequestFingerprint == release.RequestFingerprint {
		t.Fatalf("terminal requests are not operation-separated: capture=%#v release=%#v", capture, release)
	}
}

func TestServiceFailsClosedForInvalidInputUnsafeResultsAndUnknownErrors(t *testing.T) {
	service, _ := NewService(&repositoryStub{})
	if _, err := service.Reserve(context.Background(), ReserveCommand{}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("invalid reserve err=%v", err)
	}
	if _, err := service.Capture(context.Background(), TerminalCommand{}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("invalid capture err=%v", err)
	}
	unsafe := &repositoryStub{reservation: Reservation{ReservationID: "rsv_1", SubjectID: testSubjectID, AmountMicroUSD: 1, State: StateReserved}}
	service, _ = NewService(unsafe)
	valid := ReserveCommand{ReservationID: "rsv_1", SubjectID: testSubjectID, AmountMicroUSD: 500, ExternalReference: "checkout_1", IdempotencyKey: "idem_1"}
	if _, err := service.Reserve(context.Background(), valid); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("unsafe result err=%v", err)
	}
	private := &repositoryStub{err: errors.New("postgres://secret")}
	service, _ = NewService(private)
	if _, err := service.Reserve(context.Background(), valid); !errors.Is(err, ErrUnavailable) || strings.Contains(err.Error(), "secret") {
		t.Fatalf("private repository error=%v", err)
	}
	if _, err := service.Available(context.Background(), testSubjectID); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("unknown available error=%v", err)
	}
}

func validReservation(state State) Reservation {
	return Reservation{
		ReservationID: "rsv_1", SubjectID: testSubjectID, AmountMicroUSD: 500,
		ReserveReference: "checkout_1", State: state,
		CreatedAt: time.Unix(1_800_000_000, 0).UTC(), UpdatedAt: time.Unix(1_800_000_000, 0).UTC(),
	}
}

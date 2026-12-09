package creditledger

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
	request EventRequest
	result  Result
	balance int64
	err     error
}

func (repository *repositoryStub) ApplyEvent(_ context.Context, request EventRequest) (Result, error) {
	repository.request = request
	return repository.result, repository.err
}

func (repository *repositoryStub) Balance(context.Context, identity.SubjectID) (int64, error) {
	return repository.balance, repository.err
}

func TestServiceHashesIdempotencyAndAcceptsOnlyMatchingImmutableEvent(t *testing.T) {
	command := Command{SubjectID: testSubjectID, Kind: EventGrant, AmountMicroUSD: 500, ExternalReference: "grant_1", IdempotencyKey: "raw-secret-idempotency"}
	repository := &repositoryStub{}
	request := buildRequest(command)
	repository.result = Result{Event: Event{
		ID: 1, SubjectID: command.SubjectID, Kind: command.Kind, AmountMicroUSD: command.AmountMicroUSD,
		ExternalReference: command.ExternalReference, BalanceAfterMicroUSD: 500, CreatedAt: time.Unix(1_800_000_000, 0).UTC(),
	}, BalanceMicroUSD: 500}
	service, err := NewService(repository)
	if err != nil {
		t.Fatal(err)
	}
	result, err := service.Apply(context.Background(), command)
	if err != nil || result.BalanceMicroUSD != 500 || repository.request != request || !ValidateEventRequest(repository.request) {
		t.Fatalf("result=%#v request=%#v err=%v", result, repository.request, err)
	}
	encoded, _ := json.Marshal(repository.request)
	if strings.Contains(string(encoded), command.IdempotencyKey) {
		t.Fatalf("raw idempotency key reached repository: %s", encoded)
	}
	changed := command
	changed.AmountMicroUSD++
	if buildRequest(changed).IdempotencyDigest != request.IdempotencyDigest || buildRequest(changed).RequestFingerprint == request.RequestFingerprint {
		t.Fatal("idempotency digest and request fingerprint are not independently bound")
	}
}

func TestServiceRejectsInvalidCommandsAndUnsafeRepositoryResults(t *testing.T) {
	valid := Command{SubjectID: testSubjectID, Kind: EventDebit, AmountMicroUSD: 1, ExternalReference: "debit_1", IdempotencyKey: "idem_1"}
	invalid := []Command{
		{},
		{SubjectID: testSubjectID, Kind: EventDebit, AmountMicroUSD: 0, ExternalReference: "debit_1", IdempotencyKey: "idem_1"},
		{SubjectID: testSubjectID, Kind: "refund", AmountMicroUSD: 1, ExternalReference: "debit_1", IdempotencyKey: "idem_1"},
		{SubjectID: testSubjectID, Kind: EventDebit, AmountMicroUSD: 1, ExternalReference: " bad ", IdempotencyKey: "idem_1"},
	}
	for index, command := range invalid {
		service, _ := NewService(&repositoryStub{})
		if _, err := service.Apply(context.Background(), command); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("invalid command %d err=%v", index, err)
		}
	}
	unsafe := &repositoryStub{result: Result{Event: Event{ID: 1, SubjectID: testSubjectID, Kind: EventDebit, AmountMicroUSD: 1, ExternalReference: "other", CreatedAt: time.Now().UTC()}}}
	service, _ := NewService(unsafe)
	if _, err := service.Apply(context.Background(), valid); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("unsafe repository result err=%v", err)
	}
	negative := &repositoryStub{balance: -1}
	service, _ = NewService(negative)
	if _, err := service.Balance(context.Background(), testSubjectID); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("negative balance err=%v", err)
	}
	private := &repositoryStub{err: errors.New("postgres://secret")}
	service, _ = NewService(private)
	if _, err := service.Apply(context.Background(), valid); !errors.Is(err, ErrUnavailable) || strings.Contains(err.Error(), "secret") {
		t.Fatalf("private repository error=%v", err)
	}
}

func TestServiceRejectsNilConfiguration(t *testing.T) {
	if service, err := NewService(nil); service != nil || !errors.Is(err, ErrInvalidConfiguration) {
		t.Fatalf("service=%#v err=%v", service, err)
	}
	var service *Service
	if _, err := service.Balance(context.Background(), testSubjectID); !errors.Is(err, ErrInvalidConfiguration) {
		t.Fatalf("nil service err=%v", err)
	}
}

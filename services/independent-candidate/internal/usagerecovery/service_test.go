package usagerecovery

import (
	"context"
	"errors"
	"reflect"
	"strings"
	"testing"
	"time"
)

type repositoryStub struct {
	decision Decision
	err      error
	calls    int
	command  Command
	at       time.Time
}

func (repository *repositoryStub) Resolve(_ context.Context, command Command, at time.Time) (Decision, error) {
	repository.calls++
	repository.command, repository.at = command, at
	return repository.decision, repository.err
}

func TestServiceValidatesTrustedDecisionBeforeRepository(t *testing.T) {
	repository := &repositoryStub{}
	service, err := NewService(repository, func() time.Time { return time.Unix(1_800_000_000, 0).UTC() })
	if err != nil {
		t.Fatal(err)
	}
	for _, command := range []Command{
		{},
		{DecisionID: "decision_1", RequestID: "request_1", AttemptID: "attempt_1", OperatorID: "operator_1", ReasonCode: "verified_no_usage", Kind: DecisionRelease, Settlement: &Settlement{}},
		{DecisionID: "decision_1", RequestID: "request_1", AttemptID: "attempt_1", OperatorID: "operator_1", ReasonCode: "provider_receipt", Kind: DecisionSettle},
		{DecisionID: "decision_1", RequestID: "request_1", AttemptID: "attempt_1", OperatorID: "operator_1", ReasonCode: "provider_receipt", Kind: DecisionSettle, Settlement: &Settlement{ReceiptID: "receipt_1", InputTokens: -1}},
	} {
		if _, err := service.Resolve(context.Background(), command); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("command=%#v err=%v", command, err)
		}
	}
	if repository.calls != 0 {
		t.Fatalf("repository calls=%d", repository.calls)
	}
}

func TestServicePassesOneValidatedDecisionWithTrustedTime(t *testing.T) {
	now := time.Unix(1_800_000_000, 0).UTC()
	command := Command{DecisionID: "decision_1", RequestID: "request_1", AttemptID: "attempt_1", OperatorID: "operator_1", ReasonCode: "provider_receipt", Kind: DecisionSettle,
		Settlement: &Settlement{ReceiptID: "receipt_1", ProviderRequestID: "provider_request_1", InputTokens: 2, OutputTokens: 3, ActualMicroUSD: 400}}
	want := Decision{Command: command, DecidedAt: now}
	repository := &repositoryStub{decision: want}
	service, err := NewService(repository, func() time.Time { return now })
	if err != nil {
		t.Fatal(err)
	}
	got, err := service.Resolve(context.Background(), command)
	if err != nil || !reflect.DeepEqual(got, want) || repository.calls != 1 || !reflect.DeepEqual(repository.command, command) || !repository.at.Equal(now) {
		t.Fatalf("decision=%#v calls=%d command=%#v at=%v err=%v", got, repository.calls, repository.command, repository.at, err)
	}
}

func TestServiceRedactsUnexpectedRepositoryFailure(t *testing.T) {
	repository := &repositoryStub{err: errors.New("postgres://operator:secret@private")}
	service, err := NewService(repository, func() time.Time { return time.Unix(1_800_000_000, 0).UTC() })
	if err != nil {
		t.Fatal(err)
	}
	_, err = service.Resolve(context.Background(), Command{
		DecisionID: "decision_1", RequestID: "request_1", AttemptID: "attempt_1", OperatorID: "operator_1", ReasonCode: "verified_no_usage", Kind: DecisionRelease,
	})
	if !errors.Is(err, ErrUnavailable) || strings.Contains(err.Error(), "secret") || repository.calls != 1 {
		t.Fatalf("calls=%d err=%v", repository.calls, err)
	}
}

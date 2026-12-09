package identity

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"strings"
	"testing"
	"time"
)

type recoveryExchangeRepositoryStub struct {
	subjectID SubjectID
	wantToken string
	err       error
	calls     int
}

func (repository *recoveryExchangeRepositoryStub) ExchangeRecoveryForSession(_ context.Context, digest [sha256.Size]byte, candidate RecoverySessionCandidate, now time.Time) (Session, error) {
	repository.calls++
	if repository.err != nil {
		return Session{}, repository.err
	}
	if digest != sha256.Sum256([]byte(repository.wantToken)) {
		return Session{}, errors.New("unexpected digest")
	}
	return candidate.SessionFor(repository.subjectID), nil
}

func TestRecoveryExchangeDerivesSubjectFromConsumedCredentialAndReturnsNewSessionSecret(t *testing.T) {
	now := time.Date(2026, 9, 22, 10, 0, 0, 0, time.UTC)
	token := recoveryTokenPrefix + strings.Repeat("A", 43)
	subjectID := SubjectID("sub_0123456789abcdef0123456789abcdef")
	repository := &recoveryExchangeRepositoryStub{subjectID: subjectID, wantToken: token}
	service, err := newRecoveryExchangeService(repository, func() time.Time { return now }, bytes.NewReader(bytes.Repeat([]byte{0x31}, 64)))
	if err != nil {
		t.Fatal(err)
	}

	created, err := service.Exchange(context.Background(), token, now.Add(30*24*time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	if created.Session.SubjectID != subjectID || created.Session.Status != SessionActive || created.Session.RevokedAt != nil {
		t.Fatalf("created session = %#v", created.Session)
	}
	if created.Plaintext == "" || created.Session.TokenDigest != sha256.Sum256([]byte(created.Plaintext)) {
		t.Fatal("new session plaintext and digest are inconsistent")
	}
}

func TestRecoveryExchangeRejectsEveryInvalidCredentialWithoutCallingPersistence(t *testing.T) {
	repository := &recoveryExchangeRepositoryStub{}
	service, _ := newRecoveryExchangeService(repository, time.Now, bytes.NewReader(make([]byte, 64)))
	for _, token := range []string{"", recoveryTokenPrefix, recoveryTokenPrefix + strings.Repeat("!", 43), recoveryTokenPrefix + strings.Repeat("A", 42)} {
		if _, err := service.Exchange(context.Background(), token, time.Now().Add(time.Hour)); !errors.Is(err, ErrUnauthorized) {
			t.Fatalf("token %q error = %v", token, err)
		}
	}
	if repository.calls != 0 {
		t.Fatalf("repository calls = %d", repository.calls)
	}
}

func TestRecoveryExchangeMapsCredentialAbsenceUniformlyAndDoesNotReturnSession(t *testing.T) {
	now := time.Date(2026, 9, 22, 10, 0, 0, 0, time.UTC)
	token := recoveryTokenPrefix + strings.Repeat("B", 43)
	for _, repositoryError := range []error{ErrRepositoryNotFound, errors.New("persistence failure")} {
		repository := &recoveryExchangeRepositoryStub{wantToken: token, err: repositoryError}
		service, _ := newRecoveryExchangeService(repository, func() time.Time { return now }, bytes.NewReader(make([]byte, 64)))
		created, err := service.Exchange(context.Background(), token, now.Add(time.Hour))
		if errors.Is(repositoryError, ErrRepositoryNotFound) && !errors.Is(err, ErrUnauthorized) {
			t.Fatalf("absence error = %v", err)
		}
		if !errors.Is(repositoryError, ErrRepositoryNotFound) && !errors.Is(err, ErrServiceUnavailable) {
			t.Fatalf("failure error = %v", err)
		}
		if created != (CreatedSession{}) {
			t.Fatalf("failure returned session %#v", created)
		}
	}
}

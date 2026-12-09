package identity

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"
)

type recoveryRepositoryStub struct {
	created    RecoveryCredential
	createErr  error
	consumed   RecoveryCredential
	consumeErr error
	digest     [sha256.Size]byte
	consumedAt time.Time
}

func (repository *recoveryRepositoryStub) CreateRecoveryCredential(_ context.Context, credential RecoveryCredential) error {
	repository.created = credential
	return repository.createErr
}

func (repository *recoveryRepositoryStub) ConsumeRecoveryCredential(_ context.Context, digest [sha256.Size]byte, now time.Time) (RecoveryCredential, error) {
	repository.digest = digest
	repository.consumedAt = now
	return repository.consumed, repository.consumeErr
}

func TestRecoveryIssueReturnsPlaintextOnceAndPersistsOnlyDigest(t *testing.T) {
	now := time.Date(2026, 9, 22, 13, 0, 0, 123456789, time.UTC)
	repository := &recoveryRepositoryStub{}
	service, err := newRecoveryService(repository, func() time.Time { return now }, bytes.NewReader(bytes.Repeat([]byte{0x4a}, recoveryTokenBytes)))
	if err != nil {
		t.Fatal(err)
	}
	subjectID := testSubject(t, 0x52)
	issued, err := service.Issue(context.Background(), subjectID, 15*time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(issued.Plaintext, recoveryTokenPrefix) || len(issued.Plaintext) != len(recoveryTokenPrefix)+43 {
		t.Fatalf("unexpected plaintext format: %q", issued.Plaintext)
	}
	wantNow := now.Truncate(time.Microsecond)
	if issued.Credential != repository.created || issued.Credential.SubjectID != subjectID || issued.Credential.Status != RecoveryCredentialAvailable || !issued.Credential.CreatedAt.Equal(wantNow) || !issued.Credential.ExpiresAt.Equal(wantNow.Add(15*time.Minute)) {
		t.Fatalf("persisted credential = %#v", repository.created)
	}
	wantDigest := sha256.Sum256([]byte(issued.Plaintext))
	if issued.Credential.TokenDigest != wantDigest || issued.Credential.Prefix != issued.Plaintext[:recoveryTokenPrefixSize] {
		t.Fatal("credential did not preserve the expected digest and safe prefix")
	}
	persisted, err := json.Marshal(repository.created)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(persisted, []byte(issued.Plaintext)) || bytes.Contains(persisted, []byte("Plaintext")) {
		t.Fatal("persistence form contains reusable plaintext")
	}
}

func TestRecoveryIssueEnforcesShortTTLAndStableRepositoryErrors(t *testing.T) {
	now := time.Date(2026, 9, 22, 13, 0, 0, 0, time.UTC)
	subjectID := testSubject(t, 0x53)
	for _, ttl := range []time.Duration{minimumRecoveryTTL - time.Nanosecond, maximumRecoveryTTL + time.Nanosecond} {
		service, _ := newRecoveryService(&recoveryRepositoryStub{}, func() time.Time { return now }, bytes.NewReader(make([]byte, recoveryTokenBytes)))
		if _, err := service.Issue(context.Background(), subjectID, ttl); !errors.Is(err, ErrInvalid) {
			t.Fatalf("ttl %s error = %v", ttl, err)
		}
	}
	for _, test := range []struct {
		repositoryError error
		want            error
	}{
		{ErrRepositoryNotFound, ErrUnauthorized},
		{errors.New("postgres://private:password@host/db"), ErrServiceUnavailable},
	} {
		service, _ := newRecoveryService(&recoveryRepositoryStub{createErr: test.repositoryError}, func() time.Time { return now }, bytes.NewReader(make([]byte, recoveryTokenBytes)))
		_, err := service.Issue(context.Background(), subjectID, minimumRecoveryTTL)
		if !errors.Is(err, test.want) || strings.Contains(err.Error(), "password") {
			t.Fatalf("error = %v, want stable %v", err, test.want)
		}
	}
}

func TestRecoveryConsumeHashesTokenAndReturnsOnlySubject(t *testing.T) {
	now := time.Date(2026, 9, 22, 13, 0, 0, 0, time.UTC)
	subjectID := testSubject(t, 0x54)
	plaintext := recoveryTokenPrefix + strings.Repeat("A", 43)
	digest := sha256.Sum256([]byte(plaintext))
	consumedAt := now
	repository := &recoveryRepositoryStub{consumed: RecoveryCredential{
		SubjectID: subjectID, Prefix: plaintext[:recoveryTokenPrefixSize], TokenDigest: digest,
		Status: RecoveryCredentialConsumed, CreatedAt: now.Add(-time.Minute), ExpiresAt: now.Add(time.Minute), ConsumedAt: &consumedAt,
	}}
	service, _ := newRecoveryService(repository, func() time.Time { return now }, bytes.NewReader(make([]byte, recoveryTokenBytes)))
	got, err := service.Consume(context.Background(), plaintext)
	if err != nil || got != subjectID {
		t.Fatalf("consume = %q, %v", got, err)
	}
	if repository.digest != digest || !repository.consumedAt.Equal(now) {
		t.Fatal("consume did not pass the expected digest and timestamp")
	}
}

func TestRecoveryConsumeDenialsAreIndistinguishableAndMalformedRowsFailClosed(t *testing.T) {
	now := time.Date(2026, 9, 22, 13, 0, 0, 0, time.UTC)
	valid := recoveryTokenPrefix + strings.Repeat("B", 43)
	for _, plaintext := range []string{"", "wrr_rec_short", " wrr_rec_" + strings.Repeat("B", 43), strings.Repeat("!", 51)} {
		service, _ := newRecoveryService(&recoveryRepositoryStub{}, func() time.Time { return now }, bytes.NewReader(make([]byte, recoveryTokenBytes)))
		if _, err := service.Consume(context.Background(), plaintext); err != ErrUnauthorized || err.Error() != "unauthorized" {
			t.Fatalf("malformed token error = %v", err)
		}
	}
	for _, repositoryError := range []error{ErrRepositoryNotFound, errors.New("missing"), errors.New("expired"), errors.New("consumed"), errors.New("disabled")} {
		service, _ := newRecoveryService(&recoveryRepositoryStub{consumeErr: repositoryError}, func() time.Time { return now }, bytes.NewReader(make([]byte, recoveryTokenBytes)))
		_, err := service.Consume(context.Background(), valid)
		want := ErrServiceUnavailable
		if errors.Is(repositoryError, ErrRepositoryNotFound) {
			want = ErrUnauthorized
		}
		if !errors.Is(err, want) {
			t.Fatalf("repository error %v mapped to %v, want %v", repositoryError, err, want)
		}
	}
	service, _ := newRecoveryService(&recoveryRepositoryStub{consumed: RecoveryCredential{}}, func() time.Time { return now }, bytes.NewReader(make([]byte, recoveryTokenBytes)))
	if _, err := service.Consume(context.Background(), valid); !errors.Is(err, ErrServiceUnavailable) {
		t.Fatalf("malformed repository row error = %v", err)
	}
}

func TestRecoveryServiceRequiresDependencies(t *testing.T) {
	if _, err := NewRecoveryService(nil); !errors.Is(err, ErrInvalid) {
		t.Fatalf("nil repository error = %v", err)
	}
}

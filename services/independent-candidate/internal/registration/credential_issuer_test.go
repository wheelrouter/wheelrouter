package registration

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"strings"
	"testing"
	"time"
)

type credentialRepositoryStub struct {
	record CredentialRecord
	err    error
	calls  int
}

func (repository *credentialRepositoryStub) CreateCredential(_ context.Context, record CredentialRecord) error {
	repository.calls++
	repository.record = record
	return repository.err
}

func TestCredentialIssuerPersistsOnlyDigestAndReturnsPlaintextOnce(t *testing.T) {
	repository := &credentialRepositoryStub{}
	now := time.Date(2026, 9, 22, 6, 7, 8, 123456789, time.FixedZone("test", 8*60*60))
	issuer, err := newCredentialIssuer(repository, func() time.Time { return now }, bytes.NewReader(bytes.Repeat([]byte{0x31}, credentialEntropyBytes)))
	if err != nil {
		t.Fatalf("construct issuer: %v", err)
	}
	issued, err := issuer.Issue(context.Background(), time.Hour)
	if err != nil {
		t.Fatalf("issue credential: %v", err)
	}
	if repository.calls != 1 || issued.Plaintext == "" || !strings.HasPrefix(issued.Plaintext, registrationCredentialPrefix) {
		t.Fatalf("unexpected issue result: calls=%d plaintext=%q", repository.calls, issued.Plaintext)
	}
	wantDigest := sha256.Sum256([]byte(issued.Plaintext))
	if repository.record.Digest != wantDigest {
		t.Fatal("repository did not receive the credential digest")
	}
	wantCreatedAt := now.UTC().Truncate(time.Microsecond)
	if !repository.record.CreatedAt.Equal(wantCreatedAt) || !repository.record.ExpiresAt.Equal(wantCreatedAt.Add(time.Hour)) || !issued.ExpiresAt.Equal(repository.record.ExpiresAt) {
		t.Fatalf("unexpected credential times: %#v %#v", repository.record, issued)
	}
}

func TestCredentialIssuerRejectsUnsafeTTLBeforeEntropyOrPersistence(t *testing.T) {
	for _, ttl := range []time.Duration{0, minimumCredentialTTL - time.Nanosecond, maximumCredentialTTL + time.Nanosecond} {
		repository := &credentialRepositoryStub{}
		issuer, err := newCredentialIssuer(repository, time.Now, bytes.NewReader(nil))
		if err != nil {
			t.Fatalf("construct issuer: %v", err)
		}
		if _, err := issuer.Issue(context.Background(), ttl); !errors.Is(err, ErrInvalid) {
			t.Fatalf("ttl %v error=%v, want invalid", ttl, err)
		}
		if repository.calls != 0 {
			t.Fatal("invalid ttl reached persistence")
		}
	}
}

func TestCredentialIssuerCollapsesEntropyAndRepositoryFailures(t *testing.T) {
	cases := []struct {
		name       string
		repository *credentialRepositoryStub
		entropy    *bytes.Reader
	}{
		{name: "entropy", repository: &credentialRepositoryStub{}, entropy: bytes.NewReader(nil)},
		{name: "repository", repository: &credentialRepositoryStub{err: errors.New("postgresql://secret@host/database")}, entropy: bytes.NewReader(bytes.Repeat([]byte{0x42}, credentialEntropyBytes))},
	}
	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			issuer, err := newCredentialIssuer(test.repository, time.Now, test.entropy)
			if err != nil {
				t.Fatalf("construct issuer: %v", err)
			}
			if _, err := issuer.Issue(context.Background(), time.Hour); !errors.Is(err, ErrUnavailable) || strings.Contains(err.Error(), "secret") {
				t.Fatalf("issue error=%v, want redacted unavailable", err)
			}
		})
	}
}

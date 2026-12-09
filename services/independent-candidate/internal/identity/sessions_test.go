package identity

import (
	"bytes"
	"testing"
	"time"
)

func TestSessionDomainCreatesOpaqueCredentialAndAuthenticatesExactToken(t *testing.T) {
	owner := testSubject(t, 0xa1)
	entropy := append(bytes.Repeat([]byte{0x41}, idEntropyBytes), bytes.Repeat([]byte{0x52}, sessionTokenBytes)...)
	created, err := createSession(owner, testNow, testNow.Add(time.Hour), bytes.NewReader(entropy))
	if err != nil {
		t.Fatal(err)
	}
	if created.Session.ID != "ses_41414141414141414141414141414141" || created.Session.Prefix != "wrs_ses_41414141" {
		t.Fatalf("unexpected opaque identifiers: %#v", created.Session)
	}
	if err := AuthenticateSession(created.Session, created.Plaintext, testNow); err != nil {
		t.Fatalf("authenticate exact token: %v", err)
	}
	if err := AuthenticateSession(created.Session, created.Plaintext+"x", testNow); err != ErrUnauthorized {
		t.Fatalf("wrong token error = %v", err)
	}
	if err := AuthenticateSession(created.Session, created.Plaintext, created.Session.ExpiresAt); err != ErrUnauthorized {
		t.Fatalf("expiration boundary error = %v", err)
	}
}

func TestSessionDomainRejectsInvalidCreationAndStoredLifecycle(t *testing.T) {
	owner := testSubject(t, 0xa2)
	validEntropy := func() *bytes.Reader {
		return bytes.NewReader(append(bytes.Repeat([]byte{0x41}, idEntropyBytes), bytes.Repeat([]byte{0x52}, sessionTokenBytes)...))
	}
	for _, test := range []struct {
		subject   SubjectID
		now       time.Time
		expiresAt time.Time
	}{
		{"", testNow, testNow.Add(time.Hour)},
		{owner, time.Time{}, testNow.Add(time.Hour)},
		{owner, testNow, testNow},
		{owner, testNow, testNow.Add(-time.Second)},
	} {
		if _, err := createSession(test.subject, test.now, test.expiresAt, validEntropy()); err != ErrInvalid {
			t.Fatalf("invalid creation error = %v", err)
		}
	}
	created, err := createSession(owner, testNow, testNow.Add(time.Hour), validEntropy())
	if err != nil {
		t.Fatal(err)
	}
	revokedAt := testNow.Add(time.Minute)
	created.Session.Status = SessionRevoked
	created.Session.RevokedAt = &revokedAt
	if err := AuthenticateSession(created.Session, created.Plaintext, testNow); err != ErrUnauthorized {
		t.Fatalf("revoked authentication error = %v", err)
	}
}

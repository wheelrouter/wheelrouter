package identity

import (
	"crypto/sha256"
	"encoding/base64"
	"io"
	"strings"
	"time"
)

const (
	recoveryTokenPrefix     = "wrr_rec_"
	recoveryTokenPrefixSize = 16
	recoveryTokenBytes      = 32
	minimumRecoveryTTL      = 5 * time.Minute
	maximumRecoveryTTL      = time.Hour
)

type RecoveryCredentialStatus string

const (
	RecoveryCredentialAvailable RecoveryCredentialStatus = "available"
	RecoveryCredentialConsumed  RecoveryCredentialStatus = "consumed"
)

// RecoveryCredential is safe to persist. The reusable plaintext token is
// deliberately absent and TokenDigest is one-way credential material.
type RecoveryCredential struct {
	SubjectID   SubjectID
	Prefix      string
	TokenDigest [sha256.Size]byte
	Status      RecoveryCredentialStatus
	CreatedAt   time.Time
	ExpiresAt   time.Time
	ConsumedAt  *time.Time
}

// IssuedRecoveryCredential carries plaintext exactly once to a trusted
// delivery boundary. This package deliberately does not send email or SMS.
type IssuedRecoveryCredential struct {
	Credential RecoveryCredential
	Plaintext  string
}

func createRecoveryCredential(subjectID SubjectID, now, expiresAt time.Time, entropy io.Reader) (IssuedRecoveryCredential, error) {
	if _, err := ParseSubjectID(string(subjectID)); err != nil || now.IsZero() || expiresAt.IsZero() || !expiresAt.After(now) || entropy == nil {
		return IssuedRecoveryCredential{}, ErrInvalid
	}
	secret := make([]byte, recoveryTokenBytes)
	if _, err := io.ReadFull(entropy, secret); err != nil {
		return IssuedRecoveryCredential{}, ErrInvalid
	}
	plaintext := recoveryTokenPrefix + base64.RawURLEncoding.EncodeToString(secret)
	digest := sha256.Sum256([]byte(plaintext))
	return IssuedRecoveryCredential{
		Credential: RecoveryCredential{
			SubjectID: subjectID, Prefix: plaintext[:recoveryTokenPrefixSize], TokenDigest: digest,
			Status: RecoveryCredentialAvailable, CreatedAt: now.UTC(), ExpiresAt: expiresAt.UTC(),
		},
		Plaintext: plaintext,
	}, nil
}

func validStoredRecoveryCredential(credential RecoveryCredential) bool {
	if _, err := ParseSubjectID(string(credential.SubjectID)); err != nil {
		return false
	}
	if len(credential.Prefix) != recoveryTokenPrefixSize || !strings.HasPrefix(credential.Prefix, recoveryTokenPrefix) || credential.TokenDigest == ([sha256.Size]byte{}) {
		return false
	}
	if credential.CreatedAt.IsZero() || credential.ExpiresAt.IsZero() || !credential.ExpiresAt.After(credential.CreatedAt) {
		return false
	}
	switch credential.Status {
	case RecoveryCredentialAvailable:
		return credential.ConsumedAt == nil
	case RecoveryCredentialConsumed:
		return credential.ConsumedAt != nil && !credential.ConsumedAt.Before(credential.CreatedAt)
	default:
		return false
	}
}

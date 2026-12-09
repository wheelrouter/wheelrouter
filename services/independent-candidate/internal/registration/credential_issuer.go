package registration

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"io"
	"time"
)

const (
	registrationCredentialPrefix = "wrr_reg_"
	credentialEntropyBytes       = 32
	minimumCredentialTTL         = 5 * time.Minute
	maximumCredentialTTL         = 7 * 24 * time.Hour
)

// CredentialRecord is safe for persistence. The reusable plaintext
// credential is deliberately absent.
type CredentialRecord struct {
	Digest    [sha256.Size]byte
	CreatedAt time.Time
	ExpiresAt time.Time
}

type CredentialProvisioningRepository interface {
	CreateCredential(context.Context, CredentialRecord) error
}

// IssuedCredential is returned exactly once to the trusted provisioning
// caller. It must not be logged or persisted.
type IssuedCredential struct {
	Plaintext string
	ExpiresAt time.Time
}

type CredentialIssuer struct {
	repository CredentialProvisioningRepository
	now        clock
	entropy    io.Reader
}

func NewCredentialIssuer(repository CredentialProvisioningRepository) (*CredentialIssuer, error) {
	return newCredentialIssuer(repository, time.Now, rand.Reader)
}

func newCredentialIssuer(repository CredentialProvisioningRepository, now clock, entropy io.Reader) (*CredentialIssuer, error) {
	if repository == nil || now == nil || entropy == nil {
		return nil, ErrInvalid
	}
	return &CredentialIssuer{repository: repository, now: now, entropy: entropy}, nil
}

func (issuer *CredentialIssuer) Issue(ctx context.Context, ttl time.Duration) (IssuedCredential, error) {
	if ttl < minimumCredentialTTL || ttl > maximumCredentialTTL {
		return IssuedCredential{}, ErrInvalid
	}
	createdAt := issuer.now().UTC().Truncate(time.Microsecond)
	if createdAt.IsZero() {
		return IssuedCredential{}, ErrUnavailable
	}
	entropy := make([]byte, credentialEntropyBytes)
	if _, err := io.ReadFull(issuer.entropy, entropy); err != nil {
		return IssuedCredential{}, ErrUnavailable
	}
	plaintext := registrationCredentialPrefix + base64.RawURLEncoding.EncodeToString(entropy)
	digest := sha256.Sum256([]byte(plaintext))
	expiresAt := createdAt.Add(ttl)
	if err := issuer.repository.CreateCredential(ctx, CredentialRecord{
		Digest: digest, CreatedAt: createdAt, ExpiresAt: expiresAt,
	}); err != nil {
		return IssuedCredential{}, ErrUnavailable
	}
	return IssuedCredential{Plaintext: plaintext, ExpiresAt: expiresAt}, nil
}

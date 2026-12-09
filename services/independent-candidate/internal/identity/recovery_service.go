package identity

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"io"
	"strings"
	"time"
)

// RecoveryCredentialRepository owns the two atomic persistence transitions.
// Create must reject a missing or disabled subject. Consume must transition
// exactly one available, unexpired credential whose subject is still active;
// missing, expired, consumed, and disabled-subject credentials are all absent.
type RecoveryCredentialRepository interface {
	CreateRecoveryCredential(context.Context, RecoveryCredential) error
	ConsumeRecoveryCredential(context.Context, [sha256.Size]byte, time.Time) (RecoveryCredential, error)
}

type RecoveryService struct {
	repository RecoveryCredentialRepository
	now        clock
	entropy    io.Reader
}

func NewRecoveryService(repository RecoveryCredentialRepository) (*RecoveryService, error) {
	return newRecoveryService(repository, time.Now, rand.Reader)
}

func newRecoveryService(repository RecoveryCredentialRepository, now clock, entropy io.Reader) (*RecoveryService, error) {
	if repository == nil || now == nil || entropy == nil {
		return nil, ErrInvalid
	}
	return &RecoveryService{repository: repository, now: now, entropy: entropy}, nil
}

// Issue returns a high-entropy plaintext token once. Delivery is intentionally
// outside this module and only the digest-bearing Credential is persisted.
func (service *RecoveryService) Issue(ctx context.Context, subjectID SubjectID, ttl time.Duration) (IssuedRecoveryCredential, error) {
	if ttl < minimumRecoveryTTL || ttl > maximumRecoveryTTL {
		return IssuedRecoveryCredential{}, ErrInvalid
	}
	now := service.now().UTC().Truncate(time.Microsecond)
	if now.IsZero() {
		return IssuedRecoveryCredential{}, ErrServiceUnavailable
	}
	issued, err := createRecoveryCredential(subjectID, now, now.Add(ttl), service.entropy)
	if err != nil {
		return IssuedRecoveryCredential{}, err
	}
	if err := service.repository.CreateRecoveryCredential(ctx, issued.Credential); err != nil {
		return IssuedRecoveryCredential{}, mapRecoveryRepositoryError(err)
	}
	return issued, nil
}

// Consume atomically redeems a one-time token and returns only the recovered
// subject identity. Every credential denial is deliberately indistinguishable.
func (service *RecoveryService) Consume(ctx context.Context, plaintext string) (SubjectID, error) {
	if !validRecoveryPlaintext(plaintext) {
		return "", ErrUnauthorized
	}
	now := service.now().UTC().Truncate(time.Microsecond)
	if now.IsZero() {
		return "", ErrServiceUnavailable
	}
	digest := sha256.Sum256([]byte(plaintext))
	credential, err := service.repository.ConsumeRecoveryCredential(ctx, digest, now)
	if err != nil {
		return "", mapRecoveryRepositoryError(err)
	}
	if !validStoredRecoveryCredential(credential) || credential.TokenDigest != digest || credential.Status != RecoveryCredentialConsumed || credential.ConsumedAt == nil || !credential.ConsumedAt.Equal(now) {
		return "", ErrServiceUnavailable
	}
	return credential.SubjectID, nil
}

func validRecoveryPlaintext(value string) bool {
	if !strings.HasPrefix(value, recoveryTokenPrefix) || len(value) != len(recoveryTokenPrefix)+base64RawURLSize(recoveryTokenBytes) {
		return false
	}
	for _, character := range value {
		if (character < 'A' || character > 'Z') && (character < 'a' || character > 'z') && (character < '0' || character > '9') && character != '-' && character != '_' {
			return false
		}
	}
	return true
}

// ValidateRecoveryToken performs syntax-only validation without resolving an
// account. It deliberately returns the same denial used for absent, expired,
// consumed, and disabled-subject credentials.
func ValidateRecoveryToken(value string) error {
	if !validRecoveryPlaintext(value) {
		return ErrUnauthorized
	}
	return nil
}

func base64RawURLSize(bytes int) int { return (bytes*8 + 5) / 6 }

func mapRecoveryRepositoryError(err error) error {
	if errors.Is(err, ErrRepositoryNotFound) {
		return ErrUnauthorized
	}
	return ErrServiceUnavailable
}

package identity

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"io"
	"time"
)

// RecoverySessionCandidate is generated before persistence but deliberately
// has no SubjectID. Only the atomically consumed recovery credential may
// supply the subject that owns the replacement browser session.
type RecoverySessionCandidate struct {
	ID          SessionID
	Prefix      string
	TokenDigest [sha256.Size]byte
	CreatedAt   time.Time
	ExpiresAt   time.Time
}

func (candidate RecoverySessionCandidate) SessionFor(subjectID SubjectID) Session {
	return Session{ID: candidate.ID, SubjectID: subjectID, Prefix: candidate.Prefix, TokenDigest: candidate.TokenDigest, Status: SessionActive, CreatedAt: candidate.CreatedAt, ExpiresAt: candidate.ExpiresAt}
}

// RecoveryExchangeRepository owns the single atomic transition that consumes
// a recovery credential, revokes every old browser session for its subject,
// and inserts the replacement session. Implementations must roll all three
// changes back if any step fails.
type RecoveryExchangeRepository interface {
	ExchangeRecoveryForSession(context.Context, [sha256.Size]byte, RecoverySessionCandidate, time.Time) (Session, error)
}

type RecoveryExchangeService struct {
	repository RecoveryExchangeRepository
	now        clock
	entropy    io.Reader
}

func NewRecoveryExchangeService(repository RecoveryExchangeRepository) (*RecoveryExchangeService, error) {
	return newRecoveryExchangeService(repository, time.Now, rand.Reader)
}

func newRecoveryExchangeService(repository RecoveryExchangeRepository, now clock, entropy io.Reader) (*RecoveryExchangeService, error) {
	if repository == nil || now == nil || entropy == nil {
		return nil, ErrInvalid
	}
	return &RecoveryExchangeService{repository: repository, now: now, entropy: entropy}, nil
}

func (service *RecoveryExchangeService) Exchange(ctx context.Context, plaintext string, expiresAt time.Time) (CreatedSession, error) {
	if !validRecoveryPlaintext(plaintext) {
		return CreatedSession{}, ErrUnauthorized
	}
	now := service.now().UTC().Truncate(time.Microsecond)
	if now.IsZero() || expiresAt.IsZero() || !expiresAt.After(now) {
		return CreatedSession{}, ErrServiceUnavailable
	}
	candidate, sessionPlaintext, err := createRecoverySessionCandidate(now, expiresAt.UTC(), service.entropy)
	if err != nil {
		return CreatedSession{}, ErrServiceUnavailable
	}
	session, err := service.repository.ExchangeRecoveryForSession(ctx, sha256.Sum256([]byte(plaintext)), candidate, now)
	if err != nil {
		if errors.Is(err, ErrRepositoryNotFound) {
			return CreatedSession{}, ErrUnauthorized
		}
		return CreatedSession{}, ErrServiceUnavailable
	}
	if !validStoredSession(session) || session.ID != candidate.ID || session.Prefix != candidate.Prefix || session.TokenDigest != candidate.TokenDigest || !session.CreatedAt.Equal(candidate.CreatedAt) || !session.ExpiresAt.Equal(candidate.ExpiresAt) || session.Status != SessionActive || session.RevokedAt != nil {
		return CreatedSession{}, ErrServiceUnavailable
	}
	presentedDigest := sha256.Sum256([]byte(sessionPlaintext))
	if subtle.ConstantTimeCompare(session.TokenDigest[:], presentedDigest[:]) != 1 {
		return CreatedSession{}, ErrServiceUnavailable
	}
	return CreatedSession{Session: session, Plaintext: sessionPlaintext}, nil
}

func createRecoverySessionCandidate(now, expiresAt time.Time, entropy io.Reader) (RecoverySessionCandidate, string, error) {
	id, err := newSessionID(entropy)
	if err != nil {
		return RecoverySessionCandidate{}, "", err
	}
	secret := make([]byte, sessionTokenBytes)
	if _, err := io.ReadFull(entropy, secret); err != nil {
		return RecoverySessionCandidate{}, "", err
	}
	plaintext := sessionTokenPrefix + string(id) + "_" + base64.RawURLEncoding.EncodeToString(secret)
	return RecoverySessionCandidate{ID: id, Prefix: plaintext[:sessionTokenPrefixSize], TokenDigest: sha256.Sum256([]byte(plaintext)), CreatedAt: now, ExpiresAt: expiresAt}, plaintext, nil
}

package identity

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"io"
	"time"
)

// SessionRepository is the persistence seam for browser-session lifecycle.
// Mutations must be atomic and idempotent. Revocation must retain the first
// RevokedAt value under repeats and races, while creation must enforce the
// active-session limit without a count-then-insert race.
type SessionRepository interface {
	Create(context.Context, Session) error
	FindActiveByTokenDigest(context.Context, [sha256.Size]byte, time.Time) (Session, error)
	RevokeBySubjectAndID(context.Context, SubjectID, SessionID, time.Time) (Session, error)
	RevokeAllBySubject(context.Context, SubjectID, time.Time) error
}

type SessionSummary struct {
	ID        SessionID
	SubjectID SubjectID
	Prefix    string
	Status    SessionStatus
	CreatedAt time.Time
	ExpiresAt time.Time
	RevokedAt *time.Time
}

type AuthenticatedSession struct {
	ID        SessionID
	SubjectID SubjectID
}

type SessionService struct {
	repository SessionRepository
	now        clock
	entropy    io.Reader
}

func NewSessionService(repository SessionRepository) (*SessionService, error) {
	return newSessionService(repository, time.Now, rand.Reader)
}

func newSessionService(repository SessionRepository, now clock, entropy io.Reader) (*SessionService, error) {
	if repository == nil || now == nil || entropy == nil {
		return nil, ErrInvalid
	}
	return &SessionService{repository: repository, now: now, entropy: entropy}, nil
}

func (service *SessionService) Create(ctx context.Context, subjectID SubjectID, expiresAt time.Time) (CreatedSession, error) {
	created, err := createSession(subjectID, service.now(), expiresAt, service.entropy)
	if err != nil {
		return CreatedSession{}, err
	}
	if err := service.repository.Create(ctx, created.Session); err != nil {
		if errors.Is(err, ErrSessionLimitReached) {
			return CreatedSession{}, ErrSessionLimitReached
		}
		return CreatedSession{}, mapOwnerRepositoryError(err)
	}
	return created, nil
}

func (service *SessionService) Authenticate(ctx context.Context, plaintext string) (AuthenticatedSession, error) {
	if plaintext == "" {
		return AuthenticatedSession{}, ErrUnauthorized
	}
	now := service.now()
	if now.IsZero() {
		return AuthenticatedSession{}, ErrServiceUnavailable
	}
	digest := sha256.Sum256([]byte(plaintext))
	session, err := service.repository.FindActiveByTokenDigest(ctx, digest, now.UTC())
	if err != nil {
		return AuthenticatedSession{}, mapOwnerRepositoryError(err)
	}
	if !validStoredSession(session) {
		return AuthenticatedSession{}, ErrServiceUnavailable
	}
	if AuthenticateSession(session, plaintext, now.UTC()) != nil {
		return AuthenticatedSession{}, ErrUnauthorized
	}
	return AuthenticatedSession{ID: session.ID, SubjectID: session.SubjectID}, nil
}

func (service *SessionService) Revoke(ctx context.Context, subjectID SubjectID, sessionID SessionID) (SessionSummary, error) {
	if _, err := ParseSubjectID(string(subjectID)); err != nil {
		return SessionSummary{}, ErrUnauthorized
	}
	if _, err := ParseSessionID(string(sessionID)); err != nil {
		return SessionSummary{}, ErrUnauthorized
	}
	now := service.now()
	if now.IsZero() {
		return SessionSummary{}, ErrServiceUnavailable
	}
	session, err := service.repository.RevokeBySubjectAndID(ctx, subjectID, sessionID, now.UTC())
	if err != nil {
		return SessionSummary{}, mapOwnerRepositoryError(err)
	}
	if !validStoredSession(session) || session.ID != sessionID || session.SubjectID != subjectID || session.Status != SessionRevoked || session.RevokedAt == nil {
		return SessionSummary{}, ErrServiceUnavailable
	}
	return summarizeSession(session), nil
}

func (service *SessionService) RevokeAll(ctx context.Context, subjectID SubjectID) error {
	if _, err := ParseSubjectID(string(subjectID)); err != nil {
		return ErrUnauthorized
	}
	now := service.now()
	if now.IsZero() {
		return ErrServiceUnavailable
	}
	if err := service.repository.RevokeAllBySubject(ctx, subjectID, now.UTC()); err != nil {
		return ErrServiceUnavailable
	}
	return nil
}

func summarizeSession(session Session) SessionSummary {
	summary := SessionSummary{
		ID: session.ID, SubjectID: session.SubjectID, Prefix: session.Prefix,
		Status: session.Status, CreatedAt: session.CreatedAt, ExpiresAt: session.ExpiresAt,
	}
	if session.RevokedAt != nil {
		revokedAt := *session.RevokedAt
		summary.RevokedAt = &revokedAt
	}
	return summary
}

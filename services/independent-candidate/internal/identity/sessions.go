package identity

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"io"
	"strings"
	"time"
)

// ErrSessionLimitReached is returned when an active subject already owns the
// maximum number of unexpired browser sessions.
var ErrSessionLimitReached = errors.New("active session limit reached")

const (
	sessionIDPrefix        = "ses_"
	sessionTokenPrefix     = "wrs_"
	sessionTokenPrefixSize = 16
	sessionTokenBytes      = 32
)

type SessionID string

func NewSessionID() (SessionID, error) { return newSessionID(rand.Reader) }

func ParseSessionID(value string) (SessionID, error) {
	if !validOpaqueID(value, sessionIDPrefix) {
		return "", ErrInvalid
	}
	return SessionID(value), nil
}

type SessionStatus string

const (
	SessionActive  SessionStatus = "active"
	SessionRevoked SessionStatus = "revoked"
)

// Session is safe to persist: TokenDigest is one-way credential material and
// the reusable plaintext token is intentionally absent.
type Session struct {
	ID          SessionID
	SubjectID   SubjectID
	Prefix      string
	TokenDigest [sha256.Size]byte
	Status      SessionStatus
	CreatedAt   time.Time
	ExpiresAt   time.Time
	RevokedAt   *time.Time
}

// CreatedSession carries the plaintext token exactly once at creation.
type CreatedSession struct {
	Session   Session
	Plaintext string
}

func CreateSession(subjectID SubjectID, now, expiresAt time.Time) (CreatedSession, error) {
	return createSession(subjectID, now, expiresAt, rand.Reader)
}

func createSession(subjectID SubjectID, now, expiresAt time.Time, entropy io.Reader) (CreatedSession, error) {
	if _, err := ParseSubjectID(string(subjectID)); err != nil || now.IsZero() || expiresAt.IsZero() || !expiresAt.After(now) || entropy == nil {
		return CreatedSession{}, ErrInvalid
	}
	id, err := newSessionID(entropy)
	if err != nil {
		return CreatedSession{}, ErrInvalid
	}
	secret := make([]byte, sessionTokenBytes)
	if _, err := io.ReadFull(entropy, secret); err != nil {
		return CreatedSession{}, ErrInvalid
	}
	plaintext := sessionTokenPrefix + string(id) + "_" + base64.RawURLEncoding.EncodeToString(secret)
	digest := sha256.Sum256([]byte(plaintext))
	return CreatedSession{
		Session: Session{
			ID: id, SubjectID: subjectID, Prefix: plaintext[:sessionTokenPrefixSize],
			TokenDigest: digest, Status: SessionActive, CreatedAt: now.UTC(), ExpiresAt: expiresAt.UTC(),
		},
		Plaintext: plaintext,
	}, nil
}

// AuthenticateSession applies the credential and lifecycle checks again after
// the repository's fail-closed active lookup.
func AuthenticateSession(session Session, plaintext string, now time.Time) error {
	if !validStoredSession(session) || session.Status != SessionActive || session.RevokedAt != nil || now.IsZero() || !now.Before(session.ExpiresAt) {
		return ErrUnauthorized
	}
	presented := sha256.Sum256([]byte(plaintext))
	if subtle.ConstantTimeCompare(session.TokenDigest[:], presented[:]) != 1 {
		return ErrUnauthorized
	}
	return nil
}

func newSessionID(entropy io.Reader) (SessionID, error) {
	value, err := newOpaqueID(sessionIDPrefix, entropy)
	return SessionID(value), err
}

func validStoredSession(session Session) bool {
	if _, err := ParseSessionID(string(session.ID)); err != nil {
		return false
	}
	if _, err := ParseSubjectID(string(session.SubjectID)); err != nil {
		return false
	}
	if len(session.Prefix) != sessionTokenPrefixSize || !strings.HasPrefix(session.Prefix, sessionTokenPrefix+sessionIDPrefix) || session.TokenDigest == ([sha256.Size]byte{}) {
		return false
	}
	if session.CreatedAt.IsZero() || session.ExpiresAt.IsZero() || !session.ExpiresAt.After(session.CreatedAt) {
		return false
	}
	switch session.Status {
	case SessionActive:
		return session.RevokedAt == nil
	case SessionRevoked:
		return session.RevokedAt != nil && !session.RevokedAt.Before(session.CreatedAt)
	default:
		return false
	}
}

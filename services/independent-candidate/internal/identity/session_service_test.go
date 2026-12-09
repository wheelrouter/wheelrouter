package identity

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"sync"
	"testing"
	"time"
)

type memorySessionRepository struct {
	mu         sync.Mutex
	sessions   map[SessionID]Session
	err        error
	createSeen Session
}

func newMemorySessionRepository() *memorySessionRepository {
	return &memorySessionRepository{sessions: make(map[SessionID]Session)}
}

func (repository *memorySessionRepository) Create(_ context.Context, session Session) error {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	if repository.err != nil {
		return repository.err
	}
	repository.createSeen = session
	repository.sessions[session.ID] = session
	return nil
}

func (repository *memorySessionRepository) FindActiveByTokenDigest(_ context.Context, digest [sha256.Size]byte, now time.Time) (Session, error) {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	if repository.err != nil {
		return Session{}, repository.err
	}
	for _, session := range repository.sessions {
		if session.TokenDigest == digest && session.Status == SessionActive && session.RevokedAt == nil && now.Before(session.ExpiresAt) {
			return session, nil
		}
	}
	return Session{}, ErrRepositoryNotFound
}

func (repository *memorySessionRepository) RevokeBySubjectAndID(_ context.Context, subjectID SubjectID, sessionID SessionID, now time.Time) (Session, error) {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	if repository.err != nil {
		return Session{}, repository.err
	}
	session, found := repository.sessions[sessionID]
	if !found || session.SubjectID != subjectID {
		return Session{}, ErrRepositoryNotFound
	}
	if session.Status == SessionActive {
		revokedAt := now.UTC()
		session.Status = SessionRevoked
		session.RevokedAt = &revokedAt
		repository.sessions[sessionID] = session
	}
	return session, nil
}

func (repository *memorySessionRepository) RevokeAllBySubject(_ context.Context, subjectID SubjectID, now time.Time) error {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	if repository.err != nil {
		return repository.err
	}
	for id, session := range repository.sessions {
		if session.SubjectID == subjectID && session.Status == SessionActive {
			revokedAt := now.UTC()
			session.Status = SessionRevoked
			session.RevokedAt = &revokedAt
			repository.sessions[id] = session
		}
	}
	return nil
}

func deterministicSessionService(t *testing.T, repository SessionRepository) *SessionService {
	t.Helper()
	entropy := append(bytes.Repeat([]byte{0x61}, idEntropyBytes), bytes.Repeat([]byte{0x72}, sessionTokenBytes)...)
	service, err := newSessionService(repository, func() time.Time { return testNow }, bytes.NewReader(entropy))
	if err != nil {
		t.Fatal(err)
	}
	return service
}

func TestSessionServiceCreatePersistsDigestAndReturnsPlaintextOnce(t *testing.T) {
	repository := newMemorySessionRepository()
	service := deterministicSessionService(t, repository)
	owner := testSubject(t, 0x91)
	created, err := service.Create(context.Background(), owner, testNow.Add(24*time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	if created.Plaintext == "" || !bytes.HasPrefix([]byte(created.Plaintext), []byte("wrs_ses_")) {
		t.Fatalf("unexpected plaintext format: %q", created.Plaintext)
	}
	if repository.createSeen.TokenDigest != sha256.Sum256([]byte(created.Plaintext)) || repository.createSeen.Prefix != created.Plaintext[:16] {
		t.Fatal("repository did not receive only the token digest and prefix")
	}
	if repository.createSeen.SubjectID != owner || repository.createSeen.Status != SessionActive {
		t.Fatalf("unexpected persisted session: %#v", repository.createSeen)
	}
}

func TestSessionServiceAuthenticatesOnlyActiveUnexpiredSession(t *testing.T) {
	repository := newMemorySessionRepository()
	service := deterministicSessionService(t, repository)
	owner := testSubject(t, 0x92)
	created, err := service.Create(context.Background(), owner, testNow.Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	authenticated, err := service.Authenticate(context.Background(), created.Plaintext)
	if err != nil || authenticated.ID != created.Session.ID || authenticated.SubjectID != owner {
		t.Fatalf("authenticate = %#v, %v", authenticated, err)
	}
	if _, err := service.Authenticate(context.Background(), created.Plaintext+"wrong"); err != ErrUnauthorized {
		t.Fatalf("wrong token error = %v", err)
	}
	service.now = func() time.Time { return testNow.Add(time.Hour) }
	if _, err := service.Authenticate(context.Background(), created.Plaintext); err != ErrUnauthorized {
		t.Fatalf("expired token error = %v", err)
	}
}

func TestSessionServiceSingleRevokeIsConcurrentAndIdempotent(t *testing.T) {
	repository := newMemorySessionRepository()
	service := deterministicSessionService(t, repository)
	owner := testSubject(t, 0x93)
	created, err := service.Create(context.Background(), owner, testNow.Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	const callers = 24
	results := make(chan SessionSummary, callers)
	errorsSeen := make(chan error, callers)
	var wait sync.WaitGroup
	for range callers {
		wait.Add(1)
		go func() {
			defer wait.Done()
			result, revokeErr := service.Revoke(context.Background(), owner, created.Session.ID)
			results <- result
			errorsSeen <- revokeErr
		}()
	}
	wait.Wait()
	close(results)
	close(errorsSeen)
	for err := range errorsSeen {
		if err != nil {
			t.Fatalf("revoke error = %v", err)
		}
	}
	for result := range results {
		if result.RevokedAt == nil || !result.RevokedAt.Equal(testNow) {
			t.Fatalf("first revoke timestamp changed: %#v", result)
		}
	}
	service.now = func() time.Time { return testNow.Add(time.Hour) }
	repeated, err := service.Revoke(context.Background(), owner, created.Session.ID)
	if err != nil || repeated.RevokedAt == nil || !repeated.RevokedAt.Equal(testNow) {
		t.Fatalf("repeat revoke = %#v, %v", repeated, err)
	}
	if _, err := service.Authenticate(context.Background(), created.Plaintext); err != ErrUnauthorized {
		t.Fatalf("revoked authenticate error = %v", err)
	}
}

func TestSessionServiceRevokeAllIsSubjectScopedAndPreservesEarlierRevocation(t *testing.T) {
	repository := newMemorySessionRepository()
	owner := testSubject(t, 0x94)
	other := testSubject(t, 0x95)
	first := storedTestSession(t, owner, 0x11, testNow.Add(2*time.Hour))
	second := storedTestSession(t, owner, 0x22, testNow.Add(2*time.Hour))
	foreign := storedTestSession(t, other, 0x33, testNow.Add(2*time.Hour))
	earlier := testNow.Add(-time.Minute)
	first.Status = SessionRevoked
	first.RevokedAt = &earlier
	repository.sessions[first.ID] = first
	repository.sessions[second.ID] = second
	repository.sessions[foreign.ID] = foreign
	service, err := newSessionService(repository, func() time.Time { return testNow }, bytes.NewReader(nil))
	if err != nil {
		t.Fatal(err)
	}
	if err := service.RevokeAll(context.Background(), owner); err != nil {
		t.Fatal(err)
	}
	if err := service.RevokeAll(context.Background(), owner); err != nil {
		t.Fatal(err)
	}
	if got := repository.sessions[first.ID]; got.RevokedAt == nil || !got.RevokedAt.Equal(earlier) {
		t.Fatalf("existing revoke timestamp changed: %#v", got)
	}
	if got := repository.sessions[second.ID]; got.RevokedAt == nil || !got.RevokedAt.Equal(testNow) {
		t.Fatalf("active session was not revoked: %#v", got)
	}
	if got := repository.sessions[foreign.ID]; got.Status != SessionActive || got.RevokedAt != nil {
		t.Fatalf("foreign session changed: %#v", got)
	}
}

func TestSessionServiceErrorsAreStableAndRedacted(t *testing.T) {
	repository := newMemorySessionRepository()
	service := deterministicSessionService(t, repository)
	owner := testSubject(t, 0x96)
	repository.err = errors.New("postgres://private-user:private-password@secret-host/db")
	if _, err := service.Create(context.Background(), owner, testNow.Add(time.Hour)); err != ErrServiceUnavailable {
		t.Fatalf("create error = %v", err)
	}
	if _, err := service.Authenticate(context.Background(), "opaque-token"); err != ErrServiceUnavailable {
		t.Fatalf("authenticate error = %v", err)
	}
	sessionID, _ := ParseSessionID("ses_11111111111111111111111111111111")
	if _, err := service.Revoke(context.Background(), owner, sessionID); err != ErrServiceUnavailable {
		t.Fatalf("revoke error = %v", err)
	}
	if err := service.RevokeAll(context.Background(), owner); err != ErrServiceUnavailable {
		t.Fatalf("revoke all error = %v", err)
	}
}

func TestSessionServicePreservesSessionLimitError(t *testing.T) {
	repository := newMemorySessionRepository()
	repository.err = ErrSessionLimitReached
	service := deterministicSessionService(t, repository)
	owner := testSubject(t, 0x97)
	if _, err := service.Create(context.Background(), owner, testNow.Add(time.Hour)); !errors.Is(err, ErrSessionLimitReached) {
		t.Fatalf("session limit error = %v", err)
	}
}

func storedTestSession(t *testing.T, subjectID SubjectID, fill byte, expiresAt time.Time) Session {
	t.Helper()
	id, err := ParseSessionID("ses_" + hex.EncodeToString(bytes.Repeat([]byte{fill}, idEntropyBytes)))
	if err != nil {
		t.Fatal(err)
	}
	digest := sha256.Sum256([]byte(string(id)))
	return Session{
		ID: id, SubjectID: subjectID, Prefix: "wrs_" + string(id)[:12], TokenDigest: digest,
		Status: SessionActive, CreatedAt: testNow.Add(-time.Hour), ExpiresAt: expiresAt,
	}
}

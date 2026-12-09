package registration

import (
	"context"
	"crypto/sha256"
	"errors"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/accountregistration"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

const (
	testCredential     = "invite_once_31313131313131313131313131313131"
	testIdempotencyKey = "register-8181818181818181"
)

type recordingRepository struct {
	mu      sync.Mutex
	attempt Attempt
	result  identity.SubjectSummary
	err     error
	calls   int
	replay  bool
}

func (repository *recordingRepository) FindReceipt(_ context.Context, _ RequestKey) (identity.SubjectSummary, bool, error) {
	if repository.replay || repository.err != nil {
		return repository.result, repository.replay, repository.err
	}
	return identity.SubjectSummary{}, false, nil
}

func (repository *recordingRepository) Register(_ context.Context, attempt Attempt) (identity.SubjectSummary, error) {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	repository.attempt = attempt
	repository.calls++
	return repository.result, repository.err
}

type idempotentRepository struct {
	mu       sync.Mutex
	receipts map[[sha256.Size]byte]identity.SubjectSummary
	creates  int
}

func (repository *idempotentRepository) FindReceipt(_ context.Context, key RequestKey) (identity.SubjectSummary, bool, error) {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	summary, found := repository.receipts[key.IdempotencyDigest]
	return summary, found, nil
}

func (repository *idempotentRepository) Register(_ context.Context, attempt Attempt) (identity.SubjectSummary, error) {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	if summary, ok := repository.receipts[attempt.IdempotencyDigest]; ok {
		return summary, nil
	}
	repository.creates++
	summary := identity.SubjectSummary{ID: attempt.Subject.ID, Status: attempt.Subject.Status, CreatedAt: attempt.Subject.CreatedAt}
	repository.receipts[attempt.IdempotencyDigest] = summary
	return summary, nil
}

func registrationSubject(t *testing.T, now time.Time) identity.Subject {
	t.Helper()
	id, err := identity.ParseSubjectID("sub_42424242424242424242424242424242")
	if err != nil {
		t.Fatal(err)
	}
	return identity.Subject{ID: id, Status: identity.SubjectActive, CreatedAt: now.UTC()}
}

func registrationSummary(t *testing.T, now time.Time) identity.SubjectSummary {
	subject := registrationSubject(t, now)
	return identity.SubjectSummary{ID: subject.ID, Status: subject.Status, CreatedAt: subject.CreatedAt}
}

func TestServiceHashesAllTransportAuthorityBeforePersistence(t *testing.T) {
	now := time.Date(2026, 9, 22, 8, 0, 0, 0, time.FixedZone("test", 8*60*60))
	repository := &recordingRepository{result: registrationSummary(t, now)}
	service, err := newService(repository, func() time.Time { return now }, func(value time.Time) (identity.Subject, error) {
		return registrationSubject(t, value), nil
	})
	if err != nil {
		t.Fatal(err)
	}

	actual, err := service.Register(context.Background(), accountregistration.RegistrationRequest{
		Credential: testCredential, IdempotencyKey: testIdempotencyKey,
	})
	if err != nil || actual != repository.result {
		t.Fatalf("result = %#v, error = %v", actual, err)
	}
	repository.mu.Lock()
	attempt := repository.attempt
	repository.mu.Unlock()
	if attempt.CredentialDigest != sha256.Sum256([]byte(testCredential)) || attempt.IdempotencyDigest != sha256.Sum256([]byte(testIdempotencyKey)) {
		t.Fatal("transport authority was not independently hashed")
	}
	if attempt.RequestDigest == ([sha256.Size]byte{}) || attempt.RequestDigest == attempt.CredentialDigest || attempt.RequestDigest == attempt.IdempotencyDigest {
		t.Fatal("request digest was not domain-separated")
	}
	if attempt.Subject.ID != actual.ID || !attempt.RegisteredAt.Equal(now.UTC()) {
		t.Fatalf("attempt = %#v", attempt)
	}
	serialized := strings.ToLower(strings.Join(fieldNames(reflect.TypeOf(attempt)), " "))
	if strings.Contains(serialized, "plaintext") || strings.Contains(serialized, "token") || strings.Contains(serialized, "password") {
		t.Fatalf("persistence attempt exposes reusable secret field: %s", serialized)
	}
}

func TestEmptyAndExplicitV1ProduceSameRequestFingerprint(t *testing.T) {
	now := time.Date(2026, 9, 22, 8, 0, 0, 0, time.UTC)
	repository := &recordingRepository{result: registrationSummary(t, now)}
	service, _ := newService(repository, func() time.Time { return now }, func(value time.Time) (identity.Subject, error) {
		return registrationSubject(t, value), nil
	})
	request := accountregistration.RegistrationRequest{Credential: testCredential, IdempotencyKey: testIdempotencyKey}
	if _, err := service.Register(context.Background(), request); err != nil {
		t.Fatal(err)
	}
	repository.mu.Lock()
	first := repository.attempt.RequestDigest
	repository.mu.Unlock()
	request.Version = "v1"
	if _, err := service.Register(context.Background(), request); err != nil {
		t.Fatal(err)
	}
	repository.mu.Lock()
	second := repository.attempt.RequestDigest
	repository.mu.Unlock()
	if first != second {
		t.Fatal("equivalent v1 requests have different fingerprints")
	}
}

func TestReplayDoesNotDependOnClockOrSubjectEntropy(t *testing.T) {
	summary := registrationSummary(t, time.Now().UTC())
	repository := &recordingRepository{result: summary, replay: true}
	factoryCalls := 0
	service, _ := newService(repository, func() time.Time { return time.Time{} }, func(time.Time) (identity.Subject, error) {
		factoryCalls++
		return identity.Subject{}, errors.New("entropy unavailable")
	})
	replayed, err := service.Register(context.Background(), accountregistration.RegistrationRequest{
		Credential: testCredential, IdempotencyKey: testIdempotencyKey, Version: "v1",
	})
	if err != nil || replayed != summary || factoryCalls != 0 || repository.calls != 0 {
		t.Fatalf("replayed=%#v error=%v factory_calls=%d register_calls=%d", replayed, err, factoryCalls, repository.calls)
	}
}

func TestServiceNormalizesReceiptTimestampToPostgresPrecision(t *testing.T) {
	now := time.Date(2026, 9, 22, 8, 0, 0, 123456789, time.UTC)
	repository := &idempotentRepository{receipts: make(map[[sha256.Size]byte]identity.SubjectSummary)}
	service, _ := newService(repository, func() time.Time { return now }, func(value time.Time) (identity.Subject, error) {
		return registrationSubject(t, value), nil
	})
	summary, err := service.Register(context.Background(), accountregistration.RegistrationRequest{
		Credential: testCredential, IdempotencyKey: testIdempotencyKey,
	})
	if err != nil {
		t.Fatal(err)
	}
	if summary.CreatedAt.Nanosecond() != 123456000 {
		t.Fatalf("created_at = %s", summary.CreatedAt.Format(time.RFC3339Nano))
	}
}

func TestServiceMapsRepositoryErrorsWithoutLeakingDetails(t *testing.T) {
	now := time.Now().UTC()
	for _, current := range []struct {
		repositoryError error
		want            error
	}{
		{ErrRejected, ErrRejected},
		{ErrConflict, ErrConflict},
		{errors.New("postgres://secret-host/private"), ErrUnavailable},
	} {
		repository := &recordingRepository{err: current.repositoryError}
		service, _ := newService(repository, func() time.Time { return now }, func(value time.Time) (identity.Subject, error) {
			return registrationSubject(t, value), nil
		})
		_, err := service.Register(context.Background(), accountregistration.RegistrationRequest{
			Credential: testCredential, IdempotencyKey: testIdempotencyKey,
		})
		if err != current.want || strings.Contains(err.Error(), "postgres") || strings.Contains(err.Error(), "secret-host") {
			t.Fatalf("error = %v", err)
		}
	}
}

func TestServiceRejectsInvalidInputsBeforeRepository(t *testing.T) {
	now := time.Now().UTC()
	tests := []accountregistration.RegistrationRequest{
		{},
		{Credential: " secret", IdempotencyKey: testIdempotencyKey},
		{Credential: testCredential, IdempotencyKey: "bad key"},
		{Credential: testCredential, IdempotencyKey: testIdempotencyKey, Version: "v2"},
	}
	for _, current := range tests {
		repository := &recordingRepository{}
		service, _ := newService(repository, func() time.Time { return now }, func(value time.Time) (identity.Subject, error) {
			return registrationSubject(t, value), nil
		})
		if _, err := service.Register(context.Background(), current); err != ErrRejected || repository.calls != 0 {
			t.Fatalf("request %#v: error=%v calls=%d", current, err, repository.calls)
		}
	}
}

func TestConcurrentReplayProducesOneSubject(t *testing.T) {
	now := time.Now().UTC()
	repository := &idempotentRepository{receipts: make(map[[sha256.Size]byte]identity.SubjectSummary)}
	service, _ := newService(repository, func() time.Time { return now }, func(value time.Time) (identity.Subject, error) {
		return registrationSubject(t, value), nil
	})
	const callers = 32
	results := make(chan identity.SubjectSummary, callers)
	errorsChannel := make(chan error, callers)
	var wait sync.WaitGroup
	for index := 0; index < callers; index++ {
		wait.Add(1)
		go func() {
			defer wait.Done()
			summary, err := service.Register(context.Background(), accountregistration.RegistrationRequest{
				Credential: testCredential, IdempotencyKey: testIdempotencyKey, Version: "v1",
			})
			results <- summary
			errorsChannel <- err
		}()
	}
	wait.Wait()
	close(results)
	close(errorsChannel)
	for err := range errorsChannel {
		if err != nil {
			t.Fatal(err)
		}
	}
	for summary := range results {
		if summary != registrationSummary(t, now) {
			t.Fatalf("unstable replay = %#v", summary)
		}
	}
	if repository.creates != 1 {
		t.Fatalf("subjects created = %d", repository.creates)
	}
}

func TestNewServiceRejectsMissingDependencies(t *testing.T) {
	repository := &recordingRepository{}
	now := func() time.Time { return time.Now() }
	newSubject := func(value time.Time) (identity.Subject, error) { return registrationSubject(t, value), nil }
	for _, current := range []struct {
		repository Repository
		now        clock
		newSubject subjectFactory
	}{{nil, now, newSubject}, {repository, nil, newSubject}, {repository, now, nil}} {
		if _, err := newService(current.repository, current.now, current.newSubject); err != ErrInvalid {
			t.Fatalf("error = %v", err)
		}
	}
}

func fieldNames(value reflect.Type) []string {
	result := make([]string, value.NumField())
	for index := range result {
		result[index] = value.Field(index).Name
	}
	return result
}

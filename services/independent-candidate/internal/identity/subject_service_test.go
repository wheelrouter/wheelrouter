package identity

import (
	"bytes"
	"context"
	"errors"
	"reflect"
	"sync"
	"testing"
	"time"
)

type memorySubjectRepository struct {
	mu       sync.Mutex
	subjects map[SubjectID]Subject
	err      error
}

func newMemorySubjectRepository() *memorySubjectRepository {
	return &memorySubjectRepository{subjects: make(map[SubjectID]Subject)}
}

func (repository *memorySubjectRepository) CreateSubject(_ context.Context, subject Subject) error {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	if repository.err != nil {
		return repository.err
	}
	repository.subjects[subject.ID] = cloneSubject(subject)
	return nil
}

func (repository *memorySubjectRepository) FindSubjectByID(_ context.Context, id SubjectID) (Subject, error) {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	if repository.err != nil {
		return Subject{}, repository.err
	}
	subject, found := repository.subjects[id]
	if !found {
		return Subject{}, ErrRepositoryNotFound
	}
	return cloneSubject(subject), nil
}

func (repository *memorySubjectRepository) DisableSubjectByID(_ context.Context, id SubjectID, now time.Time) (Subject, error) {
	repository.mu.Lock()
	defer repository.mu.Unlock()
	if repository.err != nil {
		return Subject{}, repository.err
	}
	subject, found := repository.subjects[id]
	if !found {
		return Subject{}, ErrRepositoryNotFound
	}
	if now.IsZero() || now.Before(subject.CreatedAt) {
		return Subject{}, errors.New("invalid lifecycle transition")
	}
	if subject.Status == SubjectActive {
		disabledAt := now.UTC()
		subject.Status = SubjectDisabled
		subject.DisabledAt = &disabledAt
		repository.subjects[id] = subject
	}
	return cloneSubject(subject), nil
}

func deterministicSubjectService(t *testing.T, repository SubjectRepository) *SubjectService {
	t.Helper()
	service, err := newSubjectService(repository, func() time.Time { return testNow }, bytes.NewReader(bytes.Repeat([]byte{0x71}, idEntropyBytes)))
	if err != nil {
		t.Fatal(err)
	}
	return service
}

func TestSubjectServiceCreateGetAndSummarySafety(t *testing.T) {
	repository := newMemorySubjectRepository()
	service := deterministicSubjectService(t, repository)
	created, err := service.Create(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if created.ID != "sub_71717171717171717171717171717171" || created.Status != SubjectActive {
		t.Fatalf("created = %#v", created)
	}
	read, err := service.Get(context.Background(), created.ID)
	if err != nil || read != created {
		t.Fatalf("read = %#v, %v", read, err)
	}
}

func TestSubjectSummarySchemaCannotExposePIIOrCredentials(t *testing.T) {
	summaryType := reflect.TypeOf(SubjectSummary{})
	allowed := map[string]reflect.Type{
		"ID":         reflect.TypeOf(SubjectID("")),
		"Status":     reflect.TypeOf(SubjectStatus("")),
		"CreatedAt":  reflect.TypeOf(time.Time{}),
		"DisabledAt": reflect.TypeOf((*time.Time)(nil)),
	}
	if summaryType.NumField() != len(allowed) {
		t.Fatalf("summary has %d fields; safe contract has %d", summaryType.NumField(), len(allowed))
	}
	for fieldName, fieldType := range allowed {
		field, found := summaryType.FieldByName(fieldName)
		if !found || field.Type != fieldType {
			t.Fatalf("summary field %s = %#v, found=%v", fieldName, field.Type, found)
		}
	}
}

func TestSubjectServiceDisableIsConcurrentAndIdempotent(t *testing.T) {
	repository := newMemorySubjectRepository()
	service := deterministicSubjectService(t, repository)
	created, err := service.Create(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	const callers = 32
	results := make(chan SubjectSummary, callers)
	errorsSeen := make(chan error, callers)
	var wait sync.WaitGroup
	for range callers {
		wait.Add(1)
		go func() {
			defer wait.Done()
			disabled, disableErr := service.Disable(context.Background(), created.ID)
			results <- disabled
			errorsSeen <- disableErr
		}()
	}
	wait.Wait()
	close(results)
	close(errorsSeen)
	for err := range errorsSeen {
		if err != nil {
			t.Fatalf("disable error = %v", err)
		}
	}
	for result := range results {
		if result.Status != SubjectDisabled || result.DisabledAt == nil || !result.DisabledAt.Equal(testNow) {
			t.Fatalf("result = %#v", result)
		}
	}
	service.now = func() time.Time { return testNow.Add(time.Hour) }
	repeated, err := service.Disable(context.Background(), created.ID)
	if err != nil || repeated.DisabledAt == nil || !repeated.DisabledAt.Equal(testNow) {
		t.Fatalf("repeat = %#v, %v", repeated, err)
	}
}

func TestSubjectServiceMapsAbsenceAndAdapterFailureSafely(t *testing.T) {
	repository := newMemorySubjectRepository()
	service := deterministicSubjectService(t, repository)
	missing := testSubject(t, 0x72)
	if _, err := service.Get(context.Background(), missing); !errors.Is(err, ErrUnauthorized) {
		t.Fatalf("missing get error = %v", err)
	}
	if _, err := service.Disable(context.Background(), missing); !errors.Is(err, ErrUnauthorized) {
		t.Fatalf("missing disable error = %v", err)
	}
	repository.err = errors.New("postgres password=do-not-leak")
	if _, err := service.Get(context.Background(), missing); !errors.Is(err, ErrServiceUnavailable) || err.Error() != ErrServiceUnavailable.Error() {
		t.Fatalf("adapter get error = %v", err)
	}
	if _, err := service.Create(context.Background()); !errors.Is(err, ErrServiceUnavailable) || err.Error() != ErrServiceUnavailable.Error() {
		t.Fatalf("adapter create error = %v", err)
	}
}

func TestSubjectServiceRejectsInvalidOrCorruptIdentity(t *testing.T) {
	repository := newMemorySubjectRepository()
	service := deterministicSubjectService(t, repository)
	if _, err := service.Get(context.Background(), "sub_header-controlled"); !errors.Is(err, ErrUnauthorized) {
		t.Fatalf("invalid get error = %v", err)
	}
	id := testSubject(t, 0x73)
	repository.subjects[id] = Subject{ID: id, Status: SubjectDisabled, CreatedAt: testNow}
	if _, err := service.Get(context.Background(), id); !errors.Is(err, ErrServiceUnavailable) {
		t.Fatalf("corrupt record error = %v", err)
	}
}

func TestSubjectServiceRejectsInvalidClockWithoutMutating(t *testing.T) {
	repository := newMemorySubjectRepository()
	service := deterministicSubjectService(t, repository)
	created, err := service.Create(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	service.now = func() time.Time { return time.Time{} }
	if _, err := service.Disable(context.Background(), created.ID); !errors.Is(err, ErrServiceUnavailable) {
		t.Fatalf("zero clock error = %v", err)
	}
	stored := repository.subjects[created.ID]
	if stored.Status != SubjectActive || stored.DisabledAt != nil {
		t.Fatalf("invalid clock mutated subject: %#v", stored)
	}
}

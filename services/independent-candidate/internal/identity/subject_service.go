package identity

import (
	"context"
	"crypto/rand"
	"io"
	"time"
)

// SubjectRepository is the persistence seam for account lifecycle state.
// DisableByID must atomically transition active to disabled and preserve the
// first DisabledAt on retries or concurrent calls. It must reject zero or
// backdated transition times without mutation. Missing IDs return
// ErrRepositoryNotFound. Adapters must never infer identity from HTTP headers.
type SubjectRepository interface {
	CreateSubject(context.Context, Subject) error
	FindSubjectByID(context.Context, SubjectID) (Subject, error)
	DisableSubjectByID(context.Context, SubjectID, time.Time) (Subject, error)
}

// SubjectSummary is deliberately free of profile data, PII and credentials.
type SubjectSummary struct {
	ID         SubjectID
	Status     SubjectStatus
	CreatedAt  time.Time
	DisabledAt *time.Time
}

type SubjectService struct {
	repository SubjectRepository
	now        clock
	entropy    io.Reader
}

func NewSubjectService(repository SubjectRepository) (*SubjectService, error) {
	return newSubjectService(repository, time.Now, rand.Reader)
}

func newSubjectService(repository SubjectRepository, now clock, entropy io.Reader) (*SubjectService, error) {
	if repository == nil || now == nil || entropy == nil {
		return nil, ErrInvalid
	}
	return &SubjectService{repository: repository, now: now, entropy: entropy}, nil
}

func (service *SubjectService) Create(ctx context.Context) (SubjectSummary, error) {
	subject, err := createSubject(service.now(), service.entropy)
	if err != nil {
		return SubjectSummary{}, ErrServiceUnavailable
	}
	if err := service.repository.CreateSubject(ctx, subject); err != nil {
		return SubjectSummary{}, ErrServiceUnavailable
	}
	return summarizeSubject(subject), nil
}

// Get accepts only a SubjectID established by a trusted authentication
// boundary. HTTP headers are neither accepted nor interpreted in this module.
func (service *SubjectService) Get(ctx context.Context, authenticatedSubjectID SubjectID) (SubjectSummary, error) {
	if _, err := ParseSubjectID(string(authenticatedSubjectID)); err != nil {
		return SubjectSummary{}, ErrUnauthorized
	}
	subject, err := service.repository.FindSubjectByID(ctx, authenticatedSubjectID)
	if err != nil {
		return SubjectSummary{}, mapOwnerRepositoryError(err)
	}
	if !validStoredSubject(subject) || subject.ID != authenticatedSubjectID {
		return SubjectSummary{}, ErrServiceUnavailable
	}
	return summarizeSubject(subject), nil
}

// Disable uses the authenticated subject as both authority and target. The
// repository operation is atomic; this service never performs read-then-write.
func (service *SubjectService) Disable(ctx context.Context, authenticatedSubjectID SubjectID) (SubjectSummary, error) {
	if _, err := ParseSubjectID(string(authenticatedSubjectID)); err != nil {
		return SubjectSummary{}, ErrUnauthorized
	}
	now := service.now()
	if now.IsZero() {
		return SubjectSummary{}, ErrServiceUnavailable
	}
	subject, err := service.repository.DisableSubjectByID(ctx, authenticatedSubjectID, now.UTC())
	if err != nil {
		return SubjectSummary{}, mapOwnerRepositoryError(err)
	}
	if !validStoredSubject(subject) || subject.ID != authenticatedSubjectID || subject.Status != SubjectDisabled || subject.DisabledAt == nil {
		return SubjectSummary{}, ErrServiceUnavailable
	}
	return summarizeSubject(subject), nil
}

func summarizeSubject(subject Subject) SubjectSummary {
	cloned := cloneSubject(subject)
	return SubjectSummary{
		ID: cloned.ID, Status: cloned.Status, CreatedAt: cloned.CreatedAt, DisabledAt: cloned.DisabledAt,
	}
}

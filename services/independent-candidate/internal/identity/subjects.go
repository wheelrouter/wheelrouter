package identity

import (
	"crypto/rand"
	"io"
	"time"
)

type SubjectStatus string

const (
	SubjectActive   SubjectStatus = "active"
	SubjectDisabled SubjectStatus = "disabled"
)

// Subject is the candidate identity authority's PII-free account record.
// Profile and login attributes belong to later, separately reviewed modules.
type Subject struct {
	ID         SubjectID
	Status     SubjectStatus
	CreatedAt  time.Time
	DisabledAt *time.Time
}

func CreateSubject(now time.Time) (Subject, error) {
	return createSubject(now, rand.Reader)
}

func createSubject(now time.Time, entropy io.Reader) (Subject, error) {
	if now.IsZero() || entropy == nil {
		return Subject{}, ErrInvalid
	}
	id, err := newSubjectID(entropy)
	if err != nil {
		return Subject{}, ErrInvalid
	}
	return Subject{ID: id, Status: SubjectActive, CreatedAt: now.UTC()}, nil
}

// DisableSubject performs the pure lifecycle transition. Repository-backed
// callers use SubjectService.Disable so the transition is atomic under races.
func DisableSubject(subject Subject, now time.Time) (Subject, error) {
	if !validStoredSubject(subject) || now.IsZero() || now.Before(subject.CreatedAt) {
		return Subject{}, ErrInvalid
	}
	if subject.Status == SubjectDisabled {
		return cloneSubject(subject), nil
	}
	disabledAt := now.UTC()
	subject.Status = SubjectDisabled
	subject.DisabledAt = &disabledAt
	return subject, nil
}

func validStoredSubject(subject Subject) bool {
	if _, err := ParseSubjectID(string(subject.ID)); err != nil || subject.CreatedAt.IsZero() {
		return false
	}
	switch subject.Status {
	case SubjectActive:
		return subject.DisabledAt == nil
	case SubjectDisabled:
		return subject.DisabledAt != nil && !subject.DisabledAt.Before(subject.CreatedAt)
	default:
		return false
	}
}

func cloneSubject(subject Subject) Subject {
	cloned := subject
	if subject.DisabledAt != nil {
		disabledAt := *subject.DisabledAt
		cloned.DisabledAt = &disabledAt
	}
	return cloned
}

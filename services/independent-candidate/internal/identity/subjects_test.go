package identity

import (
	"bytes"
	"errors"
	"testing"
	"time"
)

func TestCreateSubjectProducesOpaqueActiveIdentity(t *testing.T) {
	subject, err := createSubject(testNow, bytes.NewReader(bytes.Repeat([]byte{0x6a}, idEntropyBytes)))
	if err != nil {
		t.Fatal(err)
	}
	if subject.ID != "sub_6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a" || subject.Status != SubjectActive || subject.DisabledAt != nil {
		t.Fatalf("unexpected subject: %#v", subject)
	}
	if !subject.CreatedAt.Equal(testNow.UTC()) {
		t.Fatalf("created at = %v", subject.CreatedAt)
	}
}

func TestCreateSubjectRejectsInvalidClockOrEntropy(t *testing.T) {
	if _, err := createSubject(time.Time{}, bytes.NewReader(make([]byte, idEntropyBytes))); !errors.Is(err, ErrInvalid) {
		t.Fatalf("zero clock error = %v", err)
	}
	if _, err := createSubject(testNow, bytes.NewReader(nil)); !errors.Is(err, ErrInvalid) {
		t.Fatalf("short entropy error = %v", err)
	}
}

func TestDisableSubjectIsIdempotentAndPreservesFirstTimestamp(t *testing.T) {
	subject := Subject{ID: testSubject(t, 0x6b), Status: SubjectActive, CreatedAt: testNow}
	disabled, err := DisableSubject(subject, testNow.Add(time.Minute))
	if err != nil || disabled.Status != SubjectDisabled || disabled.DisabledAt == nil {
		t.Fatalf("disabled = %#v, %v", disabled, err)
	}
	repeated, err := DisableSubject(disabled, testNow.Add(time.Hour))
	if err != nil || repeated.DisabledAt == nil || !repeated.DisabledAt.Equal(*disabled.DisabledAt) {
		t.Fatalf("repeated = %#v, %v", repeated, err)
	}
}

func TestDisableSubjectRejectsInvalidStoredLifecycleAndTime(t *testing.T) {
	id := testSubject(t, 0x6c)
	cases := []Subject{
		{ID: id, Status: "unknown", CreatedAt: testNow},
		{ID: id, Status: SubjectActive, CreatedAt: testNow, DisabledAt: timePointer(testNow)},
		{ID: id, Status: SubjectDisabled, CreatedAt: testNow},
		{ID: id, Status: SubjectDisabled, CreatedAt: testNow, DisabledAt: timePointer(testNow.Add(-time.Second))},
	}
	for _, subject := range cases {
		if _, err := DisableSubject(subject, testNow.Add(time.Minute)); !errors.Is(err, ErrInvalid) {
			t.Fatalf("subject %#v error = %v", subject, err)
		}
	}
	active := Subject{ID: id, Status: SubjectActive, CreatedAt: testNow}
	if _, err := DisableSubject(active, testNow.Add(-time.Second)); !errors.Is(err, ErrInvalid) {
		t.Fatalf("backdated error = %v", err)
	}
}

func timePointer(value time.Time) *time.Time { return &value }

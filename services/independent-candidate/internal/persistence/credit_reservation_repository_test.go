package persistence

import (
	"errors"
	"testing"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/creditreservation"
)

func TestNewPostgresCreditReservationRepositoryRejectsNilDatabase(t *testing.T) {
	if repository, err := NewPostgresCreditReservationRepository(nil); repository != nil || !errors.Is(err, creditreservation.ErrInvalidConfiguration) {
		t.Fatalf("repository=%#v err=%v", repository, err)
	}
}

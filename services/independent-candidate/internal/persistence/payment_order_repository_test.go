package persistence

import (
	"errors"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/paymentorder"
	"testing"
)

func TestNewPostgresPaymentOrderRepositoryRejectsNilDatabase(t *testing.T) {
	r, e := NewPostgresPaymentOrderRepository(nil)
	if r != nil || !errors.Is(e, paymentorder.ErrInvalidConfiguration) {
		t.Fatalf("repo=%#v err=%v", r, e)
	}
}

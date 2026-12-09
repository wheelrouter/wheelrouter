package usageledger

import (
	"context"
	"errors"
	"testing"
)

func TestServiceDelegatesToRepository(t *testing.T) {
	repository := newTestLedger(t)
	service, err := NewService(repository)
	if err != nil {
		t.Fatal(err)
	}
	reservation := testReservation(t)
	if record, err := service.Reserve(context.Background(), reservation); err != nil || record.State != StateReserved {
		t.Fatalf("reserve record=%#v err=%v", record, err)
	}
	if record, err := service.Get(context.Background(), reservation.RequestID); err != nil || record.RequestID != reservation.RequestID {
		t.Fatalf("get record=%#v err=%v", record, err)
	}
}

func TestServiceFailsClosedWithoutRepository(t *testing.T) {
	if service, err := NewService(nil); service != nil || !errors.Is(err, ErrInvalidConfiguration) {
		t.Fatalf("service=%#v err=%v", service, err)
	}
	var service *Service
	if _, err := service.Get(context.Background(), "request_1"); !errors.Is(err, ErrInvalidConfiguration) {
		t.Fatalf("nil service err=%v", err)
	}
}

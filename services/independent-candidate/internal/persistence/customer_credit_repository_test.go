package persistence

import (
	"errors"
	"math"
	"testing"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/creditledger"
)

func TestCalculateNextCreditBalanceRejectsOverdraftAndOverflow(t *testing.T) {
	if balance, err := calculateNextCreditBalance(100, creditledger.EventGrant, 25); err != nil || balance != 125 {
		t.Fatalf("grant balance=%d err=%v", balance, err)
	}
	if balance, err := calculateNextCreditBalance(100, creditledger.EventDebit, 25); err != nil || balance != 75 {
		t.Fatalf("debit balance=%d err=%v", balance, err)
	}
	if _, err := calculateNextCreditBalance(10, creditledger.EventDebit, 11); !errors.Is(err, creditledger.ErrInsufficientCredit) {
		t.Fatalf("overdraft err=%v", err)
	}
	if _, err := calculateNextCreditBalance(math.MaxInt64, creditledger.EventGrant, 1); !errors.Is(err, creditledger.ErrBalanceLimit) {
		t.Fatalf("overflow err=%v", err)
	}
}

func TestNewPostgresCustomerCreditRepositoryRejectsNilDatabase(t *testing.T) {
	if repository, err := NewPostgresCustomerCreditRepository(nil); repository != nil || !errors.Is(err, creditledger.ErrInvalidConfiguration) {
		t.Fatalf("repository=%#v err=%v", repository, err)
	}
}

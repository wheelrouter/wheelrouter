package persistence

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

type recoveryExchangeTransactionStub struct {
	subjectID string
	queryErr  error
	execErrAt int
	execCalls int
	committed bool
	rolled    bool
	queries   []string
}

func (transaction *recoveryExchangeTransactionStub) QueryRowContext(_ context.Context, query string, _ ...any) rowScanner {
	transaction.queries = append(transaction.queries, query)
	return recoveryExchangeRowStub{subjectID: transaction.subjectID, err: transaction.queryErr}
}
func (transaction *recoveryExchangeTransactionStub) ExecContext(_ context.Context, query string, _ ...any) (sql.Result, error) {
	transaction.execCalls++
	transaction.queries = append(transaction.queries, query)
	if transaction.execCalls == transaction.execErrAt {
		return nil, errors.New("forced statement failure")
	}
	return resultStub{rows: 1}, nil
}
func (transaction *recoveryExchangeTransactionStub) Commit() error {
	transaction.committed = true
	return nil
}
func (transaction *recoveryExchangeTransactionStub) Rollback() error {
	transaction.rolled = true
	return nil
}

type recoveryExchangeRowStub struct {
	subjectID string
	err       error
}

func (row recoveryExchangeRowStub) Scan(destinations ...any) error {
	if row.err != nil {
		return row.err
	}
	*(destinations[0].(*string)) = row.subjectID
	return nil
}

func TestPostgresRecoveryExchangeConsumesRevokesAndCreatesInOneTransaction(t *testing.T) {
	now := time.Date(2026, 9, 22, 10, 0, 0, 0, time.UTC)
	subjectID := "sub_0123456789abcdef0123456789abcdef"
	candidate := recoveryExchangeCandidate(t, now)
	transaction := &recoveryExchangeTransactionStub{subjectID: subjectID}
	repository, err := newPostgresRecoveryExchangeRepository(&sql.DB{}, func(context.Context) (sessionCreationTransaction, error) { return transaction, nil })
	if err != nil {
		t.Fatal(err)
	}

	session, err := repository.ExchangeRecoveryForSession(context.Background(), sha256.Sum256([]byte("recovery")), candidate, now)
	if err != nil {
		t.Fatal(err)
	}
	if string(session.SubjectID) != subjectID || !transaction.committed || !transaction.rolled || transaction.execCalls != 3 {
		t.Fatalf("session=%#v committed=%v rolled=%v execs=%d", session, transaction.committed, transaction.rolled, transaction.execCalls)
	}
	joined := strings.Join(transaction.queries, "\n")
	for _, fragment := range []string{"FOR UPDATE", "status = 'consumed'", "status = 'revoked'", "INSERT INTO independent_candidate_identity.sessions"} {
		if !strings.Contains(joined, fragment) {
			t.Fatalf("transaction lacks %q", fragment)
		}
	}
}

func TestPostgresRecoveryExchangeRollsBackConsumptionWhenSessionInsertFails(t *testing.T) {
	now := time.Date(2026, 9, 22, 10, 0, 0, 0, time.UTC)
	transaction := &recoveryExchangeTransactionStub{subjectID: "sub_0123456789abcdef0123456789abcdef", execErrAt: 3}
	repository, _ := newPostgresRecoveryExchangeRepository(&sql.DB{}, func(context.Context) (sessionCreationTransaction, error) { return transaction, nil })
	_, err := repository.ExchangeRecoveryForSession(context.Background(), sha256.Sum256([]byte("recovery")), recoveryExchangeCandidate(t, now), now)
	if !errors.Is(err, ErrRepositoryUnavailable) || transaction.committed || !transaction.rolled {
		t.Fatalf("err=%v committed=%v rolled=%v", err, transaction.committed, transaction.rolled)
	}
}

func TestPostgresRecoveryExchangeHidesMissingExpiredConsumedAndDisabledCredentials(t *testing.T) {
	now := time.Date(2026, 9, 22, 10, 0, 0, 0, time.UTC)
	transaction := &recoveryExchangeTransactionStub{queryErr: sql.ErrNoRows}
	repository, _ := newPostgresRecoveryExchangeRepository(&sql.DB{}, func(context.Context) (sessionCreationTransaction, error) { return transaction, nil })
	_, err := repository.ExchangeRecoveryForSession(context.Background(), sha256.Sum256([]byte("recovery")), recoveryExchangeCandidate(t, now), now)
	if !errors.Is(err, identity.ErrRepositoryNotFound) || transaction.committed || !transaction.rolled || transaction.execCalls != 0 {
		t.Fatalf("err=%v committed=%v rolled=%v execs=%d", err, transaction.committed, transaction.rolled, transaction.execCalls)
	}
}

func recoveryExchangeCandidate(t *testing.T, now time.Time) identity.RecoverySessionCandidate {
	t.Helper()
	id, err := identity.ParseSessionID("ses_0123456789abcdef0123456789abcdef")
	if err != nil {
		t.Fatal(err)
	}
	return identity.RecoverySessionCandidate{ID: id, Prefix: "wrs_ses_01234567", TokenDigest: sha256.Sum256([]byte("session")), CreatedAt: now, ExpiresAt: now.Add(time.Hour)}
}

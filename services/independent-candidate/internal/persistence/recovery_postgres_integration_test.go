package persistence

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"errors"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/recoveryhttp"
)

// TestPostgresRecoveryCredentialLifecycle is isolated behind the candidate-
// only database variable and shares the same guarded schema reset helpers as
// the broader lifecycle integration test.
func TestPostgresRecoveryCredentialLifecycle(t *testing.T) {
	raw, exists := os.LookupEnv(candidateTestDatabaseEnv)
	if !exists || strings.TrimSpace(raw) == "" {
		t.Skip(candidateTestDatabaseEnv + " is not set")
	}
	databaseName, err := validateCandidateTestDatabaseURL(raw)
	if err != nil {
		t.Fatalf("%s rejected: %v", candidateTestDatabaseEnv, err)
	}
	resources := candidateIntegrationResources(t, raw)
	factory, err := NewPostgresConnectionFactory(resources, PostgresPoolConfig{
		MaxOpenConnections: 16, MaxIdleConnections: 4, PingTimeout: 5 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	db, err := factory.Open(ctx)
	if err != nil {
		t.Fatal(err)
	}
	resetCandidateSchema(t, ctx, db, databaseName)
	t.Cleanup(func() {
		defer db.Close()
		cleanupContext, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		resetCandidateSchema(t, cleanupContext, db, databaseName)
	})
	runner, err := NewMigrationRunner(db)
	if err != nil {
		t.Fatal(err)
	}
	if err := runner.Run(ctx); err != nil {
		t.Fatal(err)
	}
	assertAppliedMigrationCount(t, ctx, db)

	subjectRepository, err := NewPostgresSubjectRepository(db)
	if err != nil {
		t.Fatal(err)
	}
	subjects, err := identity.NewSubjectService(subjectRepository)
	if err != nil {
		t.Fatal(err)
	}
	recoveryRepository, err := NewPostgresRecoveryCredentialRepository(db)
	if err != nil {
		t.Fatal(err)
	}
	recovery, err := identity.NewRecoveryService(recoveryRepository)
	if err != nil {
		t.Fatal(err)
	}

	owner, err := subjects.Create(ctx)
	if err != nil {
		t.Fatal(err)
	}
	issued, err := recovery.Issue(ctx, owner.ID, 15*time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	assertRecoveryRowStoresDigestOnly(t, ctx, db, issued)
	assertConcurrentRecoveryConsume(t, ctx, recovery, issued.Plaintext, owner.ID)
	if _, err := recovery.Consume(ctx, issued.Plaintext); !errors.Is(err, identity.ErrUnauthorized) {
		t.Fatalf("replayed recovery token error = %v", err)
	}
	assertRecoverySessionExchange(t, ctx, db, subjects, recovery)

	disabledOwner, err := subjects.Create(ctx)
	if err != nil {
		t.Fatal(err)
	}
	disabledIssued, err := recovery.Issue(ctx, disabledOwner.ID, 15*time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := subjects.Disable(ctx, disabledOwner.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := recovery.Consume(ctx, disabledIssued.Plaintext); !errors.Is(err, identity.ErrUnauthorized) {
		t.Fatalf("disabled subject consume error = %v", err)
	}
	if _, err := recovery.Issue(ctx, disabledOwner.ID, 15*time.Minute); !errors.Is(err, identity.ErrUnauthorized) {
		t.Fatalf("disabled subject issue error = %v", err)
	}

	expiringOwner, err := subjects.Create(ctx)
	if err != nil {
		t.Fatal(err)
	}
	expiring, err := recovery.Issue(ctx, expiringOwner.ID, 5*time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := recoveryRepository.ConsumeRecoveryCredential(ctx, expiring.Credential.TokenDigest, expiring.Credential.ExpiresAt); !errors.Is(err, identity.ErrRepositoryNotFound) {
		t.Fatalf("exact expiration boundary error = %v", err)
	}
	assertPostgresRecoveryAttemptLimiter(t, ctx, db)
}

func assertPostgresRecoveryAttemptLimiter(t *testing.T, ctx context.Context, db *sql.DB) {
	t.Helper()
	const (
		limit         = 5
		maxPartitions = 2
		attempts      = 32
	)
	window := time.Minute
	now := time.Date(2026, 9, 22, 17, 0, 0, 0, time.UTC)
	limiter, err := NewPostgresRecoveryAttemptLimiter(db, limit, window, maxPartitions)
	if err != nil {
		t.Fatal(err)
	}
	partition := sha256.Sum256([]byte("integration-partition-a"))
	decisions := make(chan recoveryhttp.LimitDecision, attempts)
	errorsChannel := make(chan error, attempts)
	var group sync.WaitGroup
	for index := 0; index < attempts; index++ {
		group.Add(1)
		go func() {
			defer group.Done()
			decision, allowErr := limiter.AllowRecoveryAttempt(ctx, partition, now)
			decisions <- decision
			errorsChannel <- allowErr
		}()
	}
	group.Wait()
	close(decisions)
	close(errorsChannel)
	for allowErr := range errorsChannel {
		if allowErr != nil {
			t.Fatalf("concurrent PostgreSQL limiter error = %v", allowErr)
		}
	}
	allowed, denied := 0, 0
	for decision := range decisions {
		if decision.Allowed {
			allowed++
		} else if decision.RetryAfter == window {
			denied++
		} else {
			t.Fatalf("invalid deny decision %#v", decision)
		}
	}
	if allowed != limit || denied != attempts-limit {
		t.Fatalf("PostgreSQL limiter allowed=%d denied=%d", allowed, denied)
	}
	var persistedAttempts int64
	var persistedDigest []byte
	if err := db.QueryRowContext(ctx, `
SELECT attempts, partition_digest
FROM independent_candidate_identity.recovery_attempt_windows
WHERE partition_digest = $1`, partition[:]).Scan(&persistedAttempts, &persistedDigest); err != nil {
		t.Fatal(err)
	}
	if persistedAttempts != limit+1 || string(persistedDigest) != string(partition[:]) {
		t.Fatalf("persisted attempts=%d digest bytes=%d", persistedAttempts, len(persistedDigest))
	}

	other := sha256.Sum256([]byte("integration-partition-b"))
	if decision, err := limiter.AllowRecoveryAttempt(ctx, other, now); err != nil || !decision.Allowed {
		t.Fatalf("second partition decision=%#v error=%v", decision, err)
	}
	third := sha256.Sum256([]byte("integration-partition-c"))
	if _, err := limiter.AllowRecoveryAttempt(ctx, third, now); !errors.Is(err, recoveryhttp.ErrLimiterCapacity) {
		t.Fatalf("bounded capacity error=%v", err)
	}
	if decision, err := limiter.AllowRecoveryAttempt(ctx, third, now.Add(window)); err != nil || !decision.Allowed {
		t.Fatalf("expired cleanup decision=%#v error=%v", decision, err)
	}

	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	if _, err := limiter.AllowRecoveryAttempt(cancelled, third, now.Add(window)); !errors.Is(err, ErrRecoveryAttemptLimiterUnavailable) {
		t.Fatalf("cancelled limiter error=%v", err)
	}
}

func assertRecoverySessionExchange(t *testing.T, ctx context.Context, db *sql.DB, subjects *identity.SubjectService, recovery *identity.RecoveryService) {
	t.Helper()
	owner, err := subjects.Create(ctx)
	if err != nil {
		t.Fatal(err)
	}
	issued, err := recovery.Issue(ctx, owner.ID, 15*time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	sessionRepository, err := NewPostgresSessionRepository(db)
	if err != nil {
		t.Fatal(err)
	}
	sessions, err := identity.NewSessionService(sessionRepository)
	if err != nil {
		t.Fatal(err)
	}
	oldSession, err := sessions.Create(ctx, owner.ID, time.Now().UTC().Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	exchangeRepository, err := NewPostgresRecoveryExchangeRepository(db)
	if err != nil {
		t.Fatal(err)
	}
	exchange, err := identity.NewRecoveryExchangeService(exchangeRepository)
	if err != nil {
		t.Fatal(err)
	}
	replacement, err := exchange.Exchange(ctx, issued.Plaintext, time.Now().UTC().Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	if replacement.Session.SubjectID != owner.ID || replacement.Plaintext == "" {
		t.Fatalf("replacement session = %#v", replacement.Session)
	}
	if _, err := sessions.Authenticate(ctx, oldSession.Plaintext); !errors.Is(err, identity.ErrUnauthorized) {
		t.Fatalf("old session authentication error = %v", err)
	}
	authenticated, err := sessions.Authenticate(ctx, replacement.Plaintext)
	if err != nil || authenticated.SubjectID != owner.ID {
		t.Fatalf("replacement authentication = %#v, %v", authenticated, err)
	}
	if _, err := exchange.Exchange(ctx, issued.Plaintext, time.Now().UTC().Add(time.Hour)); !errors.Is(err, identity.ErrUnauthorized) {
		t.Fatalf("replayed exchange error = %v", err)
	}
	var active int
	if err := db.QueryRowContext(ctx, `
SELECT count(*)
FROM independent_candidate_identity.sessions
WHERE subject_id = $1 AND status = 'active'`, string(owner.ID)).Scan(&active); err != nil {
		t.Fatal(err)
	}
	if active != 1 {
		t.Fatalf("active replacement sessions = %d, want 1", active)
	}
}

func assertConcurrentRecoveryConsume(t *testing.T, ctx context.Context, recovery *identity.RecoveryService, plaintext string, want identity.SubjectID) {
	t.Helper()
	const attempts = 12
	results := make(chan identity.SubjectID, attempts)
	errorsChannel := make(chan error, attempts)
	var group sync.WaitGroup
	for index := 0; index < attempts; index++ {
		group.Add(1)
		go func() {
			defer group.Done()
			subjectID, err := recovery.Consume(ctx, plaintext)
			results <- subjectID
			errorsChannel <- err
		}()
	}
	group.Wait()
	close(results)
	close(errorsChannel)
	successes, denials := 0, 0
	for err := range errorsChannel {
		switch {
		case err == nil:
			successes++
		case errors.Is(err, identity.ErrUnauthorized):
			denials++
		default:
			t.Fatalf("concurrent consume error = %v", err)
		}
	}
	for subjectID := range results {
		if subjectID != "" && subjectID != want {
			t.Fatalf("consume returned foreign subject %q", subjectID)
		}
	}
	if successes != 1 || denials != attempts-1 {
		t.Fatalf("concurrent consume: successes=%d denials=%d", successes, denials)
	}
}

func assertRecoveryRowStoresDigestOnly(t *testing.T, ctx context.Context, db *sql.DB, issued identity.IssuedRecoveryCredential) {
	t.Helper()
	var digest []byte
	var prefix string
	if err := db.QueryRowContext(ctx, `
SELECT token_digest, prefix
FROM independent_candidate_identity.account_recovery_credentials
WHERE token_digest = $1`, issued.Credential.TokenDigest[:]).Scan(&digest, &prefix); err != nil {
		t.Fatal(err)
	}
	wantDigest := sha256.Sum256([]byte(issued.Plaintext))
	if string(digest) != string(wantDigest[:]) || prefix != issued.Plaintext[:16] || string(digest) == issued.Plaintext {
		t.Fatal("recovery persistence did not retain only digest and safe prefix")
	}
}

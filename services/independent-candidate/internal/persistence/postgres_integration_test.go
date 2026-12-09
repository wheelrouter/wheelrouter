package persistence

import (
	"context"
	"database/sql"
	"errors"
	"net"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/accountregistration"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/registration"
	candidateruntime "github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/runtime"
)

const (
	candidateTestDatabaseEnv = "INDEPENDENT_CANDIDATE_TEST_DATABASE_URL"
	dropCandidateSchemaSQL   = `DROP SCHEMA IF EXISTS independent_candidate_identity CASCADE`
)

var forbiddenTestDatabaseMarkers = []string{
	"wheelrouter", "sub2api", "better_auth", "better-auth", "production", "main",
}

// TestPostgresCandidateLifecycle is intentionally opt-in. It never consults
// DATABASE_URL and performs no network or database work when the dedicated
// candidate test variable is absent.
func TestPostgresCandidateLifecycle(t *testing.T) {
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
		MaxOpenConnections: 8,
		MaxIdleConnections: 4,
		PingTimeout:        5 * time.Second,
	})
	if err != nil {
		t.Fatalf("construct isolated connection factory: %v", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	db, err := factory.Open(ctx)
	if err != nil {
		t.Fatalf("open isolated candidate database: %v", err)
	}

	assertConnectedDatabase(t, ctx, db, databaseName)
	resetCandidateSchema(t, ctx, db, databaseName)
	t.Cleanup(func() {
		defer db.Close()
		cleanupContext, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		resetCandidateSchema(t, cleanupContext, db, databaseName)
	})

	runner, err := NewMigrationRunner(db)
	if err != nil {
		t.Fatalf("construct candidate migration runner: %v", err)
	}
	if err := runner.Run(ctx); err != nil {
		t.Fatalf("first migration run: %v", err)
	}
	if err := runner.Run(ctx); err != nil {
		t.Fatalf("idempotent migration run: %v", err)
	}
	assertAppliedMigrationCount(t, ctx, db)

	subjectRepository, err := NewPostgresSubjectRepository(db)
	if err != nil {
		t.Fatalf("construct subject repository: %v", err)
	}
	keyRepository, err := NewPostgresAPIKeyRepository(db)
	if err != nil {
		t.Fatalf("construct key repository: %v", err)
	}
	subjects, err := identity.NewSubjectService(subjectRepository)
	if err != nil {
		t.Fatalf("construct subject service: %v", err)
	}
	keys, err := identity.NewAPIKeyService(keyRepository)
	if err != nil {
		t.Fatalf("construct key service: %v", err)
	}
	sessionRepository, err := NewPostgresSessionRepository(db)
	if err != nil {
		t.Fatalf("construct session repository: %v", err)
	}
	sessions, err := identity.NewSessionService(sessionRepository)
	if err != nil {
		t.Fatalf("construct session service: %v", err)
	}
	registrationRepository, err := NewPostgresRegistrationRepository(db)
	if err != nil {
		t.Fatalf("construct registration repository: %v", err)
	}
	registrations, err := registration.NewService(registrationRepository)
	if err != nil {
		t.Fatalf("construct registration service: %v", err)
	}
	registrationRequest := provisionRegistrationCredential(t, ctx, db)
	registered := assertConcurrentRegistration(t, ctx, registrations, registrationRequest)
	if _, err := registrations.Register(ctx, accountregistration.RegistrationRequest{
		Credential:     registrationRequest.Credential,
		IdempotencyKey: registrationRequest.IdempotencyKey + "-different",
		Version:        "v1",
	}); !errors.Is(err, registration.ErrRejected) {
		t.Fatalf("consumed credential with a different idempotency key error = %v, want rejected", err)
	}
	if _, err := subjects.Disable(ctx, registered.ID); err != nil {
		t.Fatalf("disable registered subject: %v", err)
	}
	replayed, err := registrations.Register(ctx, registrationRequest)
	if err != nil || replayed.ID != registered.ID || replayed.Status != identity.SubjectActive ||
		!replayed.CreatedAt.Equal(registered.CreatedAt) || replayed.DisabledAt != nil {
		t.Fatalf("registration replay after subject disable = %#v, error = %v", replayed, err)
	}
	assertRegistrationRows(t, ctx, db, registered.ID)

	subject, err := subjects.Create(ctx)
	if err != nil {
		t.Fatalf("create subject: %v", err)
	}
	assertSessionLifecycle(t, ctx, db, subjects, sessions, sessionRepository, subject.ID)
	assertConcurrentSessionLimit(t, ctx, db, subjects, sessions)

	chatScope, err := identity.ParseScope("chat:completions")
	if err != nil {
		t.Fatalf("parse scope: %v", err)
	}
	policy := identity.AccessPolicy{Scopes: identity.ScopeGrant{Values: []identity.Scope{chatScope}}}
	created, err := keys.Create(ctx, subject.ID, policy)
	if err != nil {
		t.Fatalf("create API key: %v", err)
	}
	authorized, err := keys.Authenticate(ctx, created.Plaintext, identity.AuthenticationRequirements{
		RequiredScope: chatScope, Model: "integration/model", EstimatedCostMicroUSD: 1,
	})
	if err != nil || authorized.SubjectID != subject.ID || authorized.ID != created.Key.ID {
		t.Fatalf("authenticate created key: authorized=%+v error=%v", authorized, err)
	}

	assertConcurrentRevocation(t, ctx, keys, subject.ID, created.Key.ID)
	if _, err := keys.Authenticate(ctx, created.Plaintext, identity.AuthenticationRequirements{RequiredScope: chatScope}); !errors.Is(err, identity.ErrUnauthorized) {
		t.Fatalf("revoked key authentication error = %v, want unauthorized", err)
	}

	keyBeforeDisable, err := keys.Create(ctx, subject.ID, policy)
	if err != nil {
		t.Fatalf("create pre-disable API key: %v", err)
	}
	sessionBeforeDisable, err := sessions.Create(ctx, subject.ID, time.Now().UTC().Truncate(time.Microsecond).Add(time.Hour))
	if err != nil {
		t.Fatalf("create pre-disable session: %v", err)
	}
	assertConcurrentDisable(t, ctx, subjects, subject.ID)
	if _, err := keys.Authenticate(ctx, keyBeforeDisable.Plaintext, identity.AuthenticationRequirements{RequiredScope: chatScope}); !errors.Is(err, identity.ErrUnauthorized) {
		t.Fatalf("disabled subject authentication error = %v, want unauthorized", err)
	}
	if _, err := keys.Create(ctx, subject.ID, policy); !errors.Is(err, identity.ErrServiceUnavailable) {
		t.Fatalf("key creation for disabled subject error = %v, want unavailable", err)
	}
	if _, err := sessions.Authenticate(ctx, sessionBeforeDisable.Plaintext); !errors.Is(err, identity.ErrUnauthorized) {
		t.Fatalf("disabled subject session authentication error = %v, want unauthorized", err)
	}
	if _, err := sessions.Create(ctx, subject.ID, time.Now().UTC().Add(time.Hour)); !errors.Is(err, identity.ErrUnauthorized) {
		t.Fatalf("session creation for disabled subject error = %v, want unauthorized", err)
	}
}

func assertConcurrentSessionLimit(
	t *testing.T,
	ctx context.Context,
	db *sql.DB,
	subjects *identity.SubjectService,
	sessions *identity.SessionService,
) {
	t.Helper()
	owner, err := subjects.Create(ctx)
	if err != nil {
		t.Fatalf("create session-limit subject: %v", err)
	}
	other, err := subjects.Create(ctx)
	if err != nil {
		t.Fatalf("create session-limit isolation subject: %v", err)
	}

	const attempts = maxActiveSessionsPerSubject + 16
	errorsSeen := make(chan error, attempts)
	var group sync.WaitGroup
	for index := 0; index < attempts; index++ {
		group.Add(1)
		go func() {
			defer group.Done()
			_, createErr := sessions.Create(ctx, owner.ID, time.Now().UTC().Add(time.Hour))
			errorsSeen <- createErr
		}()
	}
	group.Wait()
	close(errorsSeen)

	succeeded, limited := 0, 0
	for createErr := range errorsSeen {
		switch {
		case createErr == nil:
			succeeded++
		case errors.Is(createErr, identity.ErrSessionLimitReached):
			limited++
		default:
			t.Fatalf("concurrent session-limit create: %v", createErr)
		}
	}
	if succeeded != maxActiveSessionsPerSubject || limited != attempts-maxActiveSessionsPerSubject {
		t.Fatalf("session limit results: succeeded=%d limited=%d", succeeded, limited)
	}

	var activeCount int
	if err := db.QueryRowContext(ctx, `
SELECT count(*)
FROM independent_candidate_identity.sessions
WHERE subject_id = $1 AND status = 'active' AND revoked_at IS NULL AND expires_at > CURRENT_TIMESTAMP`, string(owner.ID)).Scan(&activeCount); err != nil {
		t.Fatalf("count active limited sessions: %v", err)
	}
	if activeCount != maxActiveSessionsPerSubject {
		t.Fatalf("persisted active sessions = %d, want %d", activeCount, maxActiveSessionsPerSubject)
	}

	if _, err := sessions.Create(ctx, other.ID, time.Now().UTC().Add(time.Hour)); err != nil {
		t.Fatalf("session limit crossed subject boundary: %v", err)
	}
	if err := sessions.RevokeAll(ctx, owner.ID); err != nil {
		t.Fatalf("release session capacity: %v", err)
	}
	if _, err := sessions.Create(ctx, owner.ID, time.Now().UTC().Add(time.Hour)); err != nil {
		t.Fatalf("create after revocation released capacity: %v", err)
	}
}

func assertSessionLifecycle(
	t *testing.T,
	ctx context.Context,
	db *sql.DB,
	subjects *identity.SubjectService,
	sessions *identity.SessionService,
	repository *PostgresSessionRepository,
	subjectID identity.SubjectID,
) {
	t.Helper()
	expiresAt := time.Now().UTC().Truncate(time.Microsecond).Add(time.Hour)
	created, err := sessions.Create(ctx, subjectID, expiresAt)
	if err != nil {
		t.Fatalf("create session: %v", err)
	}
	authenticated, err := sessions.Authenticate(ctx, created.Plaintext)
	if err != nil || authenticated.ID != created.Session.ID || authenticated.SubjectID != subjectID {
		t.Fatalf("authenticate created session: authenticated=%+v error=%v", authenticated, err)
	}
	if _, err := repository.FindActiveByTokenDigest(ctx, created.Session.TokenDigest, expiresAt.Add(-time.Microsecond)); err != nil {
		t.Fatalf("session unavailable immediately before expiry: %v", err)
	}
	if _, err := repository.FindActiveByTokenDigest(ctx, created.Session.TokenDigest, expiresAt); !errors.Is(err, identity.ErrRepositoryNotFound) {
		t.Fatalf("session expiry boundary error = %v, want not found", err)
	}
	assertConcurrentSessionRevocation(t, ctx, sessions, subjectID, created.Session.ID)
	if _, err := sessions.Authenticate(ctx, created.Plaintext); !errors.Is(err, identity.ErrUnauthorized) {
		t.Fatalf("revoked session authentication error = %v, want unauthorized", err)
	}

	first, err := sessions.Create(ctx, subjectID, expiresAt)
	if err != nil {
		t.Fatalf("create first subject-scoped session: %v", err)
	}
	second, err := sessions.Create(ctx, subjectID, expiresAt)
	if err != nil {
		t.Fatalf("create second subject-scoped session: %v", err)
	}
	otherSubject, err := subjects.Create(ctx)
	if err != nil {
		t.Fatalf("create other session subject: %v", err)
	}
	foreign, err := sessions.Create(ctx, otherSubject.ID, expiresAt)
	if err != nil {
		t.Fatalf("create foreign session: %v", err)
	}

	firstRevoked, err := sessions.Revoke(ctx, subjectID, first.Session.ID)
	if err != nil || firstRevoked.RevokedAt == nil {
		t.Fatalf("seed first session revocation: %#v, %v", firstRevoked, err)
	}
	assertConcurrentSessionRevokeAll(t, ctx, sessions, subjectID)
	firstStatus, firstRevokedAt := loadSessionLifecycle(t, ctx, db, first.Session.ID)
	secondStatus, secondRevokedAt := loadSessionLifecycle(t, ctx, db, second.Session.ID)
	foreignStatus, foreignRevokedAt := loadSessionLifecycle(t, ctx, db, foreign.Session.ID)
	if firstStatus != identity.SessionRevoked || firstRevokedAt == nil || !firstRevokedAt.Equal(*firstRevoked.RevokedAt) {
		t.Fatalf("revoke-all changed first revoke timestamp: status=%s at=%v want=%v", firstStatus, firstRevokedAt, firstRevoked.RevokedAt)
	}
	if secondStatus != identity.SessionRevoked || secondRevokedAt == nil {
		t.Fatalf("revoke-all did not revoke active owned session: status=%s at=%v", secondStatus, secondRevokedAt)
	}
	if foreignStatus != identity.SessionActive || foreignRevokedAt != nil {
		t.Fatalf("revoke-all changed foreign session: status=%s at=%v", foreignStatus, foreignRevokedAt)
	}
	if err := sessions.RevokeAll(ctx, subjectID); err != nil {
		t.Fatalf("repeat revoke-all: %v", err)
	}
	_, firstAfterRepeat := loadSessionLifecycle(t, ctx, db, first.Session.ID)
	_, secondAfterRepeat := loadSessionLifecycle(t, ctx, db, second.Session.ID)
	if firstAfterRepeat == nil || secondAfterRepeat == nil || !firstAfterRepeat.Equal(*firstRevokedAt) || !secondAfterRepeat.Equal(*secondRevokedAt) {
		t.Fatalf("repeat revoke-all changed timestamps: first=%v second=%v", firstAfterRepeat, secondAfterRepeat)
	}
	if _, err := sessions.Authenticate(ctx, first.Plaintext); !errors.Is(err, identity.ErrUnauthorized) {
		t.Fatalf("first subject session remains authenticated: %v", err)
	}
	if _, err := sessions.Authenticate(ctx, second.Plaintext); !errors.Is(err, identity.ErrUnauthorized) {
		t.Fatalf("second subject session remains authenticated: %v", err)
	}
	if authenticated, err := sessions.Authenticate(ctx, foreign.Plaintext); err != nil || authenticated.SubjectID != otherSubject.ID {
		t.Fatalf("foreign subject session affected: authenticated=%#v error=%v", authenticated, err)
	}
}

func assertConcurrentSessionRevocation(t *testing.T, ctx context.Context, service *identity.SessionService, subjectID identity.SubjectID, sessionID identity.SessionID) {
	t.Helper()
	const attempts = 8
	results := make(chan identity.SessionSummary, attempts)
	errorsChannel := make(chan error, attempts)
	var group sync.WaitGroup
	for index := 0; index < attempts; index++ {
		group.Add(1)
		go func() {
			defer group.Done()
			summary, err := service.Revoke(ctx, subjectID, sessionID)
			results <- summary
			errorsChannel <- err
		}()
	}
	group.Wait()
	close(results)
	close(errorsChannel)
	for err := range errorsChannel {
		if err != nil {
			t.Errorf("concurrent session revoke: %v", err)
		}
	}
	var first *time.Time
	for summary := range results {
		if summary.RevokedAt == nil {
			t.Fatal("concurrent session revoke returned no timestamp")
		}
		if first == nil {
			value := *summary.RevokedAt
			first = &value
		} else if !summary.RevokedAt.Equal(*first) {
			t.Fatal("concurrent session revoke did not preserve first timestamp")
		}
	}
}

func assertConcurrentSessionRevokeAll(t *testing.T, ctx context.Context, service *identity.SessionService, subjectID identity.SubjectID) {
	t.Helper()
	const attempts = 8
	errorsChannel := make(chan error, attempts)
	var group sync.WaitGroup
	for index := 0; index < attempts; index++ {
		group.Add(1)
		go func() {
			defer group.Done()
			errorsChannel <- service.RevokeAll(ctx, subjectID)
		}()
	}
	group.Wait()
	close(errorsChannel)
	for err := range errorsChannel {
		if err != nil {
			t.Errorf("concurrent session revoke-all: %v", err)
		}
	}
}

func loadSessionLifecycle(t *testing.T, ctx context.Context, db *sql.DB, sessionID identity.SessionID) (identity.SessionStatus, *time.Time) {
	t.Helper()
	var status string
	var revokedAt sql.NullTime
	if err := db.QueryRowContext(ctx, `
SELECT status, revoked_at
FROM independent_candidate_identity.sessions
WHERE id = $1`, string(sessionID)).Scan(&status, &revokedAt); err != nil {
		t.Fatalf("inspect session lifecycle: %v", err)
	}
	if !revokedAt.Valid {
		return identity.SessionStatus(status), nil
	}
	value := revokedAt.Time.UTC()
	return identity.SessionStatus(status), &value
}

func provisionRegistrationCredential(t *testing.T, ctx context.Context, db *sql.DB) accountregistration.RegistrationRequest {
	t.Helper()
	repository, err := NewPostgresRegistrationCredentialRepository(db)
	if err != nil {
		t.Fatalf("construct registration credential repository: %v", err)
	}
	issuer, err := registration.NewCredentialIssuer(repository)
	if err != nil {
		t.Fatalf("construct registration credential issuer: %v", err)
	}
	issued, err := issuer.Issue(ctx, time.Hour)
	if err != nil {
		t.Fatalf("issue one-time registration credential: %v", err)
	}
	return accountregistration.RegistrationRequest{
		Credential: issued.Plaintext, IdempotencyKey: "candidate-integration-registration-81818181", Version: "v1",
	}
}

func assertConcurrentRegistration(t *testing.T, ctx context.Context, service *registration.Service, request accountregistration.RegistrationRequest) identity.SubjectSummary {
	t.Helper()
	const attempts = 8
	results := make(chan identity.SubjectSummary, attempts)
	errorsChannel := make(chan error, attempts)
	var group sync.WaitGroup
	for index := 0; index < attempts; index++ {
		group.Add(1)
		go func() {
			defer group.Done()
			summary, err := service.Register(ctx, request)
			results <- summary
			errorsChannel <- err
		}()
	}
	group.Wait()
	close(results)
	close(errorsChannel)
	for err := range errorsChannel {
		if err != nil {
			t.Fatalf("concurrent registration: %v", err)
		}
	}
	var first identity.SubjectSummary
	for summary := range results {
		if first.ID == "" {
			first = summary
			continue
		}
		if summary.ID != first.ID || summary.Status != first.Status || !summary.CreatedAt.Equal(first.CreatedAt) || summary.DisabledAt != nil {
			t.Fatalf("concurrent registration returned unstable summary: first=%#v current=%#v", first, summary)
		}
	}
	if first.ID == "" || first.Status != identity.SubjectActive || first.DisabledAt != nil {
		t.Fatalf("concurrent registration returned invalid summary: %#v", first)
	}
	return first
}

func assertRegistrationRows(t *testing.T, ctx context.Context, db *sql.DB, subjectID identity.SubjectID) {
	t.Helper()
	var subjectCount, receiptCount, consumedCount int
	if err := db.QueryRowContext(ctx, `
SELECT
    (SELECT count(*) FROM independent_candidate_identity.subjects WHERE id = $1),
    (SELECT count(*) FROM independent_candidate_identity.registration_receipts WHERE subject_id = $1),
    (SELECT count(*) FROM independent_candidate_identity.registration_credentials WHERE subject_id = $1 AND status = 'consumed')`,
		string(subjectID)).Scan(&subjectCount, &receiptCount, &consumedCount); err != nil {
		t.Fatalf("inspect registration rows: %v", err)
	}
	if subjectCount != 1 || receiptCount != 1 || consumedCount != 1 {
		t.Fatalf("registration rows: subjects=%d receipts=%d consumed_credentials=%d", subjectCount, receiptCount, consumedCount)
	}
}

func TestCandidateTestDatabaseURLGuard(t *testing.T) {
	accepted := []string{
		"postgres://candidate:secret@127.0.0.1:5432/candidate_test",
		"postgresql://candidate:secret@localhost/smoke_db?sslmode=disable",
		"postgres://candidate:secret@[::1]:5432/test_db?connect_timeout=5&application_name=independent-candidate-integration",
	}
	for _, raw := range accepted {
		if _, err := validateCandidateTestDatabaseURL(raw); err != nil {
			t.Errorf("expected safe URL to pass: %v", err)
		}
	}
	rejected := []string{
		"postgres://candidate:secret@db.example.com/candidate_test",
		"postgres://candidate:secret@127.0.0.1/wheelrouter_test",
		"postgres://candidate:secret@127.0.0.1/candidate_test?search_path=public",
		"postgres://candidate:secret@127.0.0.1/candidate_test?sslmode=disable&sslmode=require",
		"postgres://candidate:secret@127.0.0.1/development",
		"postgres://candidate:secret@127.0.0.1/candidate%5ftest",
	}
	for _, raw := range rejected {
		if _, err := validateCandidateTestDatabaseURL(raw); err == nil {
			t.Errorf("expected unsafe URL to be rejected")
		}
	}
}

func validateCandidateTestDatabaseURL(raw string) (string, error) {
	if raw == "" || strings.TrimSpace(raw) != raw {
		return "", errors.New("URL must be non-empty and unpadded")
	}
	parsed, err := url.Parse(raw)
	if err != nil || (parsed.Scheme != "postgres" && parsed.Scheme != "postgresql") || parsed.Fragment != "" {
		return "", errors.New("URL must be PostgreSQL without a fragment")
	}
	host := strings.ToLower(parsed.Hostname())
	address := net.ParseIP(host)
	if host != "localhost" && (address == nil || !address.IsLoopback()) {
		return "", errors.New("host must be loopback")
	}
	if port := parsed.Port(); port != "" {
		value, err := strconv.Atoi(port)
		if err != nil || value < 1 || value > 65535 {
			return "", errors.New("port is invalid")
		}
	}
	if parsed.RawPath != "" || parsed.Path == "" || parsed.Path == "/" || strings.Count(strings.TrimPrefix(parsed.Path, "/"), "/") != 0 {
		return "", errors.New("database name must be one unescaped path segment")
	}
	databaseName := strings.TrimPrefix(parsed.Path, "/")
	normalizedName := strings.ToLower(databaseName)
	if !strings.Contains(normalizedName, "test") && !strings.Contains(normalizedName, "smoke") && !strings.Contains(normalizedName, "candidate") {
		return "", errors.New("database name is not test-specific")
	}
	for _, marker := range forbiddenTestDatabaseMarkers {
		if strings.Contains(normalizedName, marker) {
			return "", errors.New("database name resembles a shared database")
		}
	}
	query, err := url.ParseQuery(parsed.RawQuery)
	if err != nil {
		return "", errors.New("query is invalid")
	}
	for key, values := range query {
		if len(values) != 1 {
			return "", errors.New("query parameters must be unique")
		}
		switch key {
		case "sslmode":
			if values[0] != "disable" {
				return "", errors.New("sslmode must be disable for loopback integration")
			}
		case "connect_timeout":
			seconds, err := strconv.Atoi(values[0])
			if err != nil || seconds < 1 || seconds > 30 {
				return "", errors.New("connect_timeout is invalid")
			}
		case "application_name":
			if values[0] != "independent-candidate-integration" {
				return "", errors.New("application_name is invalid")
			}
		default:
			return "", errors.New("query parameter is not allowed")
		}
	}
	return databaseName, nil
}

func candidateIntegrationResources(t *testing.T, databaseURL string) candidateruntime.ResourceConfig {
	t.Helper()
	values := map[string]string{
		"INDEPENDENT_CANDIDATE_DATABASE_URL":                   databaseURL,
		"INDEPENDENT_CANDIDATE_REDIS_URL":                      "redis://127.0.0.1:16379/14",
		"INDEPENDENT_CANDIDATE_STORAGE_NAMESPACE":              "candidate.integration.storage",
		"INDEPENDENT_CANDIDATE_COOKIE_NAME":                    "candidate_integration_session",
		"INDEPENDENT_CANDIDATE_SESSION_SECRET":                 "candidate-integration-session-secret-6f1ad5c9",
		"INDEPENDENT_CANDIDATE_PAYMENT_WEBHOOK_NAMESPACE":      "candidate.integration.payment.webhooks",
		"INDEPENDENT_CANDIDATE_PAYMENT_IDEMPOTENCY_NAMESPACE":  "candidate.integration.payment.idempotency",
		"INDEPENDENT_CANDIDATE_PROVIDER_SIDE_EFFECT_NAMESPACE": "candidate.integration.providers",
	}
	resources, err := candidateruntime.ParseResourceConfig(func(key string) string { return values[key] }, nil)
	if err != nil {
		t.Fatalf("construct isolated candidate resources: %v", err)
	}
	return resources
}

func assertConnectedDatabase(t *testing.T, ctx context.Context, db *sql.DB, expected string) {
	t.Helper()
	var actual string
	if err := db.QueryRowContext(ctx, `SELECT current_database()`).Scan(&actual); err != nil {
		t.Fatalf("verify connected database: %v", err)
	}
	if actual != expected {
		t.Fatalf("connected database mismatch: got %q, want explicitly validated test database", actual)
	}
}

func resetCandidateSchema(t *testing.T, ctx context.Context, db *sql.DB, expectedDatabase string) {
	t.Helper()
	assertConnectedDatabase(t, ctx, db, expectedDatabase)
	if candidateSchema != "independent_candidate_identity" || dropCandidateSchemaSQL != `DROP SCHEMA IF EXISTS independent_candidate_identity CASCADE` {
		t.Fatal("candidate cleanup target failed static guard")
	}
	if _, err := db.ExecContext(ctx, dropCandidateSchemaSQL); err != nil {
		t.Fatalf("clean candidate schema: %v", err)
	}
}

func assertAppliedMigrationCount(t *testing.T, ctx context.Context, db *sql.DB) {
	t.Helper()
	migrations, err := LoadEmbeddedMigrations()
	if err != nil {
		t.Fatalf("load migrations: %v", err)
	}
	var count int
	if err := db.QueryRowContext(ctx, `SELECT count(*) FROM independent_candidate_identity.schema_migrations`).Scan(&count); err != nil {
		t.Fatalf("count applied migrations: %v", err)
	}
	if count != len(migrations) {
		t.Fatalf("applied migration count = %d, want %d", count, len(migrations))
	}
}

func assertConcurrentRevocation(t *testing.T, ctx context.Context, service *identity.APIKeyService, subjectID identity.SubjectID, keyID identity.KeyID) {
	t.Helper()
	const attempts = 8
	results := make(chan identity.APIKeySummary, attempts)
	errorsChannel := make(chan error, attempts)
	var group sync.WaitGroup
	for index := 0; index < attempts; index++ {
		group.Add(1)
		go func() {
			defer group.Done()
			summary, err := service.Revoke(ctx, subjectID, keyID)
			results <- summary
			errorsChannel <- err
		}()
	}
	group.Wait()
	close(results)
	close(errorsChannel)
	for err := range errorsChannel {
		if err != nil {
			t.Errorf("concurrent revoke: %v", err)
		}
	}
	var first *time.Time
	for summary := range results {
		if summary.RevokedAt == nil {
			t.Fatal("concurrent revoke returned no timestamp")
		}
		if first == nil {
			value := *summary.RevokedAt
			first = &value
		} else if !summary.RevokedAt.Equal(*first) {
			t.Fatal("concurrent revoke did not preserve first timestamp")
		}
	}
}

func assertConcurrentDisable(t *testing.T, ctx context.Context, service *identity.SubjectService, subjectID identity.SubjectID) {
	t.Helper()
	const attempts = 8
	results := make(chan identity.SubjectSummary, attempts)
	errorsChannel := make(chan error, attempts)
	var group sync.WaitGroup
	for index := 0; index < attempts; index++ {
		group.Add(1)
		go func() {
			defer group.Done()
			summary, err := service.Disable(ctx, subjectID)
			results <- summary
			errorsChannel <- err
		}()
	}
	group.Wait()
	close(results)
	close(errorsChannel)
	for err := range errorsChannel {
		if err != nil {
			t.Errorf("concurrent disable: %v", err)
		}
	}
	var first *time.Time
	for summary := range results {
		if summary.DisabledAt == nil {
			t.Fatal("concurrent disable returned no timestamp")
		}
		if first == nil {
			value := *summary.DisabledAt
			first = &value
		} else if !summary.DisabledAt.Equal(*first) {
			t.Fatal("concurrent disable did not preserve first timestamp")
		}
	}
}

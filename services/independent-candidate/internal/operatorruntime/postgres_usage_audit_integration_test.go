package operatorruntime

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"reflect"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/persistence"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/runtime"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageaudithttp"
)

const operatorTestDatabaseEnv = "INDEPENDENT_CANDIDATE_TEST_DATABASE_URL"

type integrationOperatorAuthenticator struct {
	want  string
	calls atomic.Int64
}

func (authenticator *integrationOperatorAuthenticator) AuthenticateOperator(_ context.Context, evidence usageaudithttp.AuthenticationEvidence) error {
	_, err := authenticator.AuthenticateOperatorPrincipal(context.Background(), evidence)
	return err
}

func (authenticator *integrationOperatorAuthenticator) AuthenticateOperatorPrincipal(_ context.Context, evidence usageaudithttp.AuthenticationEvidence) (string, error) {
	authenticator.calls.Add(1)
	if len(evidence.Authorization) != 1 || subtle.ConstantTimeCompare([]byte(evidence.Authorization[0]), []byte(authenticator.want)) != 1 {
		return "", errors.New("operator authentication failed")
	}
	return "operator_integration", nil
}

type integrationDecisionIDResolver struct{}

func (integrationDecisionIDResolver) ResolveDecisionID(_ context.Context, principal, idempotencyKey string) (string, error) {
	digest := sha256.Sum256([]byte(principal + "\x00" + idempotencyKey))
	return "decision_" + hex.EncodeToString(digest[:16]), nil
}

type auditHTTPPage struct {
	Data []struct {
		RequestID string `json:"request_id"`
		Action    string `json:"action"`
	} `json:"data"`
	NextCursor string `json:"next_cursor"`
}

type auditRowSnapshot struct {
	RequestID string
	State     string
	AttemptID string
	Provider  string
	Version   int64
	UpdatedAt time.Time
	Xmin      string
}

func TestPostgresOperatorHTTPAuditsAndRecoversUsageWithoutProviderReplay(t *testing.T) {
	raw, exists := os.LookupEnv(operatorTestDatabaseEnv)
	if !exists || strings.TrimSpace(raw) == "" {
		t.Skip(operatorTestDatabaseEnv + " is not set")
	}
	databaseName, err := validateOperatorTestDatabaseURL(raw)
	if err != nil {
		t.Fatalf("%s rejected: %v", operatorTestDatabaseEnv, err)
	}
	resources := operatorIntegrationResources(t, raw)
	factory, err := persistence.NewPostgresConnectionFactory(resources, persistence.PostgresPoolConfig{
		MaxOpenConnections: 4, MaxIdleConnections: 2, PingTimeout: 5 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	database, err := factory.Open(ctx)
	if err != nil {
		t.Fatal(err)
	}
	assertOperatorDatabase(t, ctx, database, databaseName)
	resetOperatorSchema(t, ctx, database, databaseName)
	t.Cleanup(func() {
		defer database.Close()
		cleanup, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		resetOperatorSchema(t, cleanup, database, databaseName)
	})
	runner, err := persistence.NewMigrationRunner(database)
	if err != nil {
		t.Fatal(err)
	}
	if err := runner.Run(ctx); err != nil {
		t.Fatal(err)
	}

	asOf := time.Now().UTC().Truncate(time.Microsecond)
	seedOperatorAuditRows(t, ctx, database, asOf)
	before := operatorAuditSnapshot(t, ctx, database)
	authenticator := &integrationOperatorAuthenticator{want: "Operator integration-proof"}
	composition, err := NewPostgresOperatorComposition(database, PostgresOperatorDependencies{
		Authenticator: authenticator, DecisionIDs: integrationDecisionIDResolver{}, ManualReviewAfter: 30 * time.Minute, Now: func() time.Time { return asOf },
	})
	if err != nil {
		t.Fatal(err)
	}

	for _, authorization := range []string{"", "Bearer ordinary-api-key"} {
		request := httptest.NewRequest(http.MethodGet, usageaudithttp.CollectionPath, nil)
		if authorization != "" {
			request.Header.Set("Authorization", authorization)
		}
		request.Header.Set("Cookie", "candidate_session=ordinary-session")
		response := httptest.NewRecorder()
		composition.Handler.ServeHTTP(response, request)
		if response.Code != http.StatusUnauthorized {
			t.Fatalf("ordinary credential status=%d body=%q", response.Code, response.Body.String())
		}
	}

	first := requestOperatorAuditPage(t, composition.Handler, "?limit=1")
	if len(first.Data) != 1 || first.Data[0].RequestID != "request_operator_old" || first.Data[0].Action != "manual_review" || first.NextCursor == "" {
		t.Fatalf("first page=%#v", first)
	}
	second := requestOperatorAuditPage(t, composition.Handler, "?limit=1&cursor="+url.QueryEscape(first.NextCursor))
	if len(second.Data) != 1 || second.Data[0].RequestID != "request_operator_new" || second.Data[0].Action != "wait" || second.NextCursor != "" {
		t.Fatalf("second page=%#v", second)
	}
	if authenticator.calls.Load() != 4 {
		t.Fatalf("operator authenticator calls=%d", authenticator.calls.Load())
	}
	after := operatorAuditSnapshot(t, ctx, database)
	if !reflect.DeepEqual(after, before) {
		t.Fatalf("operator reads mutated usage facts\nbefore=%#v\nafter=%#v", before, after)
	}

	assertOperatorMutationHTTP(t, ctx, database, composition.Handler)
	// The composition has no provider dependency or dispatch/retry surface;
	// reads and recoveries are satisfied solely by PostgreSQL repositories.
}

func assertOperatorMutationHTTP(t *testing.T, ctx context.Context, database *sql.DB, handler http.Handler) {
	t.Helper()
	ordinary := httptest.NewRequest(http.MethodPost, usageaudithttp.RecoveryPath, strings.NewReader(`{"request_id":"request_operator_old","attempt_id":"attempt_request_operator_old","decision":"release","reason_code":"forged"}`))
	ordinary.Header.Set("Authorization", "Bearer ordinary-api-key")
	ordinary.Header.Set("Cookie", "candidate_session=ordinary-session")
	ordinary.Header.Set("Content-Type", "application/json")
	ordinary.Header.Set("Idempotency-Key", "ordinary-credential")
	ordinaryResponse := httptest.NewRecorder()
	handler.ServeHTTP(ordinaryResponse, ordinary)
	if ordinaryResponse.Code != http.StatusUnauthorized {
		t.Fatalf("ordinary mutation status=%d body=%q", ordinaryResponse.Code, ordinaryResponse.Body.String())
	}

	settleBody := `{"request_id":"request_operator_old","attempt_id":"attempt_request_operator_old","decision":"settle","reason_code":"verified_receipt","receipt":{"receipt_id":"receipt_http","provider_request_id":"provider_http","input_tokens":7,"output_tokens":3,"actual_micro_usd":600}}`
	first := requestOperatorRecovery(t, handler, "settle-old", settleBody)
	second := requestOperatorRecovery(t, handler, "settle-old", settleBody)
	if first.Code != http.StatusOK || second.Code != http.StatusOK || first.Body.String() != second.Body.String() {
		t.Fatalf("idempotent settle first=%d %q second=%d %q", first.Code, first.Body.String(), second.Code, second.Body.String())
	}
	release := requestOperatorRecovery(t, handler, "release-new", `{"request_id":"request_operator_new","attempt_id":"attempt_request_operator_new","decision":"release","reason_code":"verified_no_usage"}`)
	if release.Code != http.StatusOK {
		t.Fatalf("release status=%d body=%q", release.Code, release.Body.String())
	}
	seedOperatorPendingRow(t, ctx, database, "request_operator_conflict", "attempt_operator_conflict", time.Now().UTC())

	type result struct {
		status int
		body   string
	}
	results := make(chan result, 2)
	var group sync.WaitGroup
	for _, fixture := range []struct {
		key  string
		body string
	}{
		{key: "conflict-settle", body: `{"request_id":"request_operator_conflict","attempt_id":"attempt_operator_conflict","decision":"settle","reason_code":"verified_receipt","receipt":{"receipt_id":"receipt_conflict","input_tokens":1,"output_tokens":1,"actual_micro_usd":500}}`},
		{key: "conflict-release", body: `{"request_id":"request_operator_conflict","attempt_id":"attempt_operator_conflict","decision":"release","reason_code":"verified_no_usage"}`},
	} {
		fixture := fixture
		group.Add(1)
		go func() {
			defer group.Done()
			request := httptest.NewRequest(http.MethodPost, usageaudithttp.RecoveryPath, strings.NewReader(fixture.body))
			request.Header.Set("Authorization", "Operator integration-proof")
			request.Header.Set("Content-Type", "application/json")
			request.Header.Set("Idempotency-Key", fixture.key)
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			results <- result{status: response.Code, body: response.Body.String()}
		}()
	}
	group.Wait()
	close(results)
	successes, conflicts := 0, 0
	for outcome := range results {
		switch outcome.status {
		case http.StatusOK:
			successes++
		case http.StatusConflict:
			conflicts++
		default:
			t.Errorf("unexpected conflict outcome status=%d body=%q", outcome.status, outcome.body)
		}
	}
	if successes != 1 || conflicts != 1 {
		t.Fatalf("concurrent mutation successes=%d conflicts=%d", successes, conflicts)
	}

	var settledState, settledProvider string
	var settlementAmount sql.NullInt64
	if err := database.QueryRowContext(ctx, `SELECT state, provider, settled_micro_usd FROM independent_candidate_identity.usage_ledger_records WHERE request_id = 'request_operator_old'`).Scan(&settledState, &settledProvider, &settlementAmount); err != nil {
		t.Fatal(err)
	}
	if settledState != "settled" || settledProvider != "private-provider" || !settlementAmount.Valid || settlementAmount.Int64 != 600 {
		t.Fatalf("settled state=%q provider=%q amount=%#v", settledState, settledProvider, settlementAmount)
	}
	var releaseState, releaseProvider string
	if err := database.QueryRowContext(ctx, `SELECT state, provider FROM independent_candidate_identity.usage_ledger_records WHERE request_id = 'request_operator_new'`).Scan(&releaseState, &releaseProvider); err != nil {
		t.Fatal(err)
	}
	if releaseState != "released" || releaseProvider != "private-provider" {
		t.Fatalf("release state=%q provider=%q", releaseState, releaseProvider)
	}
	var decisions int
	if err := database.QueryRowContext(ctx, `SELECT count(*) FROM independent_candidate_identity.usage_operator_decisions`).Scan(&decisions); err != nil || decisions != 3 {
		t.Fatalf("decision count=%d err=%v", decisions, err)
	}
}

func requestOperatorRecovery(t *testing.T, handler http.Handler, idempotencyKey, body string) *httptest.ResponseRecorder {
	t.Helper()
	request := httptest.NewRequest(http.MethodPost, usageaudithttp.RecoveryPath, strings.NewReader(body))
	request.Header.Set("Authorization", "Operator integration-proof")
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Idempotency-Key", idempotencyKey)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("cache control=%q", response.Header().Get("Cache-Control"))
	}
	return response
}

func seedOperatorPendingRow(t *testing.T, ctx context.Context, database *sql.DB, requestID, attemptID string, updatedAt time.Time) {
	t.Helper()
	if _, err := database.ExecContext(ctx, `
INSERT INTO independent_candidate_identity.usage_ledger_records
    (request_id, subject_id, key_id, model, reserved_micro_usd, state, attempt_id, provider, created_at, updated_at)
VALUES ($1, 'sub_11111111111111111111111111111111', 'key_22222222222222222222222222222222',
        'vendor/operator-model', 700, 'pending', $2, 'private-provider', $3, $3)`, requestID, attemptID, updatedAt); err != nil {
		t.Fatal(err)
	}
}

func requestOperatorAuditPage(t *testing.T, handler http.Handler, suffix string) auditHTTPPage {
	t.Helper()
	request := httptest.NewRequest(http.MethodGet, usageaudithttp.CollectionPath+suffix, nil)
	request.Header.Set("Authorization", "Operator integration-proof")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK {
		t.Fatalf("operator request status=%d body=%q", response.Code, response.Body.String())
	}
	body := response.Body.String()
	for _, forbidden := range []string{"subject_id", "key_id", "provider", "receipt", "raw_error"} {
		if strings.Contains(strings.ToLower(body), forbidden) {
			t.Fatalf("operator response leaked %q: %s", forbidden, body)
		}
	}
	var page auditHTTPPage
	if err := json.Unmarshal([]byte(body), &page); err != nil {
		t.Fatal(err)
	}
	return page
}

func seedOperatorAuditRows(t *testing.T, ctx context.Context, database *sql.DB, asOf time.Time) {
	t.Helper()
	const subjectID = "sub_11111111111111111111111111111111"
	const keyID = "key_22222222222222222222222222222222"
	if _, err := database.ExecContext(ctx, `
INSERT INTO independent_candidate_identity.subjects (id, created_at) VALUES ($1, $2)`,
		subjectID, asOf.Add(-3*time.Hour)); err != nil {
		t.Fatal(err)
	}
	if _, err := database.ExecContext(ctx, `
INSERT INTO independent_candidate_identity.api_keys
    (id, subject_id, prefix, secret_digest, scope_all, scopes, created_at)
VALUES ($1, $2, 'auditprefix00001', $3, true, '[]'::jsonb, $4)`,
		keyID, subjectID, bytes.Repeat([]byte{0x11}, 32), asOf.Add(-3*time.Hour)); err != nil {
		t.Fatal(err)
	}
	for _, fixture := range []struct {
		requestID string
		updatedAt time.Time
	}{
		{requestID: "request_operator_old", updatedAt: asOf.Add(-2 * time.Hour)},
		{requestID: "request_operator_new", updatedAt: asOf.Add(-5 * time.Minute)},
	} {
		if _, err := database.ExecContext(ctx, `
INSERT INTO independent_candidate_identity.usage_ledger_records
    (request_id, subject_id, key_id, model, reserved_micro_usd, state, attempt_id, provider, created_at, updated_at)
VALUES ($1, $2, $3, 'vendor/operator-model', 700, 'pending', $4, 'private-provider', $5, $5)`,
			fixture.requestID, subjectID, keyID, "attempt_"+fixture.requestID, fixture.updatedAt); err != nil {
			t.Fatal(err)
		}
	}
}

func operatorAuditSnapshot(t *testing.T, ctx context.Context, database *sql.DB) []auditRowSnapshot {
	t.Helper()
	rows, err := database.QueryContext(ctx, `
SELECT request_id, state, attempt_id, provider, version, updated_at, xmin::text
FROM independent_candidate_identity.usage_ledger_records
ORDER BY request_id`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	result := []auditRowSnapshot{}
	for rows.Next() {
		var row auditRowSnapshot
		if err := rows.Scan(&row.RequestID, &row.State, &row.AttemptID, &row.Provider, &row.Version, &row.UpdatedAt, &row.Xmin); err != nil {
			t.Fatal(err)
		}
		row.UpdatedAt = row.UpdatedAt.UTC()
		result = append(result, row)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return result
}

func validateOperatorTestDatabaseURL(raw string) (string, error) {
	parsed, err := url.Parse(raw)
	if err != nil || (parsed.Scheme != "postgres" && parsed.Scheme != "postgresql") || parsed.User == nil || parsed.Hostname() == "" {
		return "", errors.New("database URL is invalid")
	}
	host := strings.Trim(parsed.Hostname(), "[]")
	address := net.ParseIP(host)
	if host != "localhost" && (address == nil || !address.IsLoopback()) {
		return "", errors.New("database host must be loopback")
	}
	if parsed.Port() != "" {
		port, conversionErr := strconv.Atoi(parsed.Port())
		if conversionErr != nil || port < 1 || port > 65535 {
			return "", errors.New("database port is invalid")
		}
	}
	if parsed.RawPath != "" || parsed.Path == "" || parsed.Path == "/" || strings.Count(strings.TrimPrefix(parsed.Path, "/"), "/") != 0 {
		return "", errors.New("database name is invalid")
	}
	databaseName := strings.TrimPrefix(parsed.Path, "/")
	normalized := strings.ToLower(databaseName)
	if (!strings.Contains(normalized, "test") && !strings.Contains(normalized, "candidate") && !strings.Contains(normalized, "smoke")) ||
		strings.Contains(normalized, "production") || strings.Contains(normalized, "wheelrouter") || strings.Contains(normalized, "sub2api") || strings.Contains(normalized, "better_auth") || strings.Contains(normalized, "better-auth") || normalized == "main" {
		return "", errors.New("database name is not isolated for tests")
	}
	query, err := url.ParseQuery(parsed.RawQuery)
	if err != nil {
		return "", errors.New("database query is invalid")
	}
	for key, values := range query {
		if len(values) != 1 {
			return "", errors.New("database query is ambiguous")
		}
		switch key {
		case "sslmode":
			if values[0] != "disable" {
				return "", errors.New("database TLS mode is unsafe for loopback test")
			}
		case "connect_timeout":
			seconds, conversionErr := strconv.Atoi(values[0])
			if conversionErr != nil || seconds < 1 || seconds > 30 {
				return "", errors.New("database timeout is invalid")
			}
		case "application_name":
			if values[0] != "independent-candidate-integration" {
				return "", errors.New("database application name is invalid")
			}
		default:
			return "", errors.New("database query parameter is not allowed")
		}
	}
	return databaseName, nil
}

func operatorIntegrationResources(t *testing.T, databaseURL string) runtime.ResourceConfig {
	t.Helper()
	values := map[string]string{
		"INDEPENDENT_CANDIDATE_DATABASE_URL":                   databaseURL,
		"INDEPENDENT_CANDIDATE_REDIS_URL":                      "redis://127.0.0.1:16379/12",
		"INDEPENDENT_CANDIDATE_STORAGE_NAMESPACE":              "candidate.operator-integration.storage",
		"INDEPENDENT_CANDIDATE_COOKIE_NAME":                    "candidate_operator_integration_session",
		"INDEPENDENT_CANDIDATE_SESSION_SECRET":                 "candidate-operator-integration-session-secret",
		"INDEPENDENT_CANDIDATE_PAYMENT_WEBHOOK_NAMESPACE":      "candidate.operator-integration.payment.webhooks",
		"INDEPENDENT_CANDIDATE_PAYMENT_IDEMPOTENCY_NAMESPACE":  "candidate.operator-integration.payment.idempotency",
		"INDEPENDENT_CANDIDATE_PROVIDER_SIDE_EFFECT_NAMESPACE": "candidate.operator-integration.providers",
	}
	resources, err := runtime.ParseResourceConfig(func(key string) string { return values[key] }, nil)
	if err != nil {
		t.Fatal(err)
	}
	return resources
}

func assertOperatorDatabase(t *testing.T, ctx context.Context, database *sql.DB, expected string) {
	t.Helper()
	var actual string
	if err := database.QueryRowContext(ctx, `SELECT current_database()`).Scan(&actual); err != nil {
		t.Fatal(err)
	}
	if actual != expected {
		t.Fatalf("connected database=%q want=%q", actual, expected)
	}
}

func resetOperatorSchema(t *testing.T, ctx context.Context, database *sql.DB, expected string) {
	t.Helper()
	assertOperatorDatabase(t, ctx, database, expected)
	const statement = `DROP SCHEMA IF EXISTS independent_candidate_identity CASCADE`
	if _, err := database.ExecContext(ctx, statement); err != nil {
		t.Fatal(err)
	}
}

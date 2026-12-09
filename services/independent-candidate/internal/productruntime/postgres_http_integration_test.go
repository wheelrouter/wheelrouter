package productruntime_test

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/creditbalancehttp"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/creditledger"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/creditreservation"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/execution"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/fundedexecution"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/meteredexecution"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/modelcatalog"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/persistence"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/productruntime"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/recoveryhttp"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/registration"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/runtime"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/sessionauth"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/sessionhttp"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageledger"
)

const (
	productTestDatabaseEnv = "INDEPENDENT_CANDIDATE_TEST_DATABASE_URL"
	productTestOrigin      = "https://console.wheelrouter.example"
	productTestSchema      = "independent_candidate_identity"
	productDropSchemaSQL   = `DROP SCHEMA IF EXISTS independent_candidate_identity CASCADE`
)

var forbiddenProductTestDatabaseMarkers = []string{
	"wheelrouter", "sub2api", "better_auth", "better-auth", "production", "main",
}

// TestPostgresProductHTTPLifecycle is opt-in and accepts only the dedicated,
// loopback-only candidate test database variable. It never reads DATABASE_URL.
func TestPostgresProductHTTPLifecycle(t *testing.T) {
	raw, exists := os.LookupEnv(productTestDatabaseEnv)
	if !exists || strings.TrimSpace(raw) == "" {
		t.Skip(productTestDatabaseEnv + " is not set")
	}
	databaseName, err := validateProductTestDatabaseURL(raw)
	if err != nil {
		t.Fatalf("%s rejected: %v", productTestDatabaseEnv, err)
	}

	resources := productIntegrationResources(t, raw)
	factory, err := persistence.NewPostgresConnectionFactory(resources, persistence.PostgresPoolConfig{
		MaxOpenConnections: 8,
		MaxIdleConnections: 4,
		PingTimeout:        5 * time.Second,
	})
	if err != nil {
		t.Fatalf("construct isolated connection factory: %v", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	database, err := factory.Open(ctx)
	if err != nil {
		t.Fatalf("open isolated candidate database: %v", err)
	}
	assertProductDatabase(t, ctx, database, databaseName)
	resetProductSchema(t, ctx, database, databaseName)
	t.Cleanup(func() {
		defer database.Close()
		cleanupContext, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		resetProductSchema(t, cleanupContext, database, databaseName)
	})

	migrations, err := persistence.NewMigrationRunner(database)
	if err != nil {
		t.Fatalf("construct migration runner: %v", err)
	}
	if err := migrations.Run(ctx); err != nil {
		t.Fatalf("run migrations: %v", err)
	}
	pass := runtime.ProbeFunc(func(context.Context) error { return nil })
	pricing := modelcatalog.TokenPricing{InputMicroUSDPerMillionTokens: 100, OutputMicroUSDPerMillionTokens: 200}
	imagePricing := modelcatalog.ImagePricing{PerImageMicroUSD: map[string]int64{"1024x1024": 300}}
	var dispatched execution.ChatRequest
	providerCalls := 0
	provider := execution.ChatProviderFunc(func(_ context.Context, request execution.ChatRequest) (execution.ChatCompletion, error) {
		providerCalls++
		dispatched = request
		return execution.ChatCompletion{
			ID: "chatcmpl_candidate", Object: "chat.completion", Created: time.Unix(4, 0).Unix(), Model: request.Model,
			Choices: []execution.ChatChoice{{Index: 0, Message: execution.ChatMessage{Role: "assistant", Content: "ready"}}},
			Usage:   execution.ChatUsage{PromptTokens: 1, CompletionTokens: 1, TotalTokens: 2},
		}, nil
	})
	streamProvider := &productChatStreamProvider{}
	var responseDispatched execution.ResponseRequest
	responseProviderCalls := 0
	responseProvider := execution.ResponseProviderFunc(func(_ context.Context, request execution.ResponseRequest) (execution.ResponseResult, error) {
		responseProviderCalls++
		responseDispatched = request
		return execution.ResponseResult{
			ID: "resp_candidate", Object: "response", CreatedAt: time.Unix(5, 0).Unix(), Model: request.Model, Status: "completed",
			Output: []execution.ResponseOutputItem{{Type: "message", Role: "assistant", Content: []execution.ResponseOutputContent{{Type: "output_text", Text: "ready"}}}},
			Usage:  execution.ResponseUsage{InputTokens: 1, OutputTokens: 1, TotalTokens: 2},
		}, nil
	})
	var imageDispatched execution.ImageGenerationRequest
	imageProviderCalls := 0
	imageProvider := execution.ImageGenerationProviderFunc(func(_ context.Context, request execution.ImageGenerationRequest) (execution.ImageGenerationResult, error) {
		imageProviderCalls++
		imageDispatched = request
		return execution.ImageGenerationResult{Created: time.Unix(7, 0).Unix(), Data: []execution.GeneratedImage{{URL: "https://images.example/candidate.png", RevisedPrompt: "a routed wheel"}}}, nil
	})
	recoveryLimiter, err := persistence.NewPostgresRecoveryAttemptLimiter(database, 5, time.Minute, 100)
	if err != nil {
		t.Fatalf("construct PostgreSQL recovery limiter: %v", err)
	}
	composition, err := productruntime.NewPostgresConfiguredComposition(
		database,
		runtime.Config{CandidateID: runtime.CandidateID, Track: runtime.Track},
		runtime.Build{Release: "0.1.0", Revision: strings.Repeat("a", 40), BuiltAt: "2026-09-22T00:00:00Z"},
		runtime.ReadinessDependencies{
			IsolationVerified: true,
			Database:          runtime.ProbeFunc(database.PingContext),
			Redis:             pass,
			Storage:           pass,
			Migrations:        migrations,
		},
		sessionauth.RequestPolicy{TrustedOrigins: []string{productTestOrigin}},
		productruntime.PostgresConfiguredOptions{Models: []modelcatalog.ConfiguredModel{
			{ID: "openai/test", OwnedBy: "openai", CreatedAt: time.Unix(1, 0), Capabilities: modelcatalog.Capabilities{TextInput: true, TextOutput: true, ImageOutput: true}, Endpoints: modelcatalog.EndpointCapabilities{ChatCompletions: true, Responses: true, ImageGeneration: true}, Pricing: &pricing, ImagePricing: &imagePricing, Enabled: true},
			{ID: "openai/other", OwnedBy: "openai", CreatedAt: time.Unix(2, 0), Capabilities: modelcatalog.Capabilities{TextInput: true, TextOutput: true, ImageOutput: true}, Endpoints: modelcatalog.EndpointCapabilities{ChatCompletions: true, ImageGeneration: true}, Pricing: &pricing, ImagePricing: &imagePricing, Enabled: true},
			{ID: "openai/disabled", OwnedBy: "openai", CreatedAt: time.Unix(3, 0), Capabilities: modelcatalog.Capabilities{TextInput: true, TextOutput: true}, Enabled: false},
		}, Chat: &productruntime.PostgresChatDependencies{Provider: provider}, ChatStream: &productruntime.PostgresChatStreamDependencies{Provider: streamProvider}, Responses: &productruntime.PostgresResponseDependencies{Provider: responseProvider}, Images: &productruntime.PostgresImageDependencies{Provider: imageProvider}, CreditBalanceRead: true, Recovery: &productruntime.PostgresRecoveryDependencies{
			Partitions: recoveryhttp.PartitionResolverFunc(func(*http.Request) (string, error) { return "postgres-integration", nil }),
			Limiter:    recoveryLimiter,
		}},
	)
	if err != nil {
		t.Fatalf("construct PostgreSQL product runtime: %v", err)
	}

	owner := registerProductSubject(t, composition.Handler, composition.RegistrationCredentials)
	ownerSessionKey := provisionSessionKey(t, ctx, database, owner)
	ownerCookie := createProductSession(t, composition.Handler, ownerSessionKey)
	assertAccountOwner(t, composition.Handler, ownerCookie, owner)
	ownerCookie = exchangeProductRecovery(t, ctx, composition, owner, ownerCookie)
	grantProductCredit(t, ctx, database, owner, 12_345)
	assertCreditBalanceOwner(t, composition.Handler, ownerCookie, owner, 12_345)

	createdKeyID, createdPlaintext := createProductKey(t, composition.Handler, ownerCookie)
	assertKeySecretsReturnedOnce(t, composition.Handler, database, ownerCookie, owner, createdKeyID, createdPlaintext, ownerSessionKey)
	assertConfiguredModelsFilteredByKey(t, composition.Handler, createdPlaintext)
	assertAuthorizedChatDispatch(t, composition.Handler, createdPlaintext, &dispatched, &providerCalls)
	assertAuthorizedChatStreamDispatch(t, composition.Handler, createdPlaintext, streamProvider, providerCalls)
	assertCanceledChatStreamDispatch(t, composition.Handler, createdPlaintext, streamProvider, providerCalls)
	assertAuthorizedResponseDispatch(t, composition.Handler, createdPlaintext, &responseDispatched, &responseProviderCalls)
	assertAuthorizedImageDispatch(t, composition.Handler, createdPlaintext, &imageDispatched, &imageProviderCalls)
	assertImageScopeRejected(t, composition.Handler, provisionNonImageInferenceKey(t, ctx, database, owner), &imageProviderCalls)
	assertWriteWithoutOriginRejected(t, composition.Handler, ownerCookie)

	meteredProvider := &productMeteredChatProvider{}
	meteredComposition, err := productruntime.NewPostgresConfiguredComposition(
		database,
		runtime.Config{CandidateID: runtime.CandidateID, Track: runtime.Track},
		runtime.Build{Release: "0.1.0", Revision: strings.Repeat("a", 40), BuiltAt: "2026-09-22T00:00:00Z"},
		runtime.ReadinessDependencies{IsolationVerified: true, Database: runtime.ProbeFunc(database.PingContext), Redis: pass, Storage: pass, Migrations: migrations},
		sessionauth.RequestPolicy{TrustedOrigins: []string{productTestOrigin}},
		productruntime.PostgresConfiguredOptions{
			Models:      []modelcatalog.ConfiguredModel{{ID: "openai/test", OwnedBy: "openai", CreatedAt: time.Unix(1, 0), Capabilities: modelcatalog.Capabilities{TextInput: true, TextOutput: true}, Endpoints: modelcatalog.EndpointCapabilities{ChatCompletions: true}, Pricing: &pricing, Enabled: true}},
			MeteredChat: &productruntime.PostgresMeteredChatDependencies{IDs: &productMeteredIDs{}, Provider: meteredProvider, ProviderName: "provider-metered"},
			UsageRead:   true,
			Recovery: &productruntime.PostgresRecoveryDependencies{
				Partitions: recoveryhttp.PartitionResolverFunc(func(*http.Request) (string, error) { return "postgres-metered-integration", nil }),
				Limiter:    recoveryLimiter,
			},
		},
	)
	if err != nil {
		t.Fatalf("construct metered PostgreSQL runtime: %v", err)
	}
	assertMeteredChatLifecycle(t, meteredComposition.Handler, createdPlaintext, ownerCookie, meteredProvider)

	fundedPricing := modelcatalog.TokenPricing{InputMicroUSDPerMillionTokens: 1_000_000, OutputMicroUSDPerMillionTokens: 1_000_000}
	fundedProvider := &productFundedChatProvider{}
	fundedComposition, err := productruntime.NewPostgresConfiguredComposition(
		database,
		runtime.Config{CandidateID: runtime.CandidateID, Track: runtime.Track},
		runtime.Build{Release: "0.1.0", Revision: strings.Repeat("a", 40), BuiltAt: "2026-09-22T00:00:00Z"},
		runtime.ReadinessDependencies{IsolationVerified: true, Database: runtime.ProbeFunc(database.PingContext), Redis: pass, Storage: pass, Migrations: migrations},
		sessionauth.RequestPolicy{TrustedOrigins: []string{productTestOrigin}},
		productruntime.PostgresConfiguredOptions{
			Models: []modelcatalog.ConfiguredModel{{ID: "openai/test", OwnedBy: "openai", CreatedAt: time.Unix(1, 0), Capabilities: modelcatalog.Capabilities{TextInput: true, TextOutput: true}, Endpoints: modelcatalog.EndpointCapabilities{ChatCompletions: true}, Pricing: &fundedPricing, Enabled: true}},
			FundedChat: &productruntime.PostgresFundedChatDependencies{
				RequestIDs: &productFundedRequestIDs{values: []string{"funded_http_success", "funded_http_failure", "funded_http_duplicate", "funded_http_duplicate"}},
				IDs:        &productFundedIDs{}, Provider: fundedProvider, ProviderName: "provider-funded",
			},
			Recovery: &productruntime.PostgresRecoveryDependencies{
				Partitions: recoveryhttp.PartitionResolverFunc(func(*http.Request) (string, error) { return "postgres-funded-integration", nil }),
				Limiter:    recoveryLimiter,
			},
		},
	)
	if err != nil {
		t.Fatalf("construct funded PostgreSQL runtime: %v", err)
	}
	assertFundedChatLifecycle(t, ctx, database, fundedComposition.Handler, createdPlaintext, owner, fundedProvider)

	meteredResponseProvider := &productMeteredResponseProvider{}
	meteredResponseComposition, err := productruntime.NewPostgresConfiguredComposition(
		database,
		runtime.Config{CandidateID: runtime.CandidateID, Track: runtime.Track},
		runtime.Build{Release: "0.1.0", Revision: strings.Repeat("a", 40), BuiltAt: "2026-09-22T00:00:00Z"},
		runtime.ReadinessDependencies{IsolationVerified: true, Database: runtime.ProbeFunc(database.PingContext), Redis: pass, Storage: pass, Migrations: migrations},
		sessionauth.RequestPolicy{TrustedOrigins: []string{productTestOrigin}},
		productruntime.PostgresConfiguredOptions{
			Models: []modelcatalog.ConfiguredModel{{ID: "openai/test", OwnedBy: "openai", CreatedAt: time.Unix(1, 0), Capabilities: modelcatalog.Capabilities{TextInput: true, TextOutput: true}, Endpoints: modelcatalog.EndpointCapabilities{Responses: true}, Pricing: &pricing, Enabled: true}},
			MeteredResponses: &productruntime.PostgresMeteredResponseDependencies{
				IDs:      &productMeteredResponseIDs{requestIDs: []string{"response_http_success", "response_http_failure", "response_http_duplicate", "response_http_duplicate"}},
				Provider: meteredResponseProvider, ProviderName: "provider-metered-responses",
			},
			Recovery: &productruntime.PostgresRecoveryDependencies{
				Partitions: recoveryhttp.PartitionResolverFunc(func(*http.Request) (string, error) { return "postgres-metered-response-integration", nil }),
				Limiter:    recoveryLimiter,
			},
		},
	)
	if err != nil {
		t.Fatalf("construct metered Responses PostgreSQL runtime: %v", err)
	}
	assertMeteredResponseLifecycle(t, ctx, database, meteredResponseComposition.Handler, createdPlaintext, meteredResponseProvider)
	assertCreditBalanceDisabled(t, meteredResponseComposition.Handler, ownerCookie)

	other := registerProductSubject(t, composition.Handler, composition.RegistrationCredentials)
	otherSessionKey := provisionSessionKey(t, ctx, database, other)
	otherCookie := createProductSession(t, composition.Handler, otherSessionKey)
	assertCrossSubjectKeyRevokeRejected(t, composition.Handler, otherCookie, createdKeyID)
	assertUsageOwnerIsolation(t, meteredComposition.Handler, otherCookie)
	assertCreditBalanceOwner(t, composition.Handler, otherCookie, other, 0)

	revokeCurrentSession(t, composition.Handler, ownerCookie)
	response := performProductRequest(composition.Handler, http.MethodGet, "/v1/account", "", ownerCookie, false)
	if response.Code != http.StatusUnauthorized {
		t.Fatalf("revoked session account status = %d, want 401; body=%s", response.Code, response.Body.String())
	}
}

func grantProductCredit(t *testing.T, ctx context.Context, database *sql.DB, subjectID identity.SubjectID, amount int64) {
	t.Helper()
	repository, err := persistence.NewPostgresCustomerCreditRepository(database)
	if err != nil {
		t.Fatal(err)
	}
	credits, err := creditledger.NewService(repository)
	if err != nil {
		t.Fatal(err)
	}
	result, err := credits.Apply(ctx, creditledger.Command{
		SubjectID: subjectID, Kind: creditledger.EventGrant, AmountMicroUSD: amount,
		ExternalReference: "product_http_balance_grant", IdempotencyKey: "product_http_balance_grant",
	})
	if err != nil || result.BalanceMicroUSD != amount {
		t.Fatalf("grant credit result=%#v err=%v", result, err)
	}
}

func assertCreditBalanceOwner(t *testing.T, handler http.Handler, cookie *http.Cookie, subjectID identity.SubjectID, want int64) {
	t.Helper()
	response := performProductRequest(handler, http.MethodGet, creditbalancehttp.Path, "", cookie, false)
	wantBody := fmt.Sprintf("{\"object\":\"wheelrouter.credit_balance.v1\",\"balance_micro_usd\":%d}\n", want)
	if response.Code != http.StatusOK || response.Body.String() != wantBody {
		t.Fatalf("credit balance status=%d body=%q want=%q", response.Code, response.Body.String(), wantBody)
	}
	if strings.Contains(response.Body.String(), string(subjectID)) {
		t.Fatalf("credit balance leaked subject: %s", response.Body.String())
	}
	if response.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("credit balance cache control=%q", response.Header().Get("Cache-Control"))
	}

	unauthenticated := performProductRequest(handler, http.MethodGet, creditbalancehttp.Path, "", nil, false)
	if unauthenticated.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated credit balance status=%d body=%s", unauthenticated.Code, unauthenticated.Body.String())
	}
	forged := httptest.NewRequest(http.MethodGet, creditbalancehttp.Path, nil)
	forged.AddCookie(cookie)
	forged.Header.Set("X-Subject-ID", string(otherSubjectFor(subjectID)))
	forgedResponse := httptest.NewRecorder()
	handler.ServeHTTP(forgedResponse, forged)
	if forgedResponse.Code != http.StatusUnauthorized || strings.Contains(forgedResponse.Body.String(), string(subjectID)) {
		t.Fatalf("forged credit balance status=%d body=%s", forgedResponse.Code, forgedResponse.Body.String())
	}
}

func otherSubjectFor(subjectID identity.SubjectID) identity.SubjectID {
	if subjectID == identity.SubjectID("sub_22222222222222222222222222222222") {
		return identity.SubjectID("sub_11111111111111111111111111111111")
	}
	return identity.SubjectID("sub_22222222222222222222222222222222")
}

func assertCreditBalanceDisabled(t *testing.T, handler http.Handler, cookie *http.Cookie) {
	t.Helper()
	response := performProductRequest(handler, http.MethodGet, creditbalancehttp.Path, "", cookie, false)
	if response.Code != http.StatusNotFound {
		t.Fatalf("disabled credit balance status=%d body=%s", response.Code, response.Body.String())
	}
}

type productMeteredIDs struct {
	mu       sync.Mutex
	counters map[meteredexecution.IDKind]int
}

func (ids *productMeteredIDs) NewID(kind meteredexecution.IDKind) (string, error) {
	ids.mu.Lock()
	defer ids.mu.Unlock()
	if ids.counters == nil {
		ids.counters = make(map[meteredexecution.IDKind]int)
	}
	ids.counters[kind]++
	return fmt.Sprintf("%s_http_%d", kind, ids.counters[kind]), nil
}

type productMeteredChatProvider struct{ calls int }

func (provider *productMeteredChatProvider) CompleteMetered(_ context.Context, request execution.ChatRequest) (meteredexecution.MeteredChatResult, error) {
	provider.calls++
	if request.Messages[0].Content == "fail after dispatch" {
		return meteredexecution.MeteredChatResult{}, errors.New("private provider failure")
	}
	return meteredexecution.MeteredChatResult{
		Completion: execution.ChatCompletion{
			ID: "chatcmpl_metered", Object: "chat.completion", Created: 8, Model: request.Model,
			Choices: []execution.ChatChoice{{Index: 0, Message: execution.ChatMessage{Role: "assistant", Content: "metered"}}},
			Usage:   execution.ChatUsage{PromptTokens: 1, CompletionTokens: 1, TotalTokens: 2},
		},
		Receipt: &meteredexecution.ProviderUsageReceipt{ProviderRequestID: "provider_request_metered", InputTokens: 1, OutputTokens: 1, AmountMicroUSD: 1},
	}, nil
}

type productFundedRequestIDs struct {
	mu     sync.Mutex
	values []string
	index  int
}

type productFundedIDs struct {
	mu       sync.Mutex
	counters map[meteredexecution.IDKind]int
}

func (ids *productFundedIDs) NewID(kind meteredexecution.IDKind) (string, error) {
	ids.mu.Lock()
	defer ids.mu.Unlock()
	if ids.counters == nil {
		ids.counters = make(map[meteredexecution.IDKind]int)
	}
	ids.counters[kind]++
	return fmt.Sprintf("funded_%s_http_%d", kind, ids.counters[kind]), nil
}

func (ids *productFundedRequestIDs) ResolveRequestID(ctx context.Context) (string, error) {
	if ctx == nil || ctx.Err() != nil {
		return "", errors.New("trusted request context unavailable")
	}
	ids.mu.Lock()
	defer ids.mu.Unlock()
	if ids.index >= len(ids.values) {
		return "", errors.New("trusted request IDs exhausted")
	}
	value := ids.values[ids.index]
	ids.index++
	return value, nil
}

type productFundedChatProvider struct{ calls atomic.Int64 }

func (provider *productFundedChatProvider) CompleteMetered(_ context.Context, request execution.ChatRequest) (meteredexecution.MeteredChatResult, error) {
	call := provider.calls.Add(1)
	if request.Messages[0].Content == "fail after dispatch" {
		return meteredexecution.MeteredChatResult{}, errors.New("private funded provider failure")
	}
	return meteredexecution.MeteredChatResult{
		Completion: execution.ChatCompletion{
			ID: "chatcmpl_funded", Object: "chat.completion", Created: 10, Model: request.Model,
			Choices: []execution.ChatChoice{{Index: 0, Message: execution.ChatMessage{Role: "assistant", Content: "funded"}}},
			Usage:   execution.ChatUsage{PromptTokens: 2, CompletionTokens: 1, TotalTokens: 3},
		},
		Receipt: &meteredexecution.ProviderUsageReceipt{ProviderRequestID: fmt.Sprintf("provider_funded_%d", call), InputTokens: 2, OutputTokens: 1, AmountMicroUSD: 3},
	}, nil
}

var _ fundedexecution.RequestIdentityResolver = (*productFundedRequestIDs)(nil)

func assertFundedChatLifecycle(t *testing.T, ctx context.Context, database *sql.DB, handler http.Handler, plaintext string, owner identity.SubjectID, provider *productFundedChatProvider) {
	t.Helper()
	creditRepository, err := persistence.NewPostgresCreditReservationRepository(database)
	if err != nil {
		t.Fatal(err)
	}
	reservations, err := creditreservation.NewService(creditRepository)
	if err != nil {
		t.Fatal(err)
	}
	ledgerRepository, err := persistence.NewPostgresCustomerCreditRepository(database)
	if err != nil {
		t.Fatal(err)
	}
	credits, err := creditledger.NewService(ledgerRepository)
	if err != nil {
		t.Fatal(err)
	}
	usageRepository, err := persistence.NewPostgresUsageLedgerRepository(database)
	if err != nil {
		t.Fatal(err)
	}
	perform := func(content string) *httptest.ResponseRecorder {
		request := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(`{"model":"openai/test","messages":[{"role":"user","content":"`+content+`"}],"max_tokens":8}`))
		request.Header.Set("Authorization", "Bearer "+plaintext)
		request.Header.Set("Content-Type", "application/json")
		request.Header.Set("X-Request-ID", "attacker-controlled")
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		return response
	}
	initialBalance, err := credits.Balance(ctx, owner)
	if err != nil || initialBalance != 12_345 {
		t.Fatalf("initial balance=%d err=%v", initialBalance, err)
	}
	initialAvailable, err := reservations.Available(ctx, owner)
	if err != nil || initialAvailable != initialBalance {
		t.Fatalf("initial available=%d balance=%d err=%v", initialAvailable, initialBalance, err)
	}

	if response := perform("settle funded"); response.Code != http.StatusOK {
		record, recordErr := usageRepository.Get(ctx, "funded_http_success")
		hold, holdErr := reservations.Get(ctx, owner, "funded_http_success")
		t.Fatalf("funded success status=%d body=%s calls=%d usage=%#v usageErr=%v hold=%#v holdErr=%v", response.Code, response.Body.String(), provider.calls.Load(), record, recordErr, hold, holdErr)
	}
	successHold, err := reservations.Get(ctx, owner, "funded_http_success")
	if err != nil || successHold.State != creditreservation.StateCaptured || successHold.CapturedAmountMicroUSD != 3 || successHold.AmountMicroUSD <= successHold.CapturedAmountMicroUSD {
		t.Fatalf("success hold=%#v err=%v", successHold, err)
	}
	if record, getErr := usageRepository.Get(ctx, "funded_http_success"); getErr != nil || record.State != usageledger.StateSettled || record.Settlement == nil || record.Settlement.AmountMicroUSD != 3 {
		t.Fatalf("success usage=%#v err=%v", record, getErr)
	}
	balanceAfterSuccess, _ := credits.Balance(ctx, owner)
	availableAfterSuccess, _ := reservations.Available(ctx, owner)
	if balanceAfterSuccess != initialBalance-3 || availableAfterSuccess != balanceAfterSuccess {
		t.Fatalf("after success balance=%d available=%d", balanceAfterSuccess, availableAfterSuccess)
	}

	if response := perform("fail after dispatch"); response.Code != http.StatusBadGateway || strings.Contains(response.Body.String(), "private") {
		t.Fatalf("funded failure status=%d body=%s", response.Code, response.Body.String())
	}
	failureHold, err := reservations.Get(ctx, owner, "funded_http_failure")
	if err != nil || failureHold.State != creditreservation.StateReserved {
		t.Fatalf("failure hold=%#v err=%v", failureHold, err)
	}
	if record, getErr := usageRepository.Get(ctx, "funded_http_failure"); getErr != nil || record.State != usageledger.StatePending {
		t.Fatalf("failure usage=%#v err=%v", record, getErr)
	}
	balanceAfterFailure, _ := credits.Balance(ctx, owner)
	availableAfterFailure, _ := reservations.Available(ctx, owner)
	if balanceAfterFailure != balanceAfterSuccess || availableAfterFailure != balanceAfterFailure-failureHold.AmountMicroUSD {
		t.Fatalf("after failure balance=%d available=%d hold=%d", balanceAfterFailure, availableAfterFailure, failureHold.AmountMicroUSD)
	}

	start := make(chan struct{})
	statuses := make(chan int, 2)
	for range 2 {
		go func() {
			<-start
			statuses <- perform("duplicate funded").Code
		}()
	}
	close(start)
	first, second := <-statuses, <-statuses
	if !((first == http.StatusOK && second == http.StatusBadGateway) || (first == http.StatusBadGateway && second == http.StatusOK)) {
		t.Fatalf("funded duplicate statuses=(%d,%d)", first, second)
	}
	if provider.calls.Load() != 3 {
		t.Fatalf("funded provider calls=%d, want 3", provider.calls.Load())
	}
	duplicateHold, err := reservations.Get(ctx, owner, "funded_http_duplicate")
	if err != nil || duplicateHold.State != creditreservation.StateCaptured || duplicateHold.CapturedAmountMicroUSD != 3 {
		t.Fatalf("duplicate hold=%#v err=%v", duplicateHold, err)
	}
	if _, err := reservations.Get(ctx, owner, "attacker-controlled"); !errors.Is(err, creditreservation.ErrNotFound) {
		t.Fatalf("caller header became reservation identity: %v", err)
	}
	finalBalance, _ := credits.Balance(ctx, owner)
	finalAvailable, _ := reservations.Available(ctx, owner)
	if finalBalance != initialBalance-6 || finalAvailable != finalBalance-failureHold.AmountMicroUSD {
		t.Fatalf("final balance=%d available=%d failure hold=%d", finalBalance, finalAvailable, failureHold.AmountMicroUSD)
	}
}

type productMeteredResponseIDs struct {
	mu           sync.Mutex
	requestIDs   []string
	requestIndex int
	counters     map[meteredexecution.IDKind]int
}

func (ids *productMeteredResponseIDs) NewID(kind meteredexecution.IDKind) (string, error) {
	ids.mu.Lock()
	defer ids.mu.Unlock()
	if kind == meteredexecution.IDRequest {
		if ids.requestIndex >= len(ids.requestIDs) {
			return "", errors.New("response request IDs exhausted")
		}
		value := ids.requestIDs[ids.requestIndex]
		ids.requestIndex++
		return value, nil
	}
	if ids.counters == nil {
		ids.counters = make(map[meteredexecution.IDKind]int)
	}
	ids.counters[kind]++
	return fmt.Sprintf("response_%s_http_%d", kind, ids.counters[kind]), nil
}

type productMeteredResponseProvider struct{ calls atomic.Int64 }

func (provider *productMeteredResponseProvider) RespondMetered(_ context.Context, request execution.ResponseRequest) (meteredexecution.MeteredResponseResult, error) {
	provider.calls.Add(1)
	if request.Input == "fail after dispatch" {
		return meteredexecution.MeteredResponseResult{}, errors.New("private Responses provider failure")
	}
	return meteredexecution.MeteredResponseResult{
		Response: execution.ResponseResult{
			ID: "resp_metered", Object: "response", CreatedAt: 9, Model: request.Model, Status: "completed",
			Output: []execution.ResponseOutputItem{{Type: "message", Role: "assistant", Content: []execution.ResponseOutputContent{{Type: "output_text", Text: "metered response"}}}},
			Usage:  execution.ResponseUsage{InputTokens: 1, OutputTokens: 1, TotalTokens: 2},
		},
		Receipt: &meteredexecution.ProviderUsageReceipt{ProviderRequestID: "provider_response_metered", InputTokens: 1, OutputTokens: 1, AmountMicroUSD: 1},
	}, nil
}

func assertMeteredResponseLifecycle(t *testing.T, ctx context.Context, database *sql.DB, handler http.Handler, plaintext string, provider *productMeteredResponseProvider) {
	t.Helper()
	perform := func(input string) *httptest.ResponseRecorder {
		request := httptest.NewRequest(http.MethodPost, "/v1/responses", strings.NewReader(`{"model":"openai/test","input":"`+input+`","max_output_tokens":8}`))
		request.Header.Set("Authorization", "Bearer "+plaintext)
		request.Header.Set("Content-Type", "application/json")
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		return response
	}

	if response := perform("settle response"); response.Code != http.StatusOK {
		t.Fatalf("metered Responses success status=%d body=%s", response.Code, response.Body.String())
	}
	if response := perform("fail after dispatch"); response.Code != http.StatusBadGateway || strings.Contains(response.Body.String(), "private") {
		t.Fatalf("metered Responses failure status=%d body=%s", response.Code, response.Body.String())
	}

	start := make(chan struct{})
	statuses := make(chan int, 2)
	for range 2 {
		go func() {
			<-start
			statuses <- perform("duplicate response").Code
		}()
	}
	close(start)
	first, second := <-statuses, <-statuses
	if !((first == http.StatusOK && second == http.StatusBadGateway) || (first == http.StatusBadGateway && second == http.StatusOK)) {
		t.Fatalf("duplicate statuses=(%d,%d), want one 200 and one 502", first, second)
	}
	if provider.calls.Load() != 3 {
		t.Fatalf("metered Responses provider calls=%d, want 3", provider.calls.Load())
	}

	repository, err := persistence.NewPostgresUsageLedgerRepository(database)
	if err != nil {
		t.Fatal(err)
	}
	assertState := func(requestID string, state usageledger.State) usageledger.Record {
		record, getErr := repository.Get(ctx, requestID)
		if getErr != nil || record.State != state {
			t.Fatalf("usage %q record=%#v error=%v, want %s", requestID, record, getErr, state)
		}
		return record
	}
	settled := assertState("response_http_success", usageledger.StateSettled)
	if settled.Settlement == nil || settled.Settlement.InputTokens != 1 || settled.Settlement.OutputTokens != 1 || settled.Settlement.AmountMicroUSD != 1 {
		t.Fatalf("settled Responses receipt=%#v", settled.Settlement)
	}
	assertState("response_http_failure", usageledger.StatePending)
	assertState("response_http_duplicate", usageledger.StateSettled)
}

func assertMeteredChatLifecycle(t *testing.T, handler http.Handler, plaintext string, ownerCookie *http.Cookie, provider *productMeteredChatProvider) {
	t.Helper()
	for _, current := range []struct {
		content string
		status  int
	}{
		{content: "settle", status: http.StatusOK},
		{content: "fail after dispatch", status: http.StatusBadGateway},
	} {
		request := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(`{"model":"openai/test","messages":[{"role":"user","content":"`+current.content+`"}],"max_tokens":8}`))
		request.Header.Set("Authorization", "Bearer "+plaintext)
		request.Header.Set("Content-Type", "application/json")
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		if response.Code != current.status {
			t.Fatalf("metered chat content=%q status=%d want=%d body=%s", current.content, response.Code, current.status, response.Body.String())
		}
	}
	if provider.calls != 2 {
		t.Fatalf("metered provider calls=%d, want 2", provider.calls)
	}
	list := performProductRequest(handler, http.MethodGet, "/v1/usage?limit=10", "", ownerCookie, false)
	if list.Code != http.StatusOK || !strings.Contains(list.Body.String(), `"request_id":"request_http_1"`) || !strings.Contains(list.Body.String(), `"state":"settled"`) || !strings.Contains(list.Body.String(), `"request_id":"request_http_2"`) || !strings.Contains(list.Body.String(), `"state":"pending"`) {
		t.Fatalf("owner usage status=%d body=%s", list.Code, list.Body.String())
	}
	detail := performProductRequest(handler, http.MethodGet, "/v1/usage/request_http_1", "", ownerCookie, false)
	if detail.Code != http.StatusOK || !strings.Contains(detail.Body.String(), `"settled_micro_usd":1`) {
		t.Fatalf("owner usage detail status=%d body=%s", detail.Code, detail.Body.String())
	}
}

func assertUsageOwnerIsolation(t *testing.T, handler http.Handler, otherCookie *http.Cookie) {
	t.Helper()
	list := performProductRequest(handler, http.MethodGet, "/v1/usage?limit=10", "", otherCookie, false)
	if list.Code != http.StatusOK || strings.Contains(list.Body.String(), "request_http_") {
		t.Fatalf("foreign usage list status=%d body=%s", list.Code, list.Body.String())
	}
	detail := performProductRequest(handler, http.MethodGet, "/v1/usage/request_http_1", "", otherCookie, false)
	if detail.Code != http.StatusNotFound {
		t.Fatalf("foreign usage detail status=%d want=404 body=%s", detail.Code, detail.Body.String())
	}
}

type productChatStreamProvider struct {
	calls   int
	request execution.ChatRequest
	stream  *productChatStream
	cancel  context.CancelFunc
}

func (provider *productChatStreamProvider) Stream(_ context.Context, request execution.ChatRequest) (execution.ChatStream, error) {
	provider.calls++
	provider.request = request
	provider.stream = &productChatStream{}
	if provider.cancel != nil {
		provider.cancel()
		provider.cancel = nil
	}
	return provider.stream, nil
}

type productChatStream struct {
	index  int
	closed bool
}

func (stream *productChatStream) Next(ctx context.Context) (execution.ChatCompletionChunk, error) {
	if err := ctx.Err(); err != nil {
		return execution.ChatCompletionChunk{}, err
	}
	if stream.index > 0 {
		return execution.ChatCompletionChunk{}, io.EOF
	}
	stream.index++
	finish := "stop"
	return execution.ChatCompletionChunk{
		ID: "chatcmpl_stream_candidate", Object: "chat.completion.chunk", Created: 6, Model: "openai/test",
		Choices: []execution.ChatChunkChoice{{Index: 0, Delta: execution.ChatDelta{Role: "assistant", Content: "ready"}, FinishReason: &finish}},
	}, nil
}

func assertCanceledChatStreamDispatch(t *testing.T, handler http.Handler, plaintext string, provider *productChatStreamProvider, nonStreamingCalls int) {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	provider.cancel = cancel
	request := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(`{"model":"openai/test","messages":[{"role":"user","content":"cancel"}],"max_tokens":8,"stream":true}`)).WithContext(ctx)
	request.Header.Set("Authorization", "Bearer "+plaintext)
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusRequestTimeout || provider.calls != 2 || provider.stream == nil || !provider.stream.closed || !strings.Contains(response.Body.String(), "request_cancelled") {
		t.Fatalf("cancel status=%d calls=%d stream=%#v body=%s", response.Code, provider.calls, provider.stream, response.Body.String())
	}
	if nonStreamingCalls != 1 {
		t.Fatalf("non-streaming provider calls=%d, want unchanged at 1", nonStreamingCalls)
	}
}

func (stream *productChatStream) Close() error {
	stream.closed = true
	return nil
}

func assertAuthorizedChatStreamDispatch(t *testing.T, handler http.Handler, plaintext string, provider *productChatStreamProvider, nonStreamingCalls int) {
	t.Helper()
	request := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(`{"model":"openai/test","messages":[{"role":"user","content":"hello"}],"max_tokens":8,"stream":true}`))
	request.Header.Set("Authorization", "Bearer "+plaintext)
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK || response.Header().Get("Content-Type") != "text/event-stream; charset=utf-8" {
		t.Fatalf("stream status=%d type=%q body=%s", response.Code, response.Header().Get("Content-Type"), response.Body.String())
	}
	if provider.calls != 1 || !provider.request.Stream || provider.request.MaxTokens != 8 || provider.stream == nil || !provider.stream.closed {
		t.Fatalf("stream calls=%d request=%#v stream=%#v", provider.calls, provider.request, provider.stream)
	}
	if !strings.Contains(response.Body.String(), `"content":"ready"`) || !strings.HasSuffix(response.Body.String(), "data: [DONE]\n\n") {
		t.Fatalf("invalid stream body: %q", response.Body.String())
	}
	if nonStreamingCalls != 1 {
		t.Fatalf("non-streaming provider calls=%d, want unchanged at 1", nonStreamingCalls)
	}
}

func assertAuthorizedChatDispatch(t *testing.T, handler http.Handler, plaintext string, dispatched *execution.ChatRequest, providerCalls *int) {
	t.Helper()
	request := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(`{"model":"openai/test","messages":[{"role":"user","content":"hello"}],"max_tokens":16}`))
	request.Header.Set("Authorization", "Bearer "+plaintext)
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK {
		t.Fatalf("chat status = %d, want 200; body=%s", response.Code, response.Body.String())
	}
	if dispatched.Model != "openai/test" || dispatched.MaxTokens != 16 || len(dispatched.Messages) != 1 || dispatched.Messages[0].Content != "hello" {
		t.Fatalf("provider dispatch = %#v, want admitted bounded request", *dispatched)
	}
	if *providerCalls != 1 {
		t.Fatalf("provider calls = %d, want one", *providerCalls)
	}

	denied := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(`{"model":"openai/other","messages":[{"role":"user","content":"hello"}],"max_tokens":16}`))
	denied.Header.Set("Authorization", "Bearer "+plaintext)
	denied.Header.Set("Content-Type", "application/json")
	deniedResponse := httptest.NewRecorder()
	handler.ServeHTTP(deniedResponse, denied)
	if deniedResponse.Code != http.StatusUnauthorized || *providerCalls != 1 {
		t.Fatalf("disallowed chat status=%d provider calls=%d, want 401 and no dispatch; body=%s", deniedResponse.Code, *providerCalls, deniedResponse.Body.String())
	}
}

func assertAuthorizedResponseDispatch(t *testing.T, handler http.Handler, plaintext string, dispatched *execution.ResponseRequest, providerCalls *int) {
	t.Helper()
	request := httptest.NewRequest(http.MethodPost, "/v1/responses", strings.NewReader(`{"model":"openai/test","input":"hello","max_output_tokens":12}`))
	request.Header.Set("Authorization", "Bearer "+plaintext)
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK {
		t.Fatalf("responses status = %d, want 200; body=%s", response.Code, response.Body.String())
	}
	if dispatched.Model != "openai/test" || dispatched.MaxOutputTokens != 12 || dispatched.Input != "hello" || *providerCalls != 1 {
		t.Fatalf("responses provider dispatch=%#v calls=%d", *dispatched, *providerCalls)
	}
}

func assertAuthorizedImageDispatch(t *testing.T, handler http.Handler, plaintext string, dispatched *execution.ImageGenerationRequest, providerCalls *int) {
	t.Helper()
	request := httptest.NewRequest(http.MethodPost, "/v1/images/generations", strings.NewReader(`{"model":"openai/test","prompt":"a routed wheel","size":"1024x1024","n":1}`))
	request.Header.Set("Authorization", "Bearer "+plaintext)
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK {
		t.Fatalf("images status = %d, want 200; body=%s", response.Code, response.Body.String())
	}
	if dispatched.Model != "openai/test" || dispatched.Prompt != "a routed wheel" || dispatched.Size != "1024x1024" || dispatched.N != 1 || *providerCalls != 1 {
		t.Fatalf("images provider dispatch=%#v calls=%d", *dispatched, *providerCalls)
	}

	denied := httptest.NewRequest(http.MethodPost, "/v1/images/generations", strings.NewReader(`{"model":"openai/other","prompt":"wheel","size":"1024x1024","n":1}`))
	denied.Header.Set("Authorization", "Bearer "+plaintext)
	denied.Header.Set("Content-Type", "application/json")
	deniedResponse := httptest.NewRecorder()
	handler.ServeHTTP(deniedResponse, denied)
	if deniedResponse.Code != http.StatusUnauthorized || *providerCalls != 1 {
		t.Fatalf("disallowed images status=%d provider calls=%d, want 401 and no dispatch; body=%s", deniedResponse.Code, *providerCalls, deniedResponse.Body.String())
	}

	overBudget := httptest.NewRequest(http.MethodPost, "/v1/images/generations", strings.NewReader(`{"model":"openai/test","prompt":"two wheels","size":"1024x1024","n":2}`))
	overBudget.Header.Set("Authorization", "Bearer "+plaintext)
	overBudget.Header.Set("Content-Type", "application/json")
	overBudgetResponse := httptest.NewRecorder()
	handler.ServeHTTP(overBudgetResponse, overBudget)
	if overBudgetResponse.Code != http.StatusUnauthorized || *providerCalls != 1 {
		t.Fatalf("over-budget images status=%d provider calls=%d, want 401 and no dispatch; body=%s", overBudgetResponse.Code, *providerCalls, overBudgetResponse.Body.String())
	}
}

func assertImageScopeRejected(t *testing.T, handler http.Handler, plaintext string, providerCalls *int) {
	t.Helper()
	request := httptest.NewRequest(http.MethodPost, "/v1/images/generations", strings.NewReader(`{"model":"openai/test","prompt":"wheel","size":"1024x1024","n":1}`))
	request.Header.Set("Authorization", "Bearer "+plaintext)
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusUnauthorized || *providerCalls != 1 {
		t.Fatalf("missing-scope images status=%d provider calls=%d, want 401 and no dispatch; body=%s", response.Code, *providerCalls, response.Body.String())
	}
}

func registerProductSubject(t *testing.T, handler http.Handler, credentials *registration.CredentialIssuer) identity.SubjectID {
	t.Helper()
	issued, err := credentials.Issue(context.Background(), time.Hour)
	if err != nil {
		t.Fatalf("issue trusted registration credential: %v", err)
	}
	request := httptest.NewRequest(http.MethodPost, "/v1/accounts/register", strings.NewReader(`{"version":"v1"}`))
	request.Header.Set("Authorization", "Registration "+issued.Plaintext)
	request.Header.Set("Idempotency-Key", "http-lifecycle-"+strconv.FormatInt(time.Now().UnixNano(), 36))
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusCreated {
		t.Fatalf("registration status = %d, want 201; body=%s", response.Code, response.Body.String())
	}
	var payload struct {
		ID identity.SubjectID `json:"id"`
	}
	if json.Unmarshal(response.Body.Bytes(), &payload) != nil {
		t.Fatalf("decode registration response: %s", response.Body.String())
	}
	if parsed, parseErr := identity.ParseSubjectID(string(payload.ID)); parseErr != nil || parsed != payload.ID {
		t.Fatalf("registration returned invalid subject %q", payload.ID)
	}
	return payload.ID
}

func exchangeProductRecovery(t *testing.T, ctx context.Context, composition *productruntime.PostgresConfiguredComposition, owner identity.SubjectID, oldCookie *http.Cookie) *http.Cookie {
	t.Helper()
	issued, err := composition.RecoveryCredentials.Issue(ctx, owner, 15*time.Minute)
	if err != nil {
		t.Fatalf("issue trusted recovery credential: %v", err)
	}
	request := httptest.NewRequest(http.MethodPost, recoveryhttp.Path, strings.NewReader(`{"token":"`+issued.Plaintext+`"}`))
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	composition.Handler.ServeHTTP(response, request)
	if response.Code != http.StatusNoContent {
		t.Fatalf("recovery exchange status = %d, want 204; body=%s", response.Code, response.Body.String())
	}
	cookies := response.Result().Cookies()
	if len(cookies) != 1 || cookies[0].Name != sessionhttp.CookieName || cookies[0].Value == "" {
		t.Fatalf("replacement session cookie is incomplete: %#v", cookies)
	}
	oldResponse := performProductRequest(composition.Handler, http.MethodGet, "/v1/account", "", oldCookie, false)
	if oldResponse.Code != http.StatusUnauthorized {
		t.Fatalf("old recovery cookie status = %d, want 401; body=%s", oldResponse.Code, oldResponse.Body.String())
	}
	assertAccountOwner(t, composition.Handler, cookies[0], owner)
	replayRequest := httptest.NewRequest(http.MethodPost, recoveryhttp.Path, strings.NewReader(`{"token":"`+issued.Plaintext+`"}`))
	replayRequest.Header.Set("Content-Type", "application/json")
	replay := httptest.NewRecorder()
	composition.Handler.ServeHTTP(replay, replayRequest)
	if replay.Code != http.StatusUnauthorized {
		t.Fatalf("replayed recovery token status = %d, want 401; body=%s", replay.Code, replay.Body.String())
	}
	return cookies[0]
}

func provisionSessionKey(t *testing.T, ctx context.Context, database *sql.DB, subjectID identity.SubjectID) string {
	t.Helper()
	repository, err := persistence.NewPostgresAPIKeyRepository(database)
	if err != nil {
		t.Fatalf("construct API key repository: %v", err)
	}
	service, err := identity.NewAPIKeyService(repository)
	if err != nil {
		t.Fatalf("construct API key service: %v", err)
	}
	created, err := service.Create(ctx, subjectID, identity.AccessPolicy{
		Scopes: identity.ScopeGrant{Values: []identity.Scope{identity.ScopeSessionCreate}},
	})
	if err != nil || created.Plaintext == "" {
		t.Fatalf("provision sessions:create key: key=%#v error=%v", created.Key, err)
	}
	return created.Plaintext
}

func provisionNonImageInferenceKey(t *testing.T, ctx context.Context, database *sql.DB, subjectID identity.SubjectID) string {
	t.Helper()
	repository, err := persistence.NewPostgresAPIKeyRepository(database)
	if err != nil {
		t.Fatalf("construct API key repository: %v", err)
	}
	service, err := identity.NewAPIKeyService(repository)
	if err != nil {
		t.Fatalf("construct API key service: %v", err)
	}
	chatScope, err := identity.ParseScope("inference:chat")
	if err != nil {
		t.Fatal(err)
	}
	created, err := service.Create(ctx, subjectID, identity.AccessPolicy{
		Scopes: identity.ScopeGrant{Values: []identity.Scope{chatScope}},
		Restrictions: &identity.Restrictions{ModelAllowlist: &identity.ModelAllowlist{
			Values: []string{"openai/test"},
		}},
	})
	if err != nil || created.Plaintext == "" {
		t.Fatalf("provision non-image key: key=%#v error=%v", created.Key, err)
	}
	return created.Plaintext
}

func createProductSession(t *testing.T, handler http.Handler, credential string) *http.Cookie {
	t.Helper()
	request := httptest.NewRequest(http.MethodPost, sessionhttp.CollectionPath, nil)
	request.Header.Set("Authorization", "Bearer "+credential)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusCreated {
		t.Fatalf("session creation status = %d, want 201; body=%s", response.Code, response.Body.String())
	}
	cookies := response.Result().Cookies()
	if len(cookies) != 1 || cookies[0].Name != sessionhttp.CookieName || cookies[0].Value == "" || !cookies[0].Secure || !cookies[0].HttpOnly {
		t.Fatalf("session cookie is incomplete: %#v", cookies)
	}
	return cookies[0]
}

func assertAccountOwner(t *testing.T, handler http.Handler, cookie *http.Cookie, want identity.SubjectID) {
	t.Helper()
	response := performProductRequest(handler, http.MethodGet, "/v1/account", "", cookie, false)
	if response.Code != http.StatusOK {
		t.Fatalf("account status = %d, want 200; body=%s", response.Code, response.Body.String())
	}
	var payload struct {
		ID identity.SubjectID `json:"id"`
	}
	if json.Unmarshal(response.Body.Bytes(), &payload) != nil || payload.ID != want {
		t.Fatalf("account owner = %q, want %q; body=%s", payload.ID, want, response.Body.String())
	}
}

func createProductKey(t *testing.T, handler http.Handler, cookie *http.Cookie) (identity.KeyID, string) {
	t.Helper()
	response := performProductRequest(handler, http.MethodPost, "/v1/keys", `{"scopes":["inference:chat","inference:responses","inference:images","models:read"],"model_allowlist":["openai/test","openai/disabled"],"max_request_cost_micro_usd":500}`, cookie, true)
	if response.Code != http.StatusCreated {
		t.Fatalf("key creation status = %d, want 201; body=%s", response.Code, response.Body.String())
	}
	var payload struct {
		ID        identity.KeyID `json:"id"`
		Plaintext string         `json:"plaintext_key"`
	}
	if json.Unmarshal(response.Body.Bytes(), &payload) != nil || payload.Plaintext == "" {
		t.Fatalf("key creation did not return one-time secret: %s", response.Body.String())
	}
	return payload.ID, payload.Plaintext
}

func assertConfiguredModelsFilteredByKey(t *testing.T, handler http.Handler, plaintext string) {
	t.Helper()
	request := httptest.NewRequest(http.MethodGet, "/v1/models", nil)
	request.Header.Set("Authorization", "Bearer "+plaintext)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK {
		t.Fatalf("models status = %d, want 200; body=%s", response.Code, response.Body.String())
	}
	var payload struct {
		Object string               `json:"object"`
		Data   []modelcatalog.Model `json:"data"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &payload); err != nil || payload.Object != "list" || len(payload.Data) != 1 || payload.Data[0].ID != "openai/test" || payload.Data[0].Availability != modelcatalog.AvailabilityConfigured {
		t.Fatalf("filtered models payload = %#v, error=%v; body=%s", payload, err, response.Body.String())
	}
}

func assertKeySecretsReturnedOnce(t *testing.T, handler http.Handler, database *sql.DB, cookie *http.Cookie, owner identity.SubjectID, keyID identity.KeyID, plaintext, sessionCredential string) {
	t.Helper()
	response := performProductRequest(handler, http.MethodGet, "/v1/keys", "", cookie, false)
	if response.Code != http.StatusOK || strings.Contains(response.Body.String(), plaintext) || strings.Contains(response.Body.String(), sessionCredential) || strings.Contains(response.Body.String(), "plaintext_key") {
		t.Fatalf("key list repeated secret or failed: status=%d body=%s", response.Code, response.Body.String())
	}
	var persistedOwner string
	if err := database.QueryRowContext(context.Background(), `
SELECT subject_id
FROM independent_candidate_identity.api_keys
WHERE id = $1`, string(keyID)).Scan(&persistedOwner); err != nil {
		t.Fatalf("inspect created key owner: %v", err)
	}
	if persistedOwner != string(owner) {
		t.Fatalf("persisted key owner = %q, want %q", persistedOwner, owner)
	}
}

func TestProductTestDatabaseURLGuard(t *testing.T) {
	accepted := []string{
		"postgres://candidate:secret@127.0.0.1:5432/product_candidate_test",
		"postgresql://candidate:secret@localhost/product_smoke?sslmode=disable",
		"postgres://candidate:secret@[::1]:5432/http_candidate?connect_timeout=5&application_name=independent-candidate-integration",
	}
	for _, raw := range accepted {
		if _, err := validateProductTestDatabaseURL(raw); err != nil {
			t.Errorf("expected safe URL to pass: %v", err)
		}
	}
	rejected := []string{
		"postgres://candidate:secret@db.example.com/product_candidate_test",
		"postgres://candidate:secret@127.0.0.1/wheelrouter_test",
		"postgres://candidate:secret@127.0.0.1/product_candidate_test?search_path=public",
		"postgres://candidate:secret@127.0.0.1/product_candidate_test?sslmode=require",
		"postgres://candidate:secret@127.0.0.1/development",
		"postgres://candidate:secret@127.0.0.1/product%5fcandidate_test",
	}
	for _, raw := range rejected {
		if _, err := validateProductTestDatabaseURL(raw); err == nil {
			t.Errorf("expected unsafe URL to be rejected")
		}
	}
}

func assertWriteWithoutOriginRejected(t *testing.T, handler http.Handler, cookie *http.Cookie) {
	t.Helper()
	response := performProductRequest(handler, http.MethodPost, "/v1/keys", `{"scopes":["chat:completions"]}`, cookie, false)
	if response.Code != http.StatusForbidden {
		t.Fatalf("originless write status = %d, want 403; body=%s", response.Code, response.Body.String())
	}
}

func assertCrossSubjectKeyRevokeRejected(t *testing.T, handler http.Handler, otherCookie *http.Cookie, ownerKeyID identity.KeyID) {
	t.Helper()
	response := performProductRequest(handler, http.MethodDelete, "/v1/keys/"+string(ownerKeyID), "", otherCookie, true)
	if response.Code != http.StatusNotFound {
		t.Fatalf("cross-subject revoke status = %d, want 404; body=%s", response.Code, response.Body.String())
	}
}

func revokeCurrentSession(t *testing.T, handler http.Handler, cookie *http.Cookie) {
	t.Helper()
	response := performProductRequest(handler, http.MethodDelete, sessionhttp.CurrentPath, "", cookie, true)
	if response.Code != http.StatusNoContent {
		t.Fatalf("current-session revoke status = %d, want 204; body=%s", response.Code, response.Body.String())
	}
	cookies := response.Result().Cookies()
	if len(cookies) != 1 || cookies[0].Name != sessionhttp.CookieName || cookies[0].MaxAge >= 0 {
		t.Fatalf("session revoke did not expire cookie: %#v", cookies)
	}
}

func performProductRequest(handler http.Handler, method, path, body string, cookie *http.Cookie, trustedOrigin bool) *httptest.ResponseRecorder {
	var request *http.Request
	if body == "" {
		request = httptest.NewRequest(method, path, nil)
	} else {
		request = httptest.NewRequest(method, path, strings.NewReader(body))
		request.Header.Set("Content-Type", "application/json")
	}
	if cookie != nil {
		request.AddCookie(cookie)
	}
	if trustedOrigin {
		request.Header.Set("Origin", productTestOrigin)
		request.Header.Set("Sec-Fetch-Site", "same-origin")
	}
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	return response
}

func validateProductTestDatabaseURL(raw string) (string, error) {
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
		value, conversionErr := strconv.Atoi(port)
		if conversionErr != nil || value < 1 || value > 65535 {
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
	for _, marker := range forbiddenProductTestDatabaseMarkers {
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
			seconds, conversionErr := strconv.Atoi(values[0])
			if conversionErr != nil || seconds < 1 || seconds > 30 {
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

func productIntegrationResources(t *testing.T, databaseURL string) runtime.ResourceConfig {
	t.Helper()
	values := map[string]string{
		"INDEPENDENT_CANDIDATE_DATABASE_URL":                   databaseURL,
		"INDEPENDENT_CANDIDATE_REDIS_URL":                      "redis://127.0.0.1:16379/13",
		"INDEPENDENT_CANDIDATE_STORAGE_NAMESPACE":              "candidate.product-integration.storage",
		"INDEPENDENT_CANDIDATE_COOKIE_NAME":                    "candidate_product_integration_session",
		"INDEPENDENT_CANDIDATE_SESSION_SECRET":                 "candidate-product-integration-session-secret",
		"INDEPENDENT_CANDIDATE_PAYMENT_WEBHOOK_NAMESPACE":      "candidate.product-integration.payment.webhooks",
		"INDEPENDENT_CANDIDATE_PAYMENT_IDEMPOTENCY_NAMESPACE":  "candidate.product-integration.payment.idempotency",
		"INDEPENDENT_CANDIDATE_PROVIDER_SIDE_EFFECT_NAMESPACE": "candidate.product-integration.providers",
	}
	resources, err := runtime.ParseResourceConfig(func(key string) string { return values[key] }, nil)
	if err != nil {
		t.Fatalf("construct isolated product resources: %v", err)
	}
	return resources
}

func assertProductDatabase(t *testing.T, ctx context.Context, database *sql.DB, expected string) {
	t.Helper()
	var actual string
	if err := database.QueryRowContext(ctx, `SELECT current_database()`).Scan(&actual); err != nil {
		t.Fatalf("verify connected database: %v", err)
	}
	if actual != expected {
		t.Fatalf("connected database = %q, want validated test database %q", actual, expected)
	}
}

func resetProductSchema(t *testing.T, ctx context.Context, database *sql.DB, expectedDatabase string) {
	t.Helper()
	assertProductDatabase(t, ctx, database, expectedDatabase)
	if productTestSchema != "independent_candidate_identity" || productDropSchemaSQL != `DROP SCHEMA IF EXISTS independent_candidate_identity CASCADE` {
		t.Fatal("candidate cleanup target failed static guard")
	}
	if _, err := database.ExecContext(ctx, productDropSchemaSQL); err != nil {
		t.Fatalf("clean candidate schema: %v", err)
	}
}

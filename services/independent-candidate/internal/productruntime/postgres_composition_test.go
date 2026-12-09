package productruntime

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"database/sql/driver"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/creditbalancehttp"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/execution"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/fundedexecution"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/meteredexecution"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/modelcatalog"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/recoveryhttp"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/runtime"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/sessionauth"
)

const postgresCompositionOrigin = "https://console.wheelrouter.example"

func TestNewPostgresCompositionWiresProductWithoutDatabaseIO(t *testing.T) {
	var connections atomic.Int32
	database := sql.OpenDB(noIOConnector{connections: &connections})
	t.Cleanup(func() { _ = database.Close() })

	composition, err := NewPostgresComposition(database, testConfig(), testBuild(), completeTestReadiness(), completeTestSessionPolicy())
	if err != nil {
		t.Fatalf("NewPostgresComposition() error = %v", err)
	}
	if composition == nil || composition.Handler == nil || composition.RegistrationCredentials == nil {
		t.Fatalf("composition is incomplete: %#v", composition)
	}
	if got := connections.Load(); got != 0 {
		t.Fatalf("construction opened %d database connections, want 0", got)
	}

	response := httptest.NewRecorder()
	composition.Handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/healthz", nil))
	if response.Code != http.StatusOK {
		t.Fatalf("health status = %d, want 200", response.Code)
	}
	if got := connections.Load(); got != 0 {
		t.Fatalf("health check opened %d database connections, want 0", got)
	}
}

func TestNewPostgresCompositionFailsClosedForMissingDependencies(t *testing.T) {
	database := sql.OpenDB(noIOConnector{})
	t.Cleanup(func() { _ = database.Close() })

	tests := []struct {
		name      string
		database  *sql.DB
		readiness runtime.ReadinessDependencies
	}{
		{name: "database", database: nil, readiness: completeTestReadiness()},
		{name: "isolation", database: database, readiness: mutateReadiness(func(value *runtime.ReadinessDependencies) { value.IsolationVerified = false })},
		{name: "database probe", database: database, readiness: mutateReadiness(func(value *runtime.ReadinessDependencies) { value.Database = nil })},
		{name: "redis probe", database: database, readiness: mutateReadiness(func(value *runtime.ReadinessDependencies) { value.Redis = nil })},
		{name: "storage probe", database: database, readiness: mutateReadiness(func(value *runtime.ReadinessDependencies) { value.Storage = nil })},
		{name: "migration probe", database: database, readiness: mutateReadiness(func(value *runtime.ReadinessDependencies) { value.Migrations = nil })},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			composition, err := NewPostgresComposition(test.database, testConfig(), testBuild(), test.readiness, completeTestSessionPolicy())
			if composition != nil || !errors.Is(err, ErrInvalidConfiguration) {
				t.Fatalf("composition=%#v error=%v, want nil stable error", composition, err)
			}
		})
	}
}

func TestNewPostgresCompositionFailsClosedForInvalidSessionPolicy(t *testing.T) {
	database := sql.OpenDB(noIOConnector{})
	t.Cleanup(func() { _ = database.Close() })
	composition, err := NewPostgresComposition(
		database,
		testConfig(),
		testBuild(),
		completeTestReadiness(),
		sessionauth.RequestPolicy{},
	)
	if composition != nil || !errors.Is(err, ErrInvalidConfiguration) {
		t.Fatalf("composition=%#v error=%v, want nil stable error", composition, err)
	}
}

func TestNewPostgresCompositionDoesNotMountCredentialProvisioning(t *testing.T) {
	database := sql.OpenDB(noIOConnector{})
	t.Cleanup(func() { _ = database.Close() })
	composition, err := NewPostgresComposition(database, testConfig(), testBuild(), completeTestReadiness(), completeTestSessionPolicy())
	if err != nil {
		t.Fatalf("NewPostgresComposition() error = %v", err)
	}
	for _, path := range []string{"/v1/registration-credentials", "/internal/registration-credentials"} {
		response := httptest.NewRecorder()
		composition.Handler.ServeHTTP(response, httptest.NewRequest(http.MethodPost, path, nil))
		if response.Code != http.StatusNotFound {
			t.Fatalf("trusted seam path %q status = %d, want 404", path, response.Code)
		}
	}
}

func TestNewPostgresConfiguredCompositionWiresRecoveryAndModelsWithoutDatabaseIO(t *testing.T) {
	var connections atomic.Int32
	database := sql.OpenDB(noIOConnector{connections: &connections})
	t.Cleanup(func() { _ = database.Close() })

	composition, err := NewPostgresConfiguredComposition(
		database,
		testConfig(),
		testBuild(),
		completeTestReadiness(),
		completeTestSessionPolicy(),
		PostgresConfiguredOptions{Models: configuredTestModels(), Recovery: configuredTestRecovery()},
	)
	if err != nil {
		t.Fatalf("NewPostgresConfiguredComposition() error = %v", err)
	}
	if composition == nil || composition.Handler == nil || composition.RegistrationCredentials == nil || composition.RecoveryCredentials == nil {
		t.Fatalf("configured composition is incomplete: %#v", composition)
	}
	if got := connections.Load(); got != 0 {
		t.Fatalf("construction opened %d database connections, want 0", got)
	}

	models := httptest.NewRecorder()
	composition.Handler.ServeHTTP(models, httptest.NewRequest(http.MethodGet, "/v1/models", nil))
	if models.Code != http.StatusUnauthorized {
		t.Fatalf("configured models status = %d, want 401", models.Code)
	}
	recovery := httptest.NewRecorder()
	recoveryRequest := httptest.NewRequest(http.MethodPost, "/v1/account/recovery/exchange", nil)
	composition.Handler.ServeHTTP(recovery, recoveryRequest)
	if recovery.Code != http.StatusUnauthorized {
		t.Fatalf("configured recovery status = %d, want 401", recovery.Code)
	}
	images := httptest.NewRecorder()
	composition.Handler.ServeHTTP(images, httptest.NewRequest(http.MethodPost, "/v1/images/generations", nil))
	if images.Code != http.StatusNotFound {
		t.Fatalf("unconfigured images status = %d, want 404", images.Code)
	}
	usage := httptest.NewRecorder()
	composition.Handler.ServeHTTP(usage, httptest.NewRequest(http.MethodGet, "/v1/usage", nil))
	if usage.Code != http.StatusNotFound {
		t.Fatalf("unconfigured usage status = %d, want 404", usage.Code)
	}
	if got := connections.Load(); got != 0 {
		t.Fatalf("pre-persistence denials opened %d database connections, want 0", got)
	}
}

func TestNewPostgresConfiguredCompositionFailsClosedForIncompleteExplicitDependencies(t *testing.T) {
	database := sql.OpenDB(noIOConnector{})
	t.Cleanup(func() { _ = database.Close() })
	provider := execution.ChatProviderFunc(func(context.Context, execution.ChatRequest) (execution.ChatCompletion, error) {
		return execution.ChatCompletion{}, nil
	})
	responseProvider := execution.ResponseProviderFunc(func(context.Context, execution.ResponseRequest) (execution.ResponseResult, error) {
		return execution.ResponseResult{}, nil
	})
	imageProvider := execution.ImageGenerationProviderFunc(func(context.Context, execution.ImageGenerationRequest) (execution.ImageGenerationResult, error) {
		return execution.ImageGenerationResult{}, nil
	})
	streamProvider := testCompositionStreamProvider{}
	meteredProvider := testCompositionMeteredProvider{}
	meteredResponseProvider := testCompositionMeteredResponseProvider{}
	ids := testCompositionIDs{}
	requestIDs := testCompositionRequestIDs{}

	tests := []PostgresConfiguredOptions{
		{},
		{Models: configuredTestModels()},
		{Models: configuredTestModels(), Recovery: &PostgresRecoveryDependencies{}},
		{Models: configuredTestModels(), Recovery: configuredTestRecovery(), Chat: &PostgresChatDependencies{}},
		{Models: configuredTestModels(), Recovery: configuredTestRecovery(), ChatStream: &PostgresChatStreamDependencies{}},
		{Models: configuredTestModels(), Recovery: configuredTestRecovery(), ChatStream: &PostgresChatStreamDependencies{Provider: streamProvider}},
		{Models: configuredTestModels(), Recovery: configuredTestRecovery(), Chat: &PostgresChatDependencies{Provider: provider}, ChatStream: &PostgresChatStreamDependencies{}},
		{Models: configuredTestModels(), Recovery: configuredTestRecovery(), Responses: &PostgresResponseDependencies{}},
		{Models: configuredTestModels(), Recovery: configuredTestRecovery(), Images: &PostgresImageDependencies{}},
		{Models: configuredTestModels(), Recovery: configuredTestRecovery(), MeteredChat: &PostgresMeteredChatDependencies{}},
		{Models: configuredTestModels(), Recovery: configuredTestRecovery(), MeteredChat: &PostgresMeteredChatDependencies{IDs: ids, Provider: meteredProvider}},
		{Models: configuredTestModels(), Recovery: configuredTestRecovery(), MeteredChat: &PostgresMeteredChatDependencies{IDs: ids, ProviderName: "provider-a"}},
		{Models: configuredTestModels(), Recovery: configuredTestRecovery(), Chat: &PostgresChatDependencies{Provider: provider}, MeteredChat: &PostgresMeteredChatDependencies{IDs: ids, Provider: meteredProvider, ProviderName: "provider-a"}},
		{Models: configuredTestModels(), Recovery: configuredTestRecovery(), FundedChat: &PostgresFundedChatDependencies{}},
		{Models: configuredTestModels(), Recovery: configuredTestRecovery(), FundedChat: &PostgresFundedChatDependencies{IDs: ids, Provider: meteredProvider, ProviderName: "provider-funded"}},
		{Models: configuredTestModels(), Recovery: configuredTestRecovery(), FundedChat: &PostgresFundedChatDependencies{RequestIDs: requestIDs, Provider: meteredProvider, ProviderName: "provider-funded"}},
		{Models: configuredTestModels(), Recovery: configuredTestRecovery(), FundedChat: &PostgresFundedChatDependencies{RequestIDs: requestIDs, IDs: ids, ProviderName: "provider-funded"}},
		{Models: configuredTestModels(), Recovery: configuredTestRecovery(), FundedChat: &PostgresFundedChatDependencies{RequestIDs: requestIDs, IDs: ids, Provider: meteredProvider}},
		{Models: configuredTestModels(), Recovery: configuredTestRecovery(), Chat: &PostgresChatDependencies{Provider: provider}, FundedChat: &PostgresFundedChatDependencies{RequestIDs: requestIDs, IDs: ids, Provider: meteredProvider, ProviderName: "provider-funded"}},
		{Models: configuredTestModels(), Recovery: configuredTestRecovery(), MeteredChat: &PostgresMeteredChatDependencies{IDs: ids, Provider: meteredProvider, ProviderName: "provider-a"}, FundedChat: &PostgresFundedChatDependencies{RequestIDs: requestIDs, IDs: ids, Provider: meteredProvider, ProviderName: "provider-funded"}},
		{Models: configuredTestModels(), Recovery: configuredTestRecovery(), MeteredResponses: &PostgresMeteredResponseDependencies{}},
		{Models: configuredTestModels(), Recovery: configuredTestRecovery(), MeteredResponses: &PostgresMeteredResponseDependencies{IDs: ids, Provider: meteredResponseProvider}},
		{Models: configuredTestModels(), Recovery: configuredTestRecovery(), MeteredResponses: &PostgresMeteredResponseDependencies{IDs: ids, ProviderName: "provider-responses"}},
		{Models: configuredTestModels(), Recovery: configuredTestRecovery(), Responses: &PostgresResponseDependencies{Provider: responseProvider}, MeteredResponses: &PostgresMeteredResponseDependencies{IDs: ids, Provider: meteredResponseProvider, ProviderName: "provider-responses"}},
	}
	for index, options := range tests {
		composition, err := NewPostgresConfiguredComposition(database, testConfig(), testBuild(), completeTestReadiness(), completeTestSessionPolicy(), options)
		if composition != nil || !errors.Is(err, ErrInvalidConfiguration) {
			t.Fatalf("case %d composition=%#v error=%v, want nil stable error", index, composition, err)
		}
	}

	composition, err := NewPostgresConfiguredComposition(database, testConfig(), testBuild(), completeTestReadiness(), completeTestSessionPolicy(), PostgresConfiguredOptions{
		Models: configuredTestModels(), Recovery: configuredTestRecovery(),
		Chat: &PostgresChatDependencies{Provider: provider}, ChatStream: &PostgresChatStreamDependencies{Provider: streamProvider},
		Responses: &PostgresResponseDependencies{Provider: responseProvider},
		Images:    &PostgresImageDependencies{Provider: imageProvider},
	})
	if err != nil || composition == nil {
		t.Fatalf("complete chat composition=%#v error=%v, want configured handler", composition, err)
	}
}

func TestNewPostgresConfiguredCompositionExplicitlyWiresMeteredChatAndUsageWithoutDatabaseIO(t *testing.T) {
	var connections atomic.Int32
	database := sql.OpenDB(noIOConnector{connections: &connections})
	t.Cleanup(func() { _ = database.Close() })
	composition, err := NewPostgresConfiguredComposition(database, testConfig(), testBuild(), completeTestReadiness(), completeTestSessionPolicy(), PostgresConfiguredOptions{
		Models: configuredTestModels(), Recovery: configuredTestRecovery(), UsageRead: true,
		MeteredChat: &PostgresMeteredChatDependencies{IDs: testCompositionIDs{}, Provider: testCompositionMeteredProvider{}, ProviderName: "provider-a"},
	})
	if err != nil || composition == nil {
		t.Fatalf("composition=%#v error=%v", composition, err)
	}
	response := httptest.NewRecorder()
	composition.Handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/v1/usage", nil))
	if response.Code != http.StatusUnauthorized || connections.Load() != 0 {
		t.Fatalf("usage status=%d connections=%d", response.Code, connections.Load())
	}
}

func TestNewPostgresConfiguredCompositionExplicitlyWiresFundedChatWithoutDatabaseIO(t *testing.T) {
	var connections atomic.Int32
	database := sql.OpenDB(noIOConnector{connections: &connections})
	t.Cleanup(func() { _ = database.Close() })
	composition, err := NewPostgresConfiguredComposition(database, testConfig(), testBuild(), completeTestReadiness(), completeTestSessionPolicy(), PostgresConfiguredOptions{
		Models: configuredTestModels(), Recovery: configuredTestRecovery(),
		FundedChat: &PostgresFundedChatDependencies{RequestIDs: testCompositionRequestIDs{}, IDs: testCompositionIDs{}, Provider: testCompositionMeteredProvider{}, ProviderName: "provider-funded"},
	})
	if err != nil || composition == nil {
		t.Fatalf("composition=%#v error=%v", composition, err)
	}
	response := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(`{"model":"openai/test","messages":[{"role":"user","content":"hello"}],"max_tokens":1}`))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-Request-ID", "attacker-controlled")
	composition.Handler.ServeHTTP(response, request)
	if response.Code != http.StatusUnauthorized || connections.Load() != 0 {
		t.Fatalf("funded chat status=%d connections=%d", response.Code, connections.Load())
	}
}

func TestNewPostgresConfiguredCompositionExplicitlyWiresMeteredResponsesWithoutDatabaseIO(t *testing.T) {
	var connections atomic.Int32
	database := sql.OpenDB(noIOConnector{connections: &connections})
	t.Cleanup(func() { _ = database.Close() })
	composition, err := NewPostgresConfiguredComposition(database, testConfig(), testBuild(), completeTestReadiness(), completeTestSessionPolicy(), PostgresConfiguredOptions{
		Models: configuredTestModels(), Recovery: configuredTestRecovery(),
		MeteredResponses: &PostgresMeteredResponseDependencies{IDs: testCompositionIDs{}, Provider: testCompositionMeteredResponseProvider{}, ProviderName: "provider-responses"},
	})
	if err != nil || composition == nil {
		t.Fatalf("composition=%#v error=%v", composition, err)
	}
	response := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/v1/responses", strings.NewReader(`{"model":"openai/test","input":"hello","max_output_tokens":1}`))
	request.Header.Set("Content-Type", "application/json")
	composition.Handler.ServeHTTP(response, request)
	if response.Code != http.StatusUnauthorized || connections.Load() != 0 {
		t.Fatalf("responses status=%d connections=%d", response.Code, connections.Load())
	}
}

func TestNewPostgresConfiguredCompositionExplicitlyWiresCreditBalanceWithoutDatabaseIO(t *testing.T) {
	var connections atomic.Int32
	database := sql.OpenDB(noIOConnector{connections: &connections})
	t.Cleanup(func() { _ = database.Close() })
	composition, err := NewPostgresConfiguredComposition(database, testConfig(), testBuild(), completeTestReadiness(), completeTestSessionPolicy(), PostgresConfiguredOptions{
		Models: configuredTestModels(), Recovery: configuredTestRecovery(), CreditBalanceRead: true,
	})
	if err != nil || composition == nil {
		t.Fatalf("composition=%#v error=%v", composition, err)
	}
	response := httptest.NewRecorder()
	composition.Handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, creditbalancehttp.Path, nil))
	if response.Code != http.StatusUnauthorized || connections.Load() != 0 {
		t.Fatalf("credit balance status=%d connections=%d", response.Code, connections.Load())
	}

	disabled, err := NewPostgresConfiguredComposition(database, testConfig(), testBuild(), completeTestReadiness(), completeTestSessionPolicy(), PostgresConfiguredOptions{
		Models: configuredTestModels(), Recovery: configuredTestRecovery(),
	})
	if err != nil {
		t.Fatal(err)
	}
	response = httptest.NewRecorder()
	disabled.Handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, creditbalancehttp.Path, nil))
	if response.Code != http.StatusNotFound || connections.Load() != 0 {
		t.Fatalf("disabled credit balance status=%d connections=%d", response.Code, connections.Load())
	}
}

type testCompositionStreamProvider struct{}

func (testCompositionStreamProvider) Stream(context.Context, execution.ChatRequest) (execution.ChatStream, error) {
	return nil, errors.New("provider unavailable")
}

type testCompositionMeteredProvider struct{}

func (testCompositionMeteredProvider) CompleteMetered(context.Context, execution.ChatRequest) (meteredexecution.MeteredChatResult, error) {
	return meteredexecution.MeteredChatResult{}, errors.New("provider unavailable")
}

type testCompositionMeteredResponseProvider struct{}

func (testCompositionMeteredResponseProvider) RespondMetered(context.Context, execution.ResponseRequest) (meteredexecution.MeteredResponseResult, error) {
	return meteredexecution.MeteredResponseResult{}, errors.New("provider unavailable")
}

type testCompositionIDs struct{}

func (testCompositionIDs) NewID(kind meteredexecution.IDKind) (string, error) {
	return string(kind) + "_test", nil
}

type testCompositionRequestIDs struct{}

func (testCompositionRequestIDs) ResolveRequestID(context.Context) (string, error) {
	return "trusted_request_test", nil
}

var _ fundedexecution.RequestIdentityResolver = testCompositionRequestIDs{}

func TestPostgresConfiguredCompositionRateLimitsRecoveryBeforePersistence(t *testing.T) {
	var connections atomic.Int32
	database := sql.OpenDB(noIOConnector{connections: &connections})
	t.Cleanup(func() { _ = database.Close() })
	recovery := configuredTestRecovery()
	recovery.Limiter = recoveryAttemptLimiterFunc(func(context.Context, [sha256.Size]byte, time.Time) (recoveryhttp.LimitDecision, error) {
		return recoveryhttp.LimitDecision{RetryAfter: time.Second}, nil
	})
	composition, err := NewPostgresConfiguredComposition(database, testConfig(), testBuild(), completeTestReadiness(), completeTestSessionPolicy(), PostgresConfiguredOptions{
		Models: configuredTestModels(), Recovery: recovery,
	})
	if err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequest(http.MethodPost, recoveryhttp.Path, strings.NewReader(`{"token":`))
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	composition.Handler.ServeHTTP(response, request)
	if response.Code != http.StatusTooManyRequests || response.Header().Get("Retry-After") != "1" || connections.Load() != 0 {
		t.Fatalf("status=%d retry-after=%q connections=%d", response.Code, response.Header().Get("Retry-After"), connections.Load())
	}
}

func configuredTestRecovery() *PostgresRecoveryDependencies {
	return &PostgresRecoveryDependencies{
		Partitions: recoveryhttp.PartitionResolverFunc(func(*http.Request) (string, error) { return "test-ingress", nil }),
		Limiter: recoveryAttemptLimiterFunc(func(context.Context, [sha256.Size]byte, time.Time) (recoveryhttp.LimitDecision, error) {
			return recoveryhttp.LimitDecision{Allowed: true}, nil
		}),
	}
}

type recoveryAttemptLimiterFunc func(context.Context, [sha256.Size]byte, time.Time) (recoveryhttp.LimitDecision, error)

func (limit recoveryAttemptLimiterFunc) AllowRecoveryAttempt(ctx context.Context, partition [sha256.Size]byte, now time.Time) (recoveryhttp.LimitDecision, error) {
	return limit(ctx, partition, now)
}

func configuredTestModels() []modelcatalog.ConfiguredModel {
	pricing := modelcatalog.TokenPricing{InputMicroUSDPerMillionTokens: 100, OutputMicroUSDPerMillionTokens: 200}
	imagePricing := modelcatalog.ImagePricing{PerImageMicroUSD: map[string]int64{"1024x1024": 300}}
	return []modelcatalog.ConfiguredModel{{
		ID: "openai/test", OwnedBy: "openai", CreatedAt: time.Unix(1, 0),
		Capabilities: modelcatalog.Capabilities{TextInput: true, TextOutput: true, ImageOutput: true},
		Endpoints:    modelcatalog.EndpointCapabilities{ChatCompletions: true, Responses: true, ImageGeneration: true},
		Pricing:      &pricing, ImagePricing: &imagePricing, Enabled: true,
	}}
}

type noIOConnector struct{ connections *atomic.Int32 }

func (connector noIOConnector) Connect(context.Context) (driver.Conn, error) {
	if connector.connections != nil {
		connector.connections.Add(1)
	}
	return nil, errors.New("database access forbidden by construction test")
}

func (noIOConnector) Driver() driver.Driver { return noIODriver{} }

type noIODriver struct{}

func (noIODriver) Open(string) (driver.Conn, error) {
	return nil, errors.New("database access forbidden by construction test")
}

func completeTestReadiness() runtime.ReadinessDependencies {
	pass := runtime.ProbeFunc(func(context.Context) error { return nil })
	return runtime.ReadinessDependencies{
		IsolationVerified: true,
		Database:          pass,
		Redis:             pass,
		Storage:           pass,
		Migrations:        pass,
	}
}

func mutateReadiness(mutate func(*runtime.ReadinessDependencies)) runtime.ReadinessDependencies {
	dependencies := completeTestReadiness()
	mutate(&dependencies)
	return dependencies
}

func completeTestSessionPolicy() sessionauth.RequestPolicy {
	return sessionauth.RequestPolicy{TrustedOrigins: []string{postgresCompositionOrigin}}
}

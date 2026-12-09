package productruntime

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"strings"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/creditbalancehttp"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/creditledger"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/creditreservation"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/execution"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/fundedexecution"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/httpauth"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/meteredexecution"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/modelcatalog"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/persistence"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/recoveryhttp"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/registration"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/runtime"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/sessionauth"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usagehttp"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageledger"
)

// PostgresComposition is the explicit, fully PostgreSQL-backed product
// composition. The caller retains ownership of Database and is responsible
// for opening, migrating, probing, and closing it.
//
// RegistrationCredentials is intentionally a trusted provisioning seam. It is
// not mounted by Handler and must only be called by a trusted operator path.
type PostgresComposition struct {
	Handler                 http.Handler
	RegistrationCredentials *registration.CredentialIssuer
}

// PostgresChatDependencies keeps provider dispatch explicit. Pricing is
// always derived from the same private catalog configured on the composition,
// so callers cannot authorize against a divergent price source.
type PostgresChatDependencies struct {
	Provider execution.ChatProvider
}

// PostgresChatStreamDependencies explicitly enables SSE on the same Chat
// endpoint. It is valid only alongside the non-streaming Chat provider, so a
// request can select exactly one provider without an ambiguous fallback.
type PostgresChatStreamDependencies struct {
	Provider execution.ChatStreamProvider
}

// PostgresMeteredChatDependencies explicitly replaces the ordinary Chat
// provider with a durable usage-coordinated provider. All fields are trusted
// process dependencies; none are selected from request data.
type PostgresMeteredChatDependencies struct {
	IDs          meteredexecution.IDGenerator
	Provider     meteredexecution.MeteredChatProvider
	ProviderName string
}

// PostgresFundedChatDependencies explicitly enables the credit-funded,
// usage-metered Chat coordinator. RequestIDs must be derived from trusted
// ingress state and remain stable across retries; caller headers are not used.
type PostgresFundedChatDependencies struct {
	RequestIDs   fundedexecution.RequestIdentityResolver
	IDs          meteredexecution.IDGenerator
	Provider     meteredexecution.MeteredChatProvider
	ProviderName string
}

type PostgresResponseDependencies struct {
	Provider execution.ResponseProvider
}

// PostgresMeteredResponseDependencies explicitly replaces the ordinary
// Responses provider with durable usage coordination. These trusted process
// dependencies are never selected from request data.
type PostgresMeteredResponseDependencies struct {
	IDs          meteredexecution.IDGenerator
	Provider     meteredexecution.MeteredResponseProvider
	ProviderName string
}

// PostgresImageDependencies explicitly enables non-streaming image
// generations. The provider is injected and no upstream network adapter is
// selected by this composition.
type PostgresImageDependencies struct {
	Provider execution.ImageGenerationProvider
}

// PostgresRecoveryDependencies are mandatory for the explicitly mounted
// recovery exchange. Production callers must provide a trusted ingress
// partition resolver and a shared-store limiter suitable for every replica.
type PostgresRecoveryDependencies struct {
	Partitions recoveryhttp.AttemptPartitionResolver
	Limiter    recoveryhttp.AttemptLimiter
}

// PostgresConfiguredOptions is the opt-in product surface beyond the base
// account composition. Models are configured facts, not provider-health
// evidence. Chat remains absent unless both explicit dependencies are set.
type PostgresConfiguredOptions struct {
	Models            []modelcatalog.ConfiguredModel
	Chat              *PostgresChatDependencies
	ChatStream        *PostgresChatStreamDependencies
	MeteredChat       *PostgresMeteredChatDependencies
	FundedChat        *PostgresFundedChatDependencies
	Responses         *PostgresResponseDependencies
	MeteredResponses  *PostgresMeteredResponseDependencies
	Images            *PostgresImageDependencies
	Recovery          *PostgresRecoveryDependencies
	UsageRead         bool
	CreditBalanceRead bool
}

// PostgresConfiguredComposition mounts recovery exchange and authenticated
// configured model discovery. RecoveryCredentials is a trusted issuance seam,
// never an HTTP delivery endpoint.
type PostgresConfiguredComposition struct {
	Handler                 http.Handler
	RegistrationCredentials *registration.CredentialIssuer
	RecoveryCredentials     *identity.RecoveryService
}

// NewPostgresComposition wires the complete product runtime from an already
// opened candidate database. Construction performs no database I/O, runs no
// migrations, starts no listener, and contacts no provider or payment system.
// Missing or unverified dependencies fail closed before any handler is
// returned.
func NewPostgresComposition(database *persistence.OpenPostgresDatabase, config runtime.Config, build runtime.Build, readiness runtime.ReadinessDependencies, sessionPolicy sessionauth.RequestPolicy) (*PostgresComposition, error) {
	if database == nil || !completeReadiness(readiness) {
		return nil, ErrInvalidConfiguration
	}

	registrationRepository, err := persistence.NewPostgresRegistrationRepository(database)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	registrar, err := registration.NewService(registrationRepository)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}

	credentialRepository, err := persistence.NewPostgresRegistrationCredentialRepository(database)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	credentialIssuer, err := registration.NewCredentialIssuer(credentialRepository)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}

	subjectRepository, err := persistence.NewPostgresSubjectRepository(database)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	subjectService, err := identity.NewSubjectService(subjectRepository)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}

	apiKeyRepository, err := persistence.NewPostgresAPIKeyRepository(database)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	apiKeyService, err := identity.NewAPIKeyService(apiKeyRepository)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}

	sessionRepository, err := persistence.NewPostgresSessionRepository(database)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	sessionService, err := identity.NewSessionService(sessionRepository)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}

	handler, err := NewHandler(config, build, Dependencies{
		Registrar:            registrar,
		SubjectManager:       subjectService,
		APIKeyManager:        apiKeyService,
		SessionCredentials:   apiKeyService,
		SessionAuthenticator: sessionService,
		SessionRequestPolicy: sessionPolicy,
		SessionManager:       sessionService,
		Readiness:            readiness,
	})
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	return &PostgresComposition{
		Handler:                 handler,
		RegistrationCredentials: credentialIssuer,
	}, nil
}

// NewPostgresConfiguredComposition is a separate, explicit opt-in assembly.
// It does not change NewPostgresComposition, run migrations, start a listener,
// deliver recovery credentials, or contact a provider or payment system.
func NewPostgresConfiguredComposition(database *persistence.OpenPostgresDatabase, config runtime.Config, build runtime.Build, readiness runtime.ReadinessDependencies, sessionPolicy sessionauth.RequestPolicy, options PostgresConfiguredOptions) (*PostgresConfiguredComposition, error) {
	if len(options.Models) == 0 || options.Recovery == nil || options.Recovery.Partitions == nil || options.Recovery.Limiter == nil ||
		(options.Chat != nil && options.Chat.Provider == nil) ||
		(options.Chat != nil && options.MeteredChat != nil) ||
		(options.FundedChat != nil && (options.Chat != nil || options.MeteredChat != nil)) ||
		(options.ChatStream != nil && (options.ChatStream.Provider == nil || options.Chat == nil || options.Chat.Provider == nil)) ||
		(options.MeteredChat != nil && (options.MeteredChat.IDs == nil || options.MeteredChat.Provider == nil || options.MeteredChat.ProviderName == "")) ||
		(options.FundedChat != nil && (options.FundedChat.RequestIDs == nil || options.FundedChat.IDs == nil || options.FundedChat.Provider == nil || options.FundedChat.ProviderName == "")) ||
		(options.Responses != nil && options.Responses.Provider == nil) ||
		(options.Responses != nil && options.MeteredResponses != nil) ||
		(options.MeteredResponses != nil && (options.MeteredResponses.IDs == nil || options.MeteredResponses.Provider == nil || options.MeteredResponses.ProviderName == "")) ||
		(options.Images != nil && options.Images.Provider == nil) {
		return nil, ErrInvalidConfiguration
	}
	base, err := NewPostgresComposition(database, config, build, readiness, sessionPolicy)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}

	apiKeyRepository, err := persistence.NewPostgresAPIKeyRepository(database)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	apiKeyService, err := identity.NewAPIKeyService(apiKeyRepository)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	catalog, err := modelcatalog.NewService(options.Models)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	models, err := httpauth.NewProtectedModelsHandler(apiKeyService, catalog)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}

	recoveryRepository, err := persistence.NewPostgresRecoveryCredentialRepository(database)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	recoveryCredentials, err := identity.NewRecoveryService(recoveryRepository)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	exchangeRepository, err := persistence.NewPostgresRecoveryExchangeRepository(database)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	exchange, err := identity.NewRecoveryExchangeService(exchangeRepository)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}
	recovery, err := recoveryhttp.NewRateLimitedHandler(exchange, options.Recovery.Partitions, options.Recovery.Limiter)
	if err != nil {
		return nil, ErrInvalidConfiguration
	}

	var usageRepository *persistence.PostgresUsageLedgerRepository
	if options.MeteredChat != nil || options.FundedChat != nil || options.MeteredResponses != nil || options.UsageRead {
		usageRepository, err = persistence.NewPostgresUsageLedgerRepository(database)
		if err != nil {
			return nil, ErrInvalidConfiguration
		}
	}

	var chat http.Handler
	if options.Chat != nil || options.MeteredChat != nil || options.FundedChat != nil {
		estimator, createErr := httpauth.NewCatalogRequestCostEstimator(catalog)
		if createErr != nil {
			return nil, ErrInvalidConfiguration
		}
		var provider execution.ChatProvider
		if options.Chat != nil {
			provider = options.Chat.Provider
		} else if options.MeteredChat != nil {
			ledger, ledgerErr := usageledger.NewService(usageRepository)
			if ledgerErr != nil {
				return nil, ErrInvalidConfiguration
			}
			provider, createErr = meteredexecution.NewChatCoordinator(ledger, options.MeteredChat.IDs, options.MeteredChat.Provider, options.MeteredChat.ProviderName)
			if createErr != nil {
				return nil, ErrInvalidConfiguration
			}
		} else {
			ledger, ledgerErr := usageledger.NewService(usageRepository)
			if ledgerErr != nil {
				return nil, ErrInvalidConfiguration
			}
			reservationRepository, repositoryErr := persistence.NewPostgresCreditReservationRepository(database)
			if repositoryErr != nil {
				return nil, ErrInvalidConfiguration
			}
			reservations, reservationErr := creditreservation.NewService(reservationRepository)
			if reservationErr != nil {
				return nil, ErrInvalidConfiguration
			}
			provider, createErr = fundedexecution.NewChatCoordinator(reservations, ledger, options.FundedChat.RequestIDs, options.FundedChat.IDs, options.FundedChat.Provider, options.FundedChat.ProviderName)
			if createErr != nil {
				return nil, ErrInvalidConfiguration
			}
		}
		executor, createErr := execution.NewChatHandler(provider)
		if createErr != nil {
			return nil, ErrInvalidConfiguration
		}
		chatExecution := http.Handler(executor)
		if options.ChatStream != nil {
			streaming, streamErr := execution.NewChatStreamHandler(options.ChatStream.Provider)
			if streamErr != nil {
				return nil, ErrInvalidConfiguration
			}
			chatExecution = &chatModeHandler{nonStreaming: executor, streaming: streaming}
		}
		chat, createErr = httpauth.NewProtectedOpenAIHandler(apiKeyService, estimator, httpauth.OpenAIHandlers{
			ChatCompletions: chatExecution,
			Responses:       http.NotFoundHandler(),
			ImageGeneration: http.NotFoundHandler(),
		})
		if createErr != nil {
			return nil, ErrInvalidConfiguration
		}
	}

	var browserReadBoundary *sessionauth.Boundary
	if options.UsageRead || options.CreditBalanceRead {
		sessionRepository, createErr := persistence.NewPostgresSessionRepository(database)
		if createErr != nil {
			return nil, ErrInvalidConfiguration
		}
		sessions, createErr := identity.NewSessionService(sessionRepository)
		if createErr != nil {
			return nil, ErrInvalidConfiguration
		}
		browserReadBoundary, createErr = sessionauth.NewBoundary(sessions, sessionPolicy)
		if createErr != nil {
			return nil, ErrInvalidConfiguration
		}
	}

	var usage http.Handler
	if options.UsageRead {
		usageHandler, createErr := usagehttp.NewHandler(sessionauth.ContextResolver{}, usageRepository)
		if createErr != nil {
			return nil, ErrInvalidConfiguration
		}
		usage = browserReadBoundary.Wrap(usageHandler)
	}

	var creditBalance http.Handler
	if options.CreditBalanceRead {
		creditRepository, createErr := persistence.NewPostgresCustomerCreditRepository(database)
		if createErr != nil {
			return nil, ErrInvalidConfiguration
		}
		credits, createErr := creditledger.NewService(creditRepository)
		if createErr != nil {
			return nil, ErrInvalidConfiguration
		}
		balanceHandler, createErr := creditbalancehttp.NewHandler(sessionauth.ContextResolver{}, credits)
		if createErr != nil {
			return nil, ErrInvalidConfiguration
		}
		creditBalance = browserReadBoundary.Wrap(balanceHandler)
	}

	var responses http.Handler
	if options.Responses != nil || options.MeteredResponses != nil {
		estimator, createErr := httpauth.NewCatalogRequestCostEstimator(catalog)
		if createErr != nil {
			return nil, ErrInvalidConfiguration
		}
		var provider execution.ResponseProvider
		if options.Responses != nil {
			provider = options.Responses.Provider
		} else {
			ledger, ledgerErr := usageledger.NewService(usageRepository)
			if ledgerErr != nil {
				return nil, ErrInvalidConfiguration
			}
			provider, createErr = meteredexecution.NewResponseCoordinator(ledger, options.MeteredResponses.IDs, options.MeteredResponses.Provider, options.MeteredResponses.ProviderName)
			if createErr != nil {
				return nil, ErrInvalidConfiguration
			}
		}
		executor, createErr := execution.NewResponseHandler(provider)
		if createErr != nil {
			return nil, ErrInvalidConfiguration
		}
		responses, createErr = httpauth.NewProtectedOpenAIHandler(apiKeyService, estimator, httpauth.OpenAIHandlers{
			ChatCompletions: http.NotFoundHandler(),
			Responses:       executor,
			ImageGeneration: http.NotFoundHandler(),
		})
		if createErr != nil {
			return nil, ErrInvalidConfiguration
		}
	}

	var images http.Handler
	if options.Images != nil {
		estimator, createErr := httpauth.NewCatalogRequestCostEstimator(catalog)
		if createErr != nil {
			return nil, ErrInvalidConfiguration
		}
		executor, createErr := execution.NewImageGenerationHandler(options.Images.Provider)
		if createErr != nil {
			return nil, ErrInvalidConfiguration
		}
		images, createErr = httpauth.NewProtectedOpenAIHandler(apiKeyService, estimator, httpauth.OpenAIHandlers{
			ChatCompletions: http.NotFoundHandler(),
			Responses:       http.NotFoundHandler(),
			ImageGeneration: executor,
		})
		if createErr != nil {
			return nil, ErrInvalidConfiguration
		}
	}

	return &PostgresConfiguredComposition{
		Handler:                 &configuredPostgresHandler{base: base.Handler, recovery: recovery, models: models, chat: chat, responses: responses, images: images, usage: usage, creditBalance: creditBalance},
		RegistrationCredentials: base.RegistrationCredentials,
		RecoveryCredentials:     recoveryCredentials,
	}, nil
}

type chatModeHandler struct {
	nonStreaming http.Handler
	streaming    http.Handler
}

func (handler *chatModeHandler) ServeHTTP(w http.ResponseWriter, request *http.Request) {
	body, err := io.ReadAll(request.Body)
	if err != nil {
		handler.nonStreaming.ServeHTTP(w, request)
		return
	}
	_ = request.Body.Close()
	request.Body = io.NopCloser(bytes.NewReader(body))
	request.ContentLength = int64(len(body))
	var mode struct {
		Stream bool `json:"stream"`
	}
	if json.Unmarshal(body, &mode) == nil && mode.Stream {
		handler.streaming.ServeHTTP(w, request)
		return
	}
	handler.nonStreaming.ServeHTTP(w, request)
}

type configuredPostgresHandler struct {
	base          http.Handler
	recovery      http.Handler
	models        http.Handler
	chat          http.Handler
	responses     http.Handler
	images        http.Handler
	usage         http.Handler
	creditBalance http.Handler
}

func (handler *configuredPostgresHandler) ServeHTTP(w http.ResponseWriter, request *http.Request) {
	switch request.URL.EscapedPath() {
	case recoveryhttp.Path:
		handler.recovery.ServeHTTP(w, request)
	case httpauth.ModelsPath:
		handler.models.ServeHTTP(w, request)
	case "/v1/chat/completions", "/api/v1/chat/completions":
		if handler.chat == nil {
			http.NotFound(w, request)
			return
		}
		handler.chat.ServeHTTP(w, request)
	case "/v1/responses", "/api/v1/responses":
		if handler.responses == nil {
			http.NotFound(w, request)
			return
		}
		handler.responses.ServeHTTP(w, request)
	case "/v1/images/generations", "/api/v1/images/generations":
		if handler.images == nil {
			http.NotFound(w, request)
			return
		}
		handler.images.ServeHTTP(w, request)
	case usagehttp.CollectionPath:
		if handler.usage == nil {
			http.NotFound(w, request)
			return
		}
		handler.usage.ServeHTTP(w, request)
	case creditbalancehttp.Path:
		if handler.creditBalance == nil {
			http.NotFound(w, request)
			return
		}
		handler.creditBalance.ServeHTTP(w, request)
	default:
		if strings.HasPrefix(request.URL.EscapedPath(), usagehttp.CollectionPath+"/") && handler.usage != nil {
			handler.usage.ServeHTTP(w, request)
			return
		}
		handler.base.ServeHTTP(w, request)
	}
}

func completeReadiness(dependencies runtime.ReadinessDependencies) bool {
	return dependencies.IsolationVerified &&
		dependencies.Database != nil &&
		dependencies.Redis != nil &&
		dependencies.Storage != nil &&
		dependencies.Migrations != nil
}

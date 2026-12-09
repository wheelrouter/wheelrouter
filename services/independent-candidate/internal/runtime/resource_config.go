package runtime

import (
	"errors"
	"net"
	"net/url"
	"os"
	"path"
	"regexp"
	"strconv"
	"strings"
)

const (
	databaseURLEnv                 = "INDEPENDENT_CANDIDATE_DATABASE_URL"
	redisURLEnv                    = "INDEPENDENT_CANDIDATE_REDIS_URL"
	storageNamespaceEnv            = "INDEPENDENT_CANDIDATE_STORAGE_NAMESPACE"
	cookieNameEnv                  = "INDEPENDENT_CANDIDATE_COOKIE_NAME"
	sessionSecretEnv               = "INDEPENDENT_CANDIDATE_SESSION_SECRET"
	paymentWebhookNamespaceEnv     = "INDEPENDENT_CANDIDATE_PAYMENT_WEBHOOK_NAMESPACE"
	paymentIdempotencyNamespaceEnv = "INDEPENDENT_CANDIDATE_PAYMENT_IDEMPOTENCY_NAMESPACE"
	providerSideEffectNamespaceEnv = "INDEPENDENT_CANDIDATE_PROVIDER_SIDE_EFFECT_NAMESPACE"
)

var (
	namespacePattern = regexp.MustCompile(`(?i)^[a-z][a-z0-9]*(?:[._:-][a-z0-9]+)+$`)
	cookiePattern    = regexp.MustCompile(`^(?:__Host-)?[A-Za-z0-9][A-Za-z0-9._-]{2,127}$`)

	reservedResourceNames = map[string]struct{}{
		"wheelrouter.storage":                {},
		"sub2api.storage":                    {},
		"sub2api-managed.storage":            {},
		"wheelrouter.stripe.webhooks":        {},
		"sub2api.stripe.webhooks":            {},
		"sub2api-managed.stripe.webhooks":    {},
		"wheelrouter.stripe.idempotency":     {},
		"sub2api.stripe.idempotency":         {},
		"sub2api-managed.stripe.idempotency": {},
		"wheelrouter.providers":              {},
		"sub2api.providers":                  {},
		"sub2api-managed.providers":          {},
		"better-auth.session_token":          {},
		"__secure-better-auth.session_token": {},
		"agw_core_session":                   {},
		"__host-agw_core_session":            {},
		"agw_core_2fa":                       {},
		"__host-agw_core_2fa":                {},
	}
)

type ResourceKind string

const (
	DatabaseResource           ResourceKind = "database"
	RedisResource              ResourceKind = "redis"
	StorageResource            ResourceKind = "storage"
	CookieResource             ResourceKind = "cookie"
	SessionResource            ResourceKind = "session"
	PaymentWebhookResource     ResourceKind = "payment_webhook"
	PaymentIdempotencyResource ResourceKind = "payment_idempotency"
	ProviderSideEffectResource ResourceKind = "provider_side_effect"
)

// KnownResourceIdentities contains normalized identities owned by another
// track. Callers may supply them without granting this package access to
// ambient DATABASE_URL, REDIS_URL, or any other application configuration.
type KnownResourceIdentities map[ResourceKind][]string

// ResourceConfig deliberately keeps every value private. Future client
// constructors may use the explicit accessors, while logging and JSON
// encoding cannot accidentally dump credentials or resource locations.
type ResourceConfig struct {
	databaseURL                 string
	redisURL                    string
	storageNamespace            string
	cookieName                  string
	sessionSecret               string
	paymentWebhookNamespace     string
	paymentIdempotencyNamespace string
	providerSideEffectNamespace string
	validated                   bool
}

func (ResourceConfig) String() string   { return "independent candidate resources (redacted)" }
func (ResourceConfig) GoString() string { return "independent candidate resources (redacted)" }

func (config ResourceConfig) DatabaseURL() string             { return config.databaseURL }
func (config ResourceConfig) RedisURL() string                { return config.redisURL }
func (config ResourceConfig) StorageNamespace() string        { return config.storageNamespace }
func (config ResourceConfig) CookieName() string              { return config.cookieName }
func (config ResourceConfig) SessionSecret() string           { return config.sessionSecret }
func (config ResourceConfig) PaymentWebhookNamespace() string { return config.paymentWebhookNamespace }
func (config ResourceConfig) PaymentIdempotencyNamespace() string {
	return config.paymentIdempotencyNamespace
}
func (config ResourceConfig) ProviderSideEffectNamespace() string {
	return config.providerSideEffectNamespace
}

// IsolationVerified can only be true for a value returned by
// ParseResourceConfig. It is the resource-side proof consumed by the existing
// readiness dependency seam; it does not probe or connect to any resource.
func (config ResourceConfig) IsolationVerified() bool { return config.validated }

// LoadResourceConfig reads only INDEPENDENT_CANDIDATE_* values. It is not used
// by the current server constructor, so the default runtime remains not-ready
// and creates no clients.
func LoadResourceConfig(known KnownResourceIdentities) (ResourceConfig, error) {
	return ParseResourceConfig(os.Getenv, known)
}

// ParseResourceConfig validates identities only. It never resolves hosts,
// opens sockets, creates clients, or emits supplied values in an error.
func ParseResourceConfig(getenv func(string) string, known KnownResourceIdentities) (ResourceConfig, error) {
	values := map[string]string{}
	for _, key := range []string{
		databaseURLEnv,
		redisURLEnv,
		storageNamespaceEnv,
		cookieNameEnv,
		sessionSecretEnv,
		paymentWebhookNamespaceEnv,
		paymentIdempotencyNamespaceEnv,
		providerSideEffectNamespaceEnv,
	} {
		value := strings.TrimSpace(getenv(key))
		if value == "" {
			return ResourceConfig{}, resourceConfigError("missing", key)
		}
		values[key] = value
	}

	databaseIdentity, err := normalizeDatabaseIdentity(values[databaseURLEnv])
	if err != nil {
		return ResourceConfig{}, resourceConfigError("invalid", databaseURLEnv)
	}
	if obviousSharedDatabase(databaseIdentity) || conflictsWithKnown(databaseIdentity, known[DatabaseResource], normalizeDatabaseIdentity) {
		return ResourceConfig{}, resourceConfigError("conflict", databaseURLEnv)
	}

	redisIdentity, err := normalizeRedisIdentity(values[redisURLEnv])
	if err != nil {
		return ResourceConfig{}, resourceConfigError("invalid", redisURLEnv)
	}
	if obviousSharedRedis(redisIdentity) || conflictsWithKnown(redisIdentity, known[RedisResource], normalizeRedisIdentity) {
		return ResourceConfig{}, resourceConfigError("conflict", redisURLEnv)
	}

	namespaceFields := []struct {
		env  string
		kind ResourceKind
	}{
		{storageNamespaceEnv, StorageResource},
		{paymentWebhookNamespaceEnv, PaymentWebhookResource},
		{paymentIdempotencyNamespaceEnv, PaymentIdempotencyResource},
		{providerSideEffectNamespaceEnv, ProviderSideEffectResource},
	}
	seenNamespaces := map[string]struct{}{}
	for _, field := range namespaceFields {
		value := values[field.env]
		normalized := normalizeIdentifier(value)
		if !namespacePattern.MatchString(value) {
			return ResourceConfig{}, resourceConfigError("invalid", field.env)
		}
		if _, reserved := reservedResourceNames[normalized]; reserved || obviousSharedNamespace(normalized) || containsKnown(normalized, known[field.kind]) {
			return ResourceConfig{}, resourceConfigError("conflict", field.env)
		}
		if _, duplicate := seenNamespaces[normalized]; duplicate {
			return ResourceConfig{}, errors.New("conflict:INDEPENDENT_CANDIDATE_NAMESPACES")
		}
		seenNamespaces[normalized] = struct{}{}
	}

	cookie := values[cookieNameEnv]
	if !cookiePattern.MatchString(cookie) {
		return ResourceConfig{}, resourceConfigError("invalid", cookieNameEnv)
	}
	if _, reserved := reservedResourceNames[normalizeIdentifier(cookie)]; reserved || containsKnown(normalizeIdentifier(cookie), known[CookieResource]) {
		return ResourceConfig{}, resourceConfigError("conflict", cookieNameEnv)
	}

	secret := values[sessionSecretEnv]
	if len(secret) < 32 || looksLikePlaceholderSecret(secret) {
		return ResourceConfig{}, resourceConfigError("invalid", sessionSecretEnv)
	}
	for _, shared := range known[SessionResource] {
		if secret == shared {
			return ResourceConfig{}, resourceConfigError("conflict", sessionSecretEnv)
		}
	}

	return ResourceConfig{
		databaseURL:                 values[databaseURLEnv],
		redisURL:                    values[redisURLEnv],
		storageNamespace:            values[storageNamespaceEnv],
		cookieName:                  cookie,
		sessionSecret:               secret,
		paymentWebhookNamespace:     values[paymentWebhookNamespaceEnv],
		paymentIdempotencyNamespace: values[paymentIdempotencyNamespaceEnv],
		providerSideEffectNamespace: values[providerSideEffectNamespaceEnv],
		validated:                   true,
	}, nil
}

func resourceConfigError(kind, key string) error { return errors.New(kind + ":" + key) }

func normalizeIdentifier(value string) string { return strings.ToLower(strings.TrimSpace(value)) }

func containsKnown(candidate string, known []string) bool {
	for _, value := range known {
		if candidate == normalizeIdentifier(value) {
			return true
		}
	}
	return false
}

type identityNormalizer func(string) (string, error)

func conflictsWithKnown(candidate string, known []string, normalize identityNormalizer) bool {
	for _, value := range known {
		identity, err := normalize(value)
		if err == nil && candidate == identity {
			return true
		}
	}
	return false
}

func normalizeDatabaseIdentity(value string) (string, error) {
	parsed, err := url.Parse(value)
	if err != nil || (parsed.Scheme != "postgres" && parsed.Scheme != "postgresql") || parsed.Hostname() == "" || parsed.Fragment != "" {
		return "", errors.New("invalid database identity")
	}
	endpoint, err := canonicalEndpoint(parsed, "5432")
	if err != nil {
		return "", errors.New("invalid database identity")
	}
	database := strings.TrimPrefix(path.Clean(parsed.EscapedPath()), "/")
	if database == "" || database == "." || strings.Contains(database, "/") {
		return "", errors.New("invalid database identity")
	}
	return strings.ToLower(parsed.Scheme + "://" + endpoint + "/" + database), nil
}

func normalizeRedisIdentity(value string) (string, error) {
	parsed, err := url.Parse(value)
	if err != nil || (parsed.Scheme != "redis" && parsed.Scheme != "rediss") || parsed.Hostname() == "" || parsed.Fragment != "" {
		return "", errors.New("invalid redis identity")
	}
	endpoint, err := canonicalEndpoint(parsed, "6379")
	if err != nil {
		return "", errors.New("invalid redis identity")
	}
	logicalDB := strings.TrimPrefix(parsed.Path, "/")
	if logicalDB == "" {
		logicalDB = "0"
	}
	index, err := strconv.Atoi(logicalDB)
	if err != nil || index < 0 {
		return "", errors.New("invalid redis identity")
	}
	return strings.ToLower(parsed.Scheme + "://" + endpoint + "/" + strconv.Itoa(index)), nil
}

func canonicalEndpoint(parsed *url.URL, defaultPort string) (string, error) {
	port := parsed.Port()
	if port == "" {
		port = defaultPort
	}
	parsedPort, err := strconv.Atoi(port)
	if err != nil || parsedPort < 1 || parsedPort > 65535 {
		return "", errors.New("invalid resource endpoint")
	}
	return net.JoinHostPort(strings.ToLower(parsed.Hostname()), strconv.Itoa(parsedPort)), nil
}

func obviousSharedDatabase(identity string) bool {
	parsed, err := url.Parse(identity)
	if err != nil {
		return true
	}
	name := normalizeIdentifier(strings.TrimPrefix(parsed.Path, "/"))
	return name == "postgres" || name == "wheelrouter" || name == "native" || name == "managed" || name == "sub2api" || name == "sub2api_managed" || name == "sub2api-managed"
}

func obviousSharedNamespace(value string) bool {
	return value == "native" || strings.HasPrefix(value, "native.") || strings.HasPrefix(value, "native-") ||
		value == "managed" || strings.HasPrefix(value, "managed.") || strings.HasPrefix(value, "managed-") ||
		value == "sub2api" || strings.HasPrefix(value, "sub2api.") || strings.HasPrefix(value, "sub2api-") ||
		value == "wheelrouter" || strings.HasPrefix(value, "wheelrouter.")
}

func obviousSharedRedis(identity string) bool {
	parsed, err := url.Parse(identity)
	if err != nil {
		return true
	}
	host, port, err := net.SplitHostPort(parsed.Host)
	if err != nil {
		return false
	}
	return (host == "127.0.0.1" || strings.EqualFold(host, "localhost")) && port == "6379" && parsed.Path == "/0"
}

func looksLikePlaceholderSecret(secret string) bool {
	normalized := normalizeIdentifier(secret)
	for _, marker := range []string{"replace-me", "changeme", "placeholder", "example-secret", "your-secret"} {
		if strings.Contains(normalized, marker) {
			return true
		}
	}
	return false
}

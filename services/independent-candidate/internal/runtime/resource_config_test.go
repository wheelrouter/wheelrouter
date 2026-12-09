package runtime

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"
)

func isolatedResourceEnvironment() map[string]string {
	return map[string]string{
		databaseURLEnv:                 "postgresql://candidate:database-secret@127.0.0.1:55432/wheelrouter_r?sslmode=require",
		redisURLEnv:                    "redis://:redis-secret@127.0.0.1:56379/4",
		storageNamespaceEnv:            "wheelrouter-r.storage",
		cookieNameEnv:                  "wheelrouter-r-session",
		sessionSecretEnv:               "candidate-session-secret-at-least-32-characters",
		paymentWebhookNamespaceEnv:     "wheelrouter-r.webhooks",
		paymentIdempotencyNamespaceEnv: "wheelrouter-r.payments",
		providerSideEffectNamespaceEnv: "wheelrouter-r.providers",
	}
}

func parseResourceValues(values map[string]string, known KnownResourceIdentities) (ResourceConfig, error) {
	return ParseResourceConfig(func(key string) string { return values[key] }, known)
}

func TestResourceConfigFailsClosedWhenConfigurationIsMissing(t *testing.T) {
	config, err := parseResourceValues(nil, nil)
	if err == nil || err.Error() != "missing:"+databaseURLEnv {
		t.Fatalf("unexpected error: %v", err)
	}
	if config.IsolationVerified() {
		t.Fatal("zero resource config must not verify isolation")
	}
}

func TestResourceConfigAcceptsAnIsolatedCandidateConfiguration(t *testing.T) {
	values := isolatedResourceEnvironment()
	config, err := parseResourceValues(values, KnownResourceIdentities{
		DatabaseResource:           {"postgresql://native:other@127.0.0.1:5432/sub2api"},
		RedisResource:              {"redis://:other@127.0.0.1:6379/0"},
		StorageResource:            {"sub2api.storage"},
		CookieResource:             {"agw_core_session"},
		SessionResource:            {"another-session-secret-at-least-32-characters"},
		PaymentWebhookResource:     {"native.webhooks"},
		PaymentIdempotencyResource: {"native.payments"},
		ProviderSideEffectResource: {"native.providers"},
	})
	if err != nil {
		t.Fatal(err)
	}
	if !config.IsolationVerified() {
		t.Fatal("validated resource config must verify isolation")
	}
	if config.DatabaseURL() != values[databaseURLEnv] || config.RedisURL() != values[redisURLEnv] {
		t.Fatal("validated resource values were not retained")
	}
	if config.StorageNamespace() != "wheelrouter-r.storage" || config.CookieName() != "wheelrouter-r-session" {
		t.Fatal("validated namespaces were not retained")
	}
	snapshot := EvaluateReadiness(context.Background(), ReadinessDependencies{
		IsolationVerified: config.IsolationVerified(),
	})
	if snapshot.Checks[0].Name != "isolation" || !snapshot.Checks[0].Passed || snapshot.Ready {
		t.Fatal("resource validation must prove only isolation, not external probe readiness")
	}
}

func TestResourceConfigIgnoresAmbientApplicationKeys(t *testing.T) {
	values := isolatedResourceEnvironment()
	values["DATABASE_URL"] = "postgresql://shared:secret@127.0.0.1:5432/sub2api"
	values["REDIS_URL"] = "redis://:shared@127.0.0.1:6379/0"
	var read []string
	config, err := ParseResourceConfig(func(key string) string {
		read = append(read, key)
		return values[key]
	}, nil)
	if err != nil || !config.IsolationVerified() {
		t.Fatalf("candidate configuration rejected: %v", err)
	}
	for _, key := range read {
		if !strings.HasPrefix(key, "INDEPENDENT_CANDIDATE_") {
			t.Fatalf("ambient key %q was read", key)
		}
	}
}

func TestResourceConfigRejectsSharedResourceIdentitiesWithoutLeakingValues(t *testing.T) {
	cases := []struct {
		name string
		env  string
		kind ResourceKind
		bad  string
	}{
		{"database", databaseURLEnv, DatabaseResource, "postgresql://candidate:do-not-leak@127.0.0.1:5432/shared_r"},
		{"redis", redisURLEnv, RedisResource, "redis://:do-not-leak@127.0.0.1:56379/9"},
		{"storage", storageNamespaceEnv, StorageResource, "other.storage"},
		{"cookie", cookieNameEnv, CookieResource, "other-session"},
		{"session", sessionSecretEnv, SessionResource, "other-session-secret-at-least-32-characters"},
		{"webhook", paymentWebhookNamespaceEnv, PaymentWebhookResource, "other.webhooks"},
		{"idempotency", paymentIdempotencyNamespaceEnv, PaymentIdempotencyResource, "other.payments"},
		{"provider", providerSideEffectNamespaceEnv, ProviderSideEffectResource, "other.providers"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			values := isolatedResourceEnvironment()
			values[tc.env] = tc.bad
			_, err := parseResourceValues(values, KnownResourceIdentities{tc.kind: {tc.bad}})
			if err == nil || err.Error() != "conflict:"+tc.env {
				t.Fatalf("unexpected error: %v", err)
			}
			if strings.Contains(err.Error(), tc.bad) || strings.Contains(fmt.Sprintf("%v", err), "do-not-leak") {
				t.Fatalf("resource value leaked: %v", err)
			}
		})
	}
}

func TestResourceConfigRejectsObviousNativeAndSharedDefaults(t *testing.T) {
	cases := map[string]string{
		databaseURLEnv:                 "postgresql://candidate:secret@127.0.0.1:5432/sub2api",
		redisURLEnv:                    "redis://:secret@localhost/0",
		storageNamespaceEnv:            "native.storage",
		cookieNameEnv:                  "better-auth.session_token",
		paymentWebhookNamespaceEnv:     "sub2api-managed.webhooks",
		paymentIdempotencyNamespaceEnv: "wheelrouter.stripe.idempotency",
		providerSideEffectNamespaceEnv: "native.providers",
	}
	for key, value := range cases {
		t.Run(key, func(t *testing.T) {
			values := isolatedResourceEnvironment()
			values[key] = value
			_, err := parseResourceValues(values, nil)
			if err == nil || err.Error() != "conflict:"+key {
				t.Fatalf("obvious shared value accepted: %v", err)
			}
		})
	}
}

func TestResourceConfigRejectsMalformedValuesDuplicateNamespacesAndWeakSecrets(t *testing.T) {
	cases := []struct {
		name   string
		mutate func(map[string]string)
		want   string
	}{
		{"database scheme", func(v map[string]string) { v[databaseURLEnv] = "mysql://localhost/candidate" }, "invalid:" + databaseURLEnv},
		{"redis database", func(v map[string]string) { v[redisURLEnv] = "redis://localhost/not-a-number" }, "invalid:" + redisURLEnv},
		{"namespace", func(v map[string]string) { v[storageNamespaceEnv] = "singleword" }, "invalid:" + storageNamespaceEnv},
		{"cookie", func(v map[string]string) { v[cookieNameEnv] = "bad cookie" }, "invalid:" + cookieNameEnv},
		{"short secret", func(v map[string]string) { v[sessionSecretEnv] = "do-not-leak" }, "invalid:" + sessionSecretEnv},
		{"placeholder secret", func(v map[string]string) { v[sessionSecretEnv] = "replace-me-with-a-real-secret-please" }, "invalid:" + sessionSecretEnv},
		{"duplicate namespaces", func(v map[string]string) { v[paymentWebhookNamespaceEnv] = v[storageNamespaceEnv] }, "conflict:INDEPENDENT_CANDIDATE_NAMESPACES"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			values := isolatedResourceEnvironment()
			tc.mutate(values)
			_, err := parseResourceValues(values, nil)
			if err == nil || err.Error() != tc.want {
				t.Fatalf("unexpected error: %v", err)
			}
			if strings.Contains(err.Error(), "do-not-leak") {
				t.Fatalf("secret leaked: %v", err)
			}
		})
	}
}

func TestResourceConfigCannotBeSerializedOrFormattedWithSecrets(t *testing.T) {
	values := isolatedResourceEnvironment()
	config, err := parseResourceValues(values, nil)
	if err != nil {
		t.Fatal(err)
	}
	for _, output := range []string{fmt.Sprint(config), fmt.Sprintf("%#v", config)} {
		if strings.Contains(output, "database-secret") || strings.Contains(output, values[sessionSecretEnv]) || strings.Contains(output, "127.0.0.1") {
			t.Fatalf("formatted config leaked a resource value: %s", output)
		}
	}
	encoded, err := json.Marshal(config)
	if err != nil {
		t.Fatal(err)
	}
	if string(encoded) != "{}" {
		t.Fatalf("serialized config exposed private values: %s", encoded)
	}
}

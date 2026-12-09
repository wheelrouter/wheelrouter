# Independent candidate Go scaffold

This directory is the first R-track runtime seam. It is a separate Go module,
not a backend for the current application or the native fallback.

The default runtime exposes only three cache-disabled, read-only endpoints:

- `GET /healthz` reports process health.
- `GET /readyz` aggregates explicit isolation, database, Redis, storage and
  migration probes. The production constructor injects none, so the default
  process still returns HTTP 503 and `not_ready`.
- `GET /version` reports immutable build metadata.

It constructs no database, Redis, storage, session, queue, ledger, payment or
provider client. A pgx-backed `database/sql` connection factory and adapters
exist only inside `internal/persistence`, while `internal/bootstrap` provides
an explicit opt-in composition for bounded database and migration readiness
probes. The default runtime and `cmd/server` do not instantiate either path.
Unknown routes and mutation methods are unavailable. Ambient
`DATABASE_URL`, `REDIS_URL` and application configuration are not read. Start
configuration is restricted to the R-track-prefixed identity, track, port and
local origin variables; ports 3000, 8088 and 8091 are rejected.

`ParseResourceConfig` is the next fail-closed boundary for future isolated
clients. It accepts only the eight explicit `INDEPENDENT_CANDIDATE_*` database,
Redis, storage, cookie/session, payment and provider-side-effect values. Missing,
malformed, known-shared and obvious WheelRouter/N/Sub2API identities are
rejected before a client can be constructed. Values stay private inside the
validated object; formatting, JSON and errors expose no URLs, credentials,
namespaces or secrets. Successful parsing proves only the `isolation` readiness
check. Database, Redis, storage and migration probes must still pass separately.

`ReadinessDependencies` is the only probe seam. A later isolated runtime may
inject read-only clients implementing the small `Probe` interface; errors are
reduced to stable blocker codes and never exposed. Unit tests can inject four
passing probes plus an explicit isolation proof. Only that complete snapshot
can be converted by `BuildBootstrapObservation` into the strict
`wheelrouter.independent-candidate-bootstrap.v1` object consumed by the
TypeScript bootstrap checker. It always keeps product and external-side-effect
writers outside readiness and cannot turn a partial snapshot into evidence.

Run the local, side-effect-free contract without starting a service:

```bash
pnpm independent-candidate:go:check
pnpm independent-candidate:web:check
```

The PostgreSQL lifecycle integration is separately opt-in. It reads only
`INDEPENDENT_CANDIDATE_TEST_DATABASE_URL`; it never falls back to
`DATABASE_URL`. The URL must use a loopback host and a database name containing
`test`, `smoke`, or `candidate`. Only narrowly validated local connection query
parameters are accepted. After checking the connected database name, the test
creates and later removes only `independent_candidate_identity`:

```bash
INDEPENDENT_CANDIDATE_TEST_DATABASE_URL='postgres://candidate:secret@127.0.0.1:5432/candidate_test?sslmode=disable' \
  pnpm independent-candidate:postgres:integration
```

Without that explicit variable the integration test skips and opens no
connection. Never point it at a shared or production database.

`web/` is an independently configured minimal React shell. It builds into its
own ignored `web/dist/`, imports no existing application route, auth, session,
ledger, storage, payment or provider module, and performs only anonymous,
cache-disabled `GET` observations of the three endpoints above. The page keeps
`Not ready` visible and lists the runtime blockers; a successful health
response cannot turn it into a product-ready UI.

`internal/identity/` contains the first pure domain foundation for a future
single WheelRouter identity authority. It defines stable subject and Key IDs,
one-time plaintext Key creation, persistence-safe digests and prefixes,
explicit scope grants, optional per-request/model restrictions, revocation and
owner-bound authorization. It uses only the Go standard library and has no
database, HTTP, Better Auth or Sub2API integration. Consequently this package
does **not** complete `account.lifecycle` or `api_keys.lifecycle`; both remain
blocked until isolated persistence, transport, authentication and acceptance
exist.

The package also exposes a narrow API-key service/repository seam for
owner-scoped create, list, revoke and authorize operations. Create passes only
the digest-bearing persistence form to the repository and returns plaintext to
its caller once. List/revoke return secret-free summaries; authorization
returns a credential-free verified identity context. Repository absence and
foreign ownership are indistinguishable to callers, adapter failures collapse
to one stable availability error, and atomic repository revocation must retain
the first revocation timestamp across duplicate or concurrent requests. The
included in-memory adapter exists only in identity tests. A candidate-only
PostgreSQL adapter implements the same contract using fully-qualified SQL,
active-subject authentication joins, digest-only persistence and one-statement
idempotent revocation. It owns no connection and is not mounted by the runtime,
so feature-equivalence status is unchanged.

`internal/accountregistration/` defines a separate transport boundary for
creating an opaque Subject from an injected one-time registration credential.
It requires a caller idempotency key, accepts no account PII or caller-selected
subject identity, and emits only a stable Subject summary. Credential
consumption and idempotency storage are implemented by `internal/registration`
and the candidate PostgreSQL repository: only SHA-256 digests are persisted,
and one transaction serializes the idempotency receipt, credential consumption,
Subject creation, and replay result. The default runtime deliberately does not
mount this handler.

`internal/accounthttp/` and `internal/apikeyhttp/` provide strict, unmounted
self-service boundaries for `GET`/`DELETE /v1/account` and
`POST`/`GET`/`DELETE /v1/keys[/<key-id>]`. Both obtain the owner Subject only
from an injected trusted context resolver. Account responses are PII-free;
API-key list/revoke responses never contain reusable key material, while create
returns plaintext exactly once.

`migrations/0001_identity.sql` defines the first PostgreSQL persistence shape
in the R-track-owned `independent_candidate_identity` schema. It contains only
subjects and owner-bound API keys, stores a 32-byte digest rather than reusable
key material, encodes scope policy as validated JSONB, and constrains active and
revoked timestamp states. The `version` plus status fields support an atomic
first-revoke transition whose timestamp is retained by concurrent retries.
These migrations are not part of the application's `drizzle/` history and are not
run by the main migration runner. The candidate migration executor embeds only
this directory, records exact SHA-256 values, holds an advisory lock on one
PostgreSQL session, rejects drift or unknown versions, and applies each pending
migration plus its ledger entry transactionally. It is never invoked by the
default runtime. The static Go contract rejects destructive
SQL, shared or unqualified schemas, and reusable-secret columns without opening
a database connection. `0002_subject_lifecycle.sql` additively introduces
active/disabled subject state, a first-transition timestamp and a version
counter. `0003_account_registration.sql` adds digest-only one-time registration
credentials and immutable idempotency receipts. The Subject service and
PostgreSQL adapter provide PII-free create, read and atomic/idempotent disable
semantics. All three migrations and the concurrent registration/identity
lifecycle passed against an isolated temporary PostgreSQL 16 database; that
test database was removed and no shared or production schema was modified.

`internal/httpauth/` adds a separate, still-unmounted HTTP authentication
boundary. It accepts exactly one strict Bearer credential and delegates it to
the identity service, which extracts the Key ID and obtains the owner subject
from trusted persistence. Browser headers never nominate the owner. A
successful request receives only a credential-free `AuthorizedAPIKey` context;
the cloned downstream request has its Authorization header removed. Every
failure is the same cache-disabled 401 JSON response and hides credentials,
digests and repository errors. This does not expose a business endpoint or
complete an equivalence item.

The same package has an unmounted protected-handler assembler for exact Chat
Completions, Responses and Image Generations paths. It reads at most 1 MiB of
strict JSON, obtains model identity from that body, and accepts request cost
only from an injected read-only estimator before applying API-key scope, model
and cost restrictions. The catalog-backed estimator currently supports Chat
only: it validates `messages` and a positive `max_tokens`, rejects duplicate
JSON names, derives a conservative input-token ceiling from the bounded request
bytes, and performs overflow-safe integer micro-USD arithmetic. Missing private
prices, unknown limits and unsupported endpoints fail closed. Unknown paths and
methods also fail closed. No estimator, provider handler or persistence adapter
is installed in the default runtime.

`internal/modelcatalog/` adds a provider-neutral, read-only configured catalog.
Its OpenAI-compatible `GET /v1/models` boundary requires a valid API key with
`models:read`, removes disabled entries, and filters results through that key's
model allowlist (an explicit empty allowlist returns no models). Stable IDs,
ownership and declared capability fields come only from explicit injected
configuration; every response labels availability as `configured`, never as
live provider availability. Configured entries may also contain private
endpoint support and exact non-negative input/output token rates expressed as
integer micro-USD per million tokens. These private terms are available only to
the trusted estimator and are not serialized by `GET /v1/models`.
`productruntime.NewHandlerWithModels` and the separate
`NewPostgresConfiguredComposition` can mount discovery only through explicit
opt-in composition. The ordinary product handler, base PostgreSQL composition,
default runtime and `cmd/server` do not mount it. This slice makes no
provider/network call and does not complete catalog equivalence or prove
account-qualified provider availability.

`internal/recoveryhttp/` exchanges one already-issued recovery token for a new
browser session without accepting a Subject from the caller. The PostgreSQL
repository consumes the token, revokes prior sessions and inserts the
replacement within one transaction. Its hardened constructor requires a
trusted opaque ingress partition and limiter, counts attempts before parsing
the token, hashes partition identifiers, and returns cache-disabled 429
responses with `Retry-After`. The bounded in-process limiter is a reference;
the PostgreSQL implementation uses migration `0006_recovery_attempt_limits.sql`
for cross-replica atomic windows and digest-only partitions. The default runtime
does not mount the handler and no token delivery endpoint exists.

`internal/execution/` adds provider-neutral non-streaming Chat, Responses and
image-generation seams plus a separate SSE Chat seam. Each is designed for the
same pricing and API-key policy boundary
and invokes one injected adapter exactly once. Responses currently accepts only
bounded text input and no tools or streaming. The stream validates chunks, propagates request
cancellation, closes its provider stream and writes `[DONE]` only after clean
EOF; once bytes have been written, an upstream failure cannot be rewritten as a
successful completion or JSON error. Neither seam performs retry,
cross-provider fallback, real provider configuration, ledger writes,
settlement, or recovery by themselves. The configured PostgreSQL composition derives Chat
pricing from its own private catalog and can opt into non-streaming and SSE Chat,
durably metered non-streaming Responses, and separately priced image execution; all
product routes remain absent from the default runtime.

`internal/usageledger/` defines a concurrent executable contract for
reservation, dispatch, pre-dispatch release, ambiguous pending, and idempotent
settlement. It uses integer micro-USD amounts and rejects over-settlement and
conflicting receipts. Migration `0007_usage_ledger.sql` and the PostgreSQL
repository make those transitions durable and immutable under concurrency; the
configured composition can use it for non-streaming Chat and Responses, but it
is not yet coupled to a balance authority.
`internal/meteredexecution/` provides non-streaming Chat and Responses coordinators that
records reserve and dispatch before one provider attempt, releases only before
dispatch, retains ambiguous outcomes, and settles only a fully validated
result with a matching trusted receipt. `internal/usagehttp/` provides a
session-owned, bounded and redacted read seam that the configured composition
mounts only when explicitly enabled. `internal/usageaudithttp/` separately
provides an unmounted, authenticated and read-only view of pending usage for
operators.

`internal/creditledger/` plus migration `0008_customer_credit_events.sql`
provide a separate append-only customer-credit authority. Grants and debits use
integer micro-USD, raw idempotency keys are not persisted, history is immutable,
and subject locking prevents concurrent overdraft. Migration
`0009_credit_reservations.sql` and `internal/creditreservation/` add serialized
holds with partial actual-cost capture and immutable release/capture outcomes.
`internal/creditbalancehttp/` is available through the configured composition
only when its session-owned read option is enabled. These foundations are not
yet funded by a payment provider or atomically coupled to inference.

`internal/fundedexecution/` provides an explicit non-streaming Chat coordinator
that combines those reservations with the durable usage ledger. A trusted
ingress resolver supplies the replay-stable request identity; client headers
cannot nominate it. The coordinator reserves credit, records dispatch, calls
one provider, settles a validated receipt, and captures only actual cost.
Cross-store interruption is surfaced as recovery-required and never causes a
provider replay. It remains opt-in because credit and usage are separate
transactions.

`internal/paymentorderhttp/` is a strict, unmounted owner-scoped payment-order
boundary. Webhook outcomes are accepted only through an injected raw-evidence
authenticator; no Stripe or other payment adapter is included. The separate
`internal/operatorruntime/` composes authenticated pending-usage audit with an
idempotent settle/release endpoint. It performs no provider retry and is not
mounted by the product or default server.

The focused readiness contract is also available without starting a listener:

```bash
pnpm independent-candidate:go:readiness:check
```

Do not treat a healthy process as resource, product or feature-equivalence
readiness. The existing bootstrap artifact gate remains the later promotion
boundary once real isolated resource probes exist.

# Fixed-target native egress gate

`egress-gate.mjs` is an optional Node.js component for the restricted managed
Chat Completions deployment. It forwards only exact `POST /v1/chat/completions`
requests to one configured HTTPS origin. In particular, native account
capability probes to `/v1/responses` are rejected before supplier dispatch.
The native process may still schedule those probes; this gate prevents their
forwarding rather than disabling the native scheduler.

This component is not enabled in the existing 3000/8088 services. Its optional
strict text policy checks actual native outbound bodies and model identifiers.
It does not meter costs or enable the $5 budget. Run with Node.js 22.19 or newer
(the supported application minimum); local component tests used Node.js 26.
The validator uses built-in fatal UTF-8 decoding and `String.isWellFormed`.

## Configuration

Start with `node integrations/sub2api/egress-gate.mjs` after supplying the
following process environment. Do not put supplier credentials in the URL.
The native account supplies its Authorization header; it is not logged.

| Variable | Meaning / default |
| --- | --- |
| `SUB2API_EGRESS_ADMISSION_REQUIRED` | Optional `true` requires strict text plus an injected trusted admission adapter; absent or `false` skips admission; other values fail startup |
| `SUB2API_EGRESS_TEXT_ONLY` | Optional `true` enables strict outbound text checks; absent or `false` preserves existing body forwarding; any other value fails startup |
| `SUB2API_EGRESS_ALLOWED_MODELS` | JSON array of exactly two distinct concrete **native outbound** model IDs, required when text-only is enabled |
| `SUB2API_EGRESS_SUPPLIER_ORIGIN` | Required canonical HTTPS origin; no path, credentials, query or fragment |
| `SUB2API_EGRESS_HOST` | Listener address; default `127.0.0.1` |
| `SUB2API_EGRESS_PORT` | Listener port; default `8099` |
| `SUB2API_EGRESS_CA_FILE` | Optional trusted supplier CA file; default system trust |
| `SUB2API_EGRESS_TLS_CERT_FILE`, `SUB2API_EGRESS_TLS_KEY_FILE` | Optional listener TLS identity; provide both |
| `SUB2API_EGRESS_MAX_BODY_BYTES` | Buffered upload ceiling; default 65536, maximum 1048576 |
| `SUB2API_EGRESS_TIMEOUT_MS` | Total request deadline; default 120000, maximum 600000 |

For the pinned native integration, configure listener TLS and give native the
trusted CA: its capability probe rejected the initial HTTP gate URL before
reaching the gate during testing. The module's optional HTTP listener is only
for separate private uses, not evidence of compatibility with that native path.
Supplier TLS verification is always enabled. One process serves one fixed
supplier origin; multiple suppliers require separate trusted configurations,
not request-supplied target URLs.

## Optional strict outbound text policy

`SUB2API_EGRESS_ALLOWED_MODELS` is trusted process configuration, never a request
field. Supplied malformed model configuration fails startup even when the flag
is disabled. IDs must be nonempty strings of at most 256 characters, without
whitespace, control/format characters or wildcards; auto-router names and
`:nitro`/`:floor` shortcuts are rejected case-insensitively. Matching valid IDs
is exact and case-sensitive. The process snapshots this configuration at
startup. Test IDs such as `fixture-a` and `fixture-b` are synthetic acceptance
fixtures, not approved launch models. Operators must provide the two verified
native model IDs before enabling the policy.

After the complete bounded body arrives, the policy rejects nonidentity content
encoding, non-UTF-8 JSON content types, malformed UTF-8, nonobject JSON and
unknown top-level/message keys. It permits only `model`, `messages`, `stream`,
`stream_options`, one output-cap alias, `n`, `temperature`, and `top_p`.
Messages must number 1–32 and contain only `role`/`content`, with
system/user/assistant roles and well-formed string text totaling at most 16 KiB
of UTF-8 bytes. Content arrays, tools, media, cache, routing, reasoning controls
and persistent-context fields are unavailable. Ordinary URLs in text remain
ordinary text.

Exactly one of `max_tokens` and `max_completion_tokens` is mandatory and must
be an integer from 1 to 768. **The gate does not supply a missing default:**
that would conceal an output cap removed by a native transform or retry.
Only `n=1` is supported; temperature is 0–2 and top_p is 0–1. Streaming is a
boolean; stream_options accepts only boolean include_usage, which the gate
forces to true for streaming requests.

The standalone `egress-text-policy.mjs` is a stricter outbound assertion than
the TypeScript application ingress policy. It has no application, database or
environment imports. It reserializes a newly constructed validated object,
removing duplicate-key parsing ambiguity before the supplier sees any bytes;
the buffered limit is checked again after serialization. Model mismatches
return 400 / `egress_text_model_denied`; other text/encoding failures return
400 / `egress_text_invalid_request`, with zero supplier dispatch. Model denial
is a request-policy error, not HTTP 403: the pinned native service treats a
structured upstream 403 as an account fault and can temporarily stop scheduling
that shared account. The dedicated model-denial code also avoids its special
`model_not_found` failover behavior. Verify that the same account still serves
a permitted model immediately after a denied request. This also
blocks background native Chat requests that do not satisfy the policy, but
cannot identify a background caller whose complete request satisfies it.

These request-shape assertions neither prove provider token enforcement nor
account for retries, hidden reasoning, tariff changes or billable usage.
Total-spend admission, immutable pricing and trusted settlement remain separate
requirements. Keep the network isolation below: a native process with a direct
supplier route could bypass this gate entirely.

## Optional durable admission before each supplier attempt

The gate has a composable runtime admission seam. The optional formal
`supplier-attempt-admission.mjs` adapter described below persists admission to
its own PostgreSQL tables. Neither component ships approved real tariffs or
auto-enables admission.
The ordinary CLI therefore refuses startup when
`SUB2API_EGRESS_ADMISSION_REQUIRED=true`: enabling it requires an explicitly
injected trusted adapter. There is no dynamic driver path or request-header
switch. A trusted bootstrap can use `startEgressGate(env, adapter)` or
`createEgressGate({ ...configuration, admissionRequired: 'true', admission:
adapter })`. Admission also requires strict text mode. A supplied malformed
adapter fails construction even when admission is disabled; a valid adapter
with disabled admission is not called. The gate captures its `admitDispatch`
method at construction rather than looking it up on each request.

The exact adapter interface is:

```js
async function admitDispatch(input) {
  // input: { attemptId, supplierOrigin, path, bodySha256, modelId,
  //          credentialSha256, signal }
  // Atomically reserve and consume one fresh permit, then await durable COMMIT.
  // Scope, credential authorization and certified tariff come from trusted
  // adapter configuration. HTTP input never supplies money or a permit.
  const { signal, ...binding } = input
  return { ...binding, fresh: true } // only after a new committed claim
}
```

`attemptId` is a fresh gate-generated UUID for each received request; native
retries therefore require separate admission. `bodySha256` hashes the final
validated and reserialized body. `supplierOrigin`, `path` and `modelId` bind
the actual fixed destination and outgoing model. `credentialSha256` hashes the
entire forwarded Authorization header, including its scheme; it is null when
that header is absent. It is supplied only to the trusted adapter and checked
in the returned permit, never placed in regular logs or responses. An adapter
must authorize that fingerprint against its approved supplier credential and
tariff scope; the hash alone does not authenticate a native user/account.

The returned object must have `fresh === true` and match every binding field
exactly. Replays, mismatches, missing decisions and adapter errors yield
503 / `egress_admission_unavailable`, without supplier dispatch. The gate
awaits admission after complete body validation but before `https.request`.
`signal` aborts on deadline or client cancellation as a best-effort hint; it
is **not** proof that a database transaction rolled back. The gate checks
client state and an absolute deadline again after awaiting the adapter, so a
late committed permit cannot trigger a delayed supplier request.

No response status, success, exception, cancellation or process restart causes
the gate to settle or release money. A commit acknowledgement lost in transit,
or a crash between commit and network dispatch, must conservatively retain
its durable claim. Receipt recovery and any provable never-dispatched release
belong to separate trusted accounting logic. The adapter contract requires
committed persistence, but the gate cannot establish that merely by receiving
a JavaScript object. Component tests use controlled adapters; independent PG
acceptance must inspect actual committed rows and supplier observations.

The existing `managed_spend_*` tables describe native **customer** receipts,
not costs of every supplier retry. Do not fill their native identities with
placeholders or settle several supplier attempts from one native receipt.
The formal adapter uses the separate 0106 supplier-attempt schema. The $5 cap
is not active. Earlier seam tests used test-only PG tables; current adapter
acceptance must use its actual migrated tables with explicitly synthetic
prices. Neither kind of fixture certifies real supplier tariffs or bounds.

## Formal supplier-attempt reservation adapter

Apply `0106_supplier_attempt_admission.sql` through the approved migration
runner before using `supplier-attempt-admission.mjs`. This migration is
independent of the native-customer 0105 tables and the unregistered 0104 file;
it does not provision any budget. Production/target migration evidence remains
separate from local test migration success.

The module exports `createSupplierAttemptAdmission({ pool, manifest })`, where
`pool` is a caller-owned `pg.Pool` compatible object. It opens no default
connection and reads no environment. Use a pool configured with bounded
connection, query/statement and lock timeouts. Gate cancellation is checked
before/between database operations and before COMMIT; it does **not** forcibly
cancel a PG query already in progress. The pool remains the caller's resource
to close during shutdown.

The trusted manifest has exactly this shape (amounts below are synthetic test
values and must never be treated as a certified launch quote):

```json
{
  "scopeId": "synthetic-scope",
  "deploymentId": "synthetic-deployment",
  "environment": "test",
  "capMicroUsd": "550000",
  "policyEvidenceRef": "synthetic-only:not-real-price-proof",
  "policyEvidenceSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "quotes": [
    { "supplierOrigin": "https://supplier.test", "credentialSha256": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", "modelId": "fixture-a", "upperBoundMicroUsd": "110000" },
    { "supplierOrigin": "https://supplier.test", "credentialSha256": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", "modelId": "fixture-b", "upperBoundMicroUsd": "110000" }
  ]
}
```

All money is canonical positive integer microUSD strings, converted directly
to BigInt, at most PostgreSQL bigint (`9223372036854775807`). Each quote must
fit within the cap. A future trustworthy fractional-microUSD upper bound must
be rounded **up** using exact arithmetic before constructing this manifest;
this module supplies no estimator or float conversion. Currency is fixed USD.
Quotes must contain exactly two distinct concrete model IDs, and may include
multiple approved credentials/origins. Each origin/credential/model tuple is
unique. Unknown configuration keys, malformed identities and quotes fail
construction. Every gate in the same deployment/environment uses the same
complete manifest, rather than provisioning one budget per supplier or key.

The constructor copies and freezes the manifest and quotes, sorts with
locale-independent codepoint ordering, and computes `manifestSha256` over the
full policy including cap, USD/microUSD units, evidence reference/hash and
quote bounds. `policyEvidenceRef` is only an identifier: no URL is fetched,
no evidence is generated, and no `verified` boolean can certify a real bound.
The deployment must retain the original complete manifest and referenced
evidence for the lifetime of these financial records; storing a digest does
not preserve its source or prove the quoted price is true. Operators still
need independently approved evidence for the exact strict gate/native path,
actual provider token behavior and all applicable charges.

The returned adapter exposes `manifestSha256`, read-only `assertReady()`,
`provisionScope()` and `admitDispatch(input)`. Provisioning is an explicit approved administrative
operation. Normal startup may construct the adapter and inject it through
`startEgressGate(env, adapter)` without provisioning. Repeated provisioning
accepts only identical identity, cap and policy; it never resets reservations,
changes a cap, or resumes a halted scope. An unprovisioned scope fails closed.

`supplier_attempt_scope` has one unique `(deployment_id, environment)` lifetime
budget across all approved suppliers, models and credentials. Another scope
name cannot acquire another cap for that identity. On admission the adapter
locks that scope, checks the immutable policy and exact outgoing quote,
checks the global UUID against any existing attempt, verifies remaining
capacity, inserts the `claimed` attempt and increments `reserved_micro_usd`
in one transaction. The unique global attempt ID is the final cross-scope
replay safeguard. Only acknowledged COMMIT returns a fresh gate permit.
An identical replay returns `fresh:false`; mismatched reuse, halted scopes,
policy drift and insufficient capacity fail without authorizing dispatch.

Each `supplier_attempt_reservation` snapshots scope, outgoing destination,
credential fingerprint, model, path/body hash, integer upper bound and policy
evidence/hash. It has no native customer/user/key fields and no deletion
cascade through those identities. A claim means authorization was committed;
it does not prove a network request happened or that a supplier charged it.
COMMIT acknowledgement failures return no permit and discard the uncertain
connection. Pre-COMMIT failures roll back; failed rollback also discards the
connection. No API expires, releases, settles or decrements these claims.
Until separately verified accounting is added, even successful calls retain
their complete reservations and a full budget stops further admissions.

Run `node --test integrations/sub2api/supplier-attempt-admission.test.mjs` for
configuration/transaction contract tests. Independent acceptance must exercise
this actual adapter against migrated PostgreSQL tables and the real TLS gate,
including multi-process contention, policy drift, crashes and durable claims
visible to the synthetic supplier. No original service, real model quote or
production scope is enabled by adding these files.

## Explicit persistent-admission bootstrap

Run `node integrations/sub2api/supplier-admission-gate.mjs` for the formal
PostgreSQL-backed entry point. This is distinct from the optional transport
CLI above: it requires strict text, persistent admission and a TLS listener.
It uses the existing `pg` dependency and does not load user-specified modules.
The repository's `drizzle/0106_supplier_attempt_admission.sql` must be present
alongside the integration files; startup compares its SHA-256 with the exact
`_ai_gateway_migrations` record. Startup never runs SQL migrations or calls
`provisionScope()`, generates evidence, selects prices, or enables an existing
service. The operator must explicitly apply the migration and provision the
approved complete manifest beforehand.

| Additional variable | Required meaning |
| --- | --- |
| `SUB2API_SUPPLIER_ADMISSION_DATABASE_URL` | Explicit `postgresql://user:password@host:port/database` (or `postgres:`), with one named database and nonempty credentials; **all** query strings and fragments are rejected |
| `SUB2API_SUPPLIER_ADMISSION_DB_TLS` | Exactly `verify-full`, or the narrow `local-test` exception below |
| `SUB2API_SUPPLIER_ADMISSION_DB_CA_FILE` | Required explicit trusted PostgreSQL CA for `verify-full`; forbidden with `local-test` |
| `SUB2API_SUPPLIER_ADMISSION_MANIFEST_FILE` | UTF-8 JSON containing the complete manifest above, 1–256 KiB |
| `SUB2API_SUPPLIER_ADMISSION_EVIDENCE_FILE` | Nonempty raw evidence bytes, at most 4 MiB; SHA-256 must equal the manifest's `policyEvidenceSha256` |

This entry point requires `SUB2API_EGRESS_ADMISSION_REQUIRED=true` and
`SUB2API_EGRESS_TEXT_ONLY=true`, both listener certificate/key files, and the
existing fixed supplier origin/model variables. The two allowed models must
exactly equal the manifest models quoted for this particular fixed origin.
Every gate still uses the complete shared manifest; other approved origins and
credentials share its same deployment/environment scope. Port zero is accepted
only for a `test` manifest so isolated acceptance can obtain a free port.
Normal listener default remains 127.0.0.1:8099.

`local-test` allows plaintext PostgreSQL only when the URL host is literally
`127.0.0.1` or `::1` **and** the manifest environment is `test`. Hostname aliases,
Docker DNS names and live manifests do not qualify. All other connections
require explicit CA trust, `rejectUnauthorized:true` and certificate-name
verification against the fixed URL hostname, including IP addresses. URL SSL
options cannot weaken this policy: the bootstrap passes separately parsed
connection fields to `pg`, never a `connectionString`. It fixes SSL negotiation,
UTF-8, `search_path=public`, nonreplication mode and application name
`wheelrouter-supplier-admission`, preventing ambient PG options from replacing
those settings. A supplied CA authenticates the server; it does not certify
provider pricing. Rotate credentials or trust only through a separately
reviewed configuration change.

The pool has at most five connections, a 5-second connection timeout,
5-second statement timeout, 2-second lock timeout, 5-second idle-transaction
timeout and 5.5-second client query timeout. `assertReady()` uses a read-only
transaction to require the existing matching active scope, valid nonnegative
reservations not exceeding its cap, and all reservation columns. A completely
reserved active scope can start, but its next admission still fails closed.
Every dispatch rechecks scope status and policy transactionally; a successful
startup check cannot authorize a later drifted or halted scope.

File hashing verifies **byte identity only**. Evidence may be an arbitrary
retained document; this bootstrap neither evaluates its claims nor establishes
real conservative upper bounds. The reference is an identifier, not a file path
or URL to fetch. Retain the full manifest and evidence for the lifetime of the
financial records. Synthetic acceptance files are not launch price approval.

Only after these checks does the process listen and emit
`{"event":"supplier_admission_gate_ready","port":<actual port>}`. Startup
failures emit a fixed safe error and exit nonzero, without URLs, credentials,
file contents or error stacks. Idle database-pool failures and listener errors
stop the listener and produce a safe fatal event/nonzero CLI exit; a normal
per-request admission denial remains the existing 503 and does not itself
terminate the process. Native may retry/fail over that 503, so every received
attempt must still pass the same shared budget.

SIGINT/SIGTERM handlers are installed before asynchronous readiness. Shutdown
stops accepting connections, destroys listener sockets (aborting waiting gate
requests), and ends the pool. The CLI permits at most five seconds before a
nonzero forced exit. A normal completed shutdown exits zero; a runtime fatal
failure exits nonzero. A query already executing is not forcibly rolled back
by the gate's abort signal. Late commits, crashes, successful calls and lost
commit acknowledgements retain claims; shutdown performs no refund or
settlement.

Programmatic callers may use
`await startSupplierAdmissionGate(env, { signal, onEvent, createPool })`; the
optional pool factory is a database-boundary test seam, not an environment
module loader. The returned `{ server, close }` exposes an idempotent,
bounded `close()` that returns false if draining failed or exceeded five
seconds. An embedding process must terminate/recover on false; the standalone
CLI handles that exit itself. It must also react to safe fatal events if it
owns a wider process lifecycle.

Run `node --test integrations/sub2api/supplier-admission-gate.test.mjs
integrations/sub2api/supplier-attempt-admission.test.mjs` for focused bootstrap
and adapter checks. Real PostgreSQL/new-process acceptance remains necessary
for migration identity, persistent claims, TLS failure and shutdown evidence.
No production environment, real price manifest or existing service is enabled
by this new entry point.

## Required topology

Native must have no direct supplier/public egress or general proxy on its
networks. Put native and this gate on an internal transit network; only the
gate joins the supplier-facing network. PostgreSQL/Redis stay private. Publish
native management only through a separate fixed incoming proxy.

Changing only an account's `base_url` is insufficient: its old direct network
route could remain usable. Inspect actual container networks and verify that
a native-namespace connection to an external-side synthetic supplier fails.
Host/root access and unrelated dual-network services are separate trust
boundaries; internal Docker networks do not by themselves isolate the host.
Keep the native account's force-Chat-Completions mode configured explicitly.

## Runtime behavior and checks

The gate checks the complete bounded upload before opening the supplier
request. It rejects other methods/paths, query strings, absolute-form targets,
CONNECT and upgrades. It reconstructs the upstream host/path and selected
headers, never retries, and rejects supplier redirects without forwarding a
Location header. Native retries remain separate attempts. SSE uses stream
backpressure and propagates client cancellation; timeouts close the upstream.

Diagnostic JSON logs contain generated request IDs, safe method/path labels,
decision and status, without request bodies, credentials or arbitrary URLs.
The forwarded `x-egress-request-id` supports supplier-side correlation. These
logs are not a durable financial ledger or a complete raw-socket audit;
malformed traffic after an already handled keep-alive request can close the
socket without an additional event.

Run `node --test integrations/sub2api/egress-gate.test.mjs integrations/sub2api/egress-text-policy.test.mjs integrations/sub2api/egress-admission.test.mjs` for local TLS,
request-boundary, timeout, SSE and cancellation checks. Native integration
evidence must additionally reconcile all blocked/forwarded gate requests with
the complete supplier log, including account creation and credential-update
probes. Do not infer zero supplier cost from an absent native customer receipt.

The original production Compose configuration is deliberately unchanged.
Target topology, real model/pricing evidence, total-spend admission and release
approval are still required before deployment.

Local evidence: [native gate acceptance](../../docs/testing/2026-10-25-native-egress-gate.md)
records 36 assertions against the pinned native image and a synthetic supplier,
including creation/update probes, SSE, network rejection and gate outage.

## Intent and seal foundation (protocol 2; no runtime transport)

Migration `0107_supplier_dispatch_intent.sql` expands 0106 without rewriting
legacy scopes, claims or pending WR usage. The formal CLI now requires the
registered checksums for both 0106 and 0107. It rejects an `intentRequired:true`
manifest with `supplier_admission_config_invalid` **before creating a pool**:
this CLI and the current gate have no authenticated intent carrier. Deploying
this foundation does not make unknown-cost recovery available.

The programmatic `createSupplierAttemptAdmission` adapter separately accepts a
manifest with `intentRequired:true`. Its canonical manifest version becomes 2;
omitting the field retains the original version-1 hash. `provisionScope()` only
creates an explicitly configured scope; it cannot upgrade, rename, reset or
replace an existing deployment/environment budget. Version 2's `intent_required`
and `protocol_version` are persistent and immutable. Existing scopes remain
legacy; starting a second budget under another deployment identity is not a
migration or a valid way to preserve a shared lifetime cap.

Protected adapter methods:

- `provisionIntent(binding)` accepts `intentId` (UUID), `issuerId` (exactly
  `adapter.intentIssuerId`, derived from `deploymentId:environment`), WR
  `requestId`, `generationId`, `userId`, nullable `workspaceId`, `apiKeyId`,
  `nativeInstanceId`, `nativeEnvironment`, native customer `nativeUserId` and
  `nativeKeyId` (canonical positive integer strings), `bodySha256`, `modelId`,
  and `policySha256` (the adapter's manifest digest). Native customer IDs do not
  identify the supplier account: each attempt retains its credential digest.
  Identity snapshots have no cascading references to deletable user/key rows.
  An exact replay returns `created:false`; conflicting request/generation or
  identity bindings fail. The issuer is stable across signing-key rotation.
- `admitDispatch(input)` requires `intentId` in protected mode, along with all
  existing attempt fields. The exact model, canonical body digest and policy
  must match the intent. This deliberately does not allow unverified native
  model/body rewrites. A claim, its hold and the permission are still committed
  atomically. `fresh:false` never authorizes another supplier dispatch.
- `sealIntent({intentId})` locks scope then intent, recounts persisted claims and
  commits `SEALED` with `sealedClaimCount`. Late claims cannot pass the database
  fence. Repeated sealing is a read of the same immutable result.
- `readIntentProof({intentId})` returns scope/protocol and the full identity
  binding plus `state`, `sealedClaimCount` (integer string or null), `sealedAt`
  and `zeroDispatch`. Only protocol-2 `SEALED` with count `"0"` returns true.
  OPEN or legacy records never prove zero. This is a trusted database result,
  not a signed certificate to accept from an HTTP client.

Both adapter and database triggers enforce the boundary. Old 0106 INSERTs that
omit an intent fail for protected scopes, even when the old writer ignores the
new columns. Composite scope/intent references prevent cross-scope claims.
Linked claims cannot be changed or deleted; intent identities cannot change,
be directly inserted as SEALED, reopened or deleted. A seal validates a fresh
claim count, and scope protocol/identity cannot be downgraded. Privileged DDL,
trigger disabling, and database-owner compromise are outside this application
protocol; production roles must not have those powers.

All protected adapter mutations/proof reads explicitly begin at READ COMMITTED;
intent and protected-claim triggers reject other isolation levels. This prevents
a caller's older snapshot from omitting a claim committed before acquiring the
scope lock. All supported claim/seal operations lock scope before intent. COMMIT acknowledgement
loss returns no permit/proof and discards the uncertain connection, retaining
any committed hold. Restart/replay must read persisted state; timeout, status,
cancellation and absence of a receipt do not release or settle money. A claim
can remain counted even if the process dies before the supplier fetch. This is
conservative by design.

A sealed zero count proves zero **supplier dispatch claims under this protocol**.
It does not by itself prove native customer charges are zero. Future recovery
requires authenticated WR-to-gate intent transport, validated native no-other-
charge behavior and transactional proof consumption with WR usage/token holds.
The historical three pending requests have no such intent and must not be
backfilled or released using this foundation. Real-PG trigger/concurrency and
restart acceptance remains separate from the transaction-double unit tests.

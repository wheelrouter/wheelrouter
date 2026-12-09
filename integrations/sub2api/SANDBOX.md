# Managed payment/consumption sandbox

This is an isolated integration fixture, not an independent rewrite or a
commercial deployment. Do not modify the existing 8088 compose project. Both
the native process and fixture have only an internal Docker network. The fixed
ingress proxy publishes `127.0.0.1:8091`. The native image is the locked original
program; upstream inference is synthetic and cannot reach external providers.

## Local preparation

Use the locked native image already built by the existing source-lock flow.
Generate a **sandbox-only** certificate if `.sandbox-tls/cert.pem` is absent or
expired. Do not reuse production keys. This certificate is trusted only by the
sandbox native process, not the host or existing native service:

```sh
mkdir -p integrations/sub2api/.sandbox-tls
openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 30 \
  -subj '/CN=fixture' -addext 'subjectAltName=DNS:fixture' \
  -keyout integrations/sub2api/.sandbox-tls/key.pem \
  -out integrations/sub2api/.sandbox-tls/cert.pem
chmod 600 integrations/sub2api/.sandbox-tls/key.pem
docker compose -p wheelrouter-core-sandbox \
  -f integrations/sub2api/sandbox.compose.yaml up -d
```

The deployment administrator must personally read/accept the native compliance
commitment at 8091. Scripts only check its status; they never submit acceptance.
The compose file's deliberately synthetic admin credentials are for this
loopback-only sandbox. Never expose it publicly. After certificate renewal,
restart only sandbox native and fixture so their TLS material reloads.

## Acceptance

Set `STRIPE_ACCEPTANCE_TEST_DATABASE_URL` to an independently migrated local
database named `agw_stripe_*test` on `127.0.0.1`. Apply migrations through 0096
using the repository migration runner. Never point acceptance at preview or a
real account database. Before the stateful harness, run the read-only preflight:

```sh
pnpm managed-sandbox:readiness
```

It fails closed unless the target is a distinct literal-loopback test database,
the managed migrations and checksums through 0096 match, the locked native
image and five sandbox containers have the expected no-egress topology, the
fixture certificate is valid, and only the ingress is published at
`127.0.0.1:8091`. The report never prints a database URL or secret. It opens a
PostgreSQL `READ ONLY` transaction and a TCP connection, and uses Docker inspect;
it does not sign in, create users/Keys/orders, rotate keys, call inference, or
start/stop containers. Native compliance acknowledgement remains a manual gate
verified separately by the full harness.

Only after `ready: true`, run:

```sh
pnpm managed-sandbox:acceptance > /absolute/path/to/sandbox.json
```

The harness verifies Docker network isolation, rotates only the sandbox admin
API key, provisions unique fixture users/groups/keys/orders, calls the actual WR
handlers and the native gateway, and retains test financial history. It signs
synthetic Stripe events locally: it does **not** complete a real Stripe Checkout,
prove actual model access, or constitute authenticated browser acceptance.
Progress is written to stderr. Stdout is emitted only after the full harness
passes and contains one strict `managed_sandbox_acceptance` JSON artifact that
can be checked with:

```sh
pnpm managed-acceptance-artifact:check -- --file /absolute/path/to/sandbox.json
```

A failed or incomplete run must not produce a passed artifact. Do not combine
stderr progress text with the JSON file.

After operator review, the same complete artifact can build both the sandbox
and image evidence rows because the harness proves the image protocol,
accounting and replay assertions in the same isolated run. Configure the two
stable acceptance references to the same reviewed artifact, then run:

```sh
pnpm managed-acceptance-evidence:build -- --sandbox-file /absolute/path/to/sandbox.json --authenticated-file /absolute/path/to/authenticated.json
```

The builder only prints a self-validated manifest and checksum; it does not
write configuration or enable a release gate. A separately captured image
artifact can instead be supplied with `--image-file`.

Fault injection tests hide usage reads and drop an already-committed credit
response. Concurrent recovery must settle the original records without another
charge, credit, or inference. The financial suite also proves that concurrent
automatic top-up owns one immutable order/native grant, partial refunds replay
once, disputes create explicit debt when native balance is insufficient, debt
blocks inference, and a won dispute restores only the amount that was actually
debited. Old deliberately failed test records may remain pending; never replace
their private codes or fabricate accounting evidence.

The fixture also exposes one synthetic `gpt-image-2` response. The harness
enables image generation only on its per-run group, verifies the account-scoped
native request, exact image billing receipt, and idempotent replay rejection,
then confirms that replay does not create a second usage row or balance debit.
The returned PNG is a 1×1 fixture and proves protocol/accounting behavior only;
it is not evidence of access to a real image provider.

### Authenticated HTTP acceptance

An additional opt-in smoke verifies the browser-session and public API-key
boundaries against an already running application process. It never starts or
reuses the normal `3000` or `8088` applications. The target must be an explicit
unused loopback port and must already be configured with the same isolated test
database and `127.0.0.1:8091` managed sandbox.

Provide a Better Auth session cookie created only in that isolated database and
a pre-funded synthetic native user. Pass the cookie through the environment;
the smoke never prints it or the generated API key. For example:

```sh
MANAGED_AUTHENTICATED_ACCEPTANCE_BASE_URL=http://127.0.0.1:3107 \
MANAGED_AUTHENTICATED_ACCEPTANCE_SESSION_COOKIE='better-auth.session_token=…' \
SUB2API_MANAGED_ENABLED=true \
SUB2API_MANAGED_ENVIRONMENT=test \
SUB2API_MANAGED_SANDBOX=isolated \
SUB2API_MANAGED_INSTANCE_ID=sandbox-local \
SUB2API_MANAGED_API_BASE_URL=http://127.0.0.1:8091/api/v1 \
pnpm managed-sandbox:authenticated-acceptance
```

The command always runs `managed-sandbox:readiness` first. Only after that
passes does it validate the session, create/reuse the native identity, inspect
the account-scoped catalog, create a frontend key over HTTP, send one synthetic
text and one synthetic image request, disable the key through the session API,
and verify the disabled key receives HTTP 403. It refuses ports `3000`, `8088`,
and `8091`, real provider origins, non-test managed environments, and unsafe
database names. Test financial history is retained.

## Recovery interface

With the application's explicit `DATABASE_URL` and `SUB2API_MANAGED_*`
configuration, run `npx tsx scripts/reconcile-managed-core.ts --apply`. The same
module is used in live request reconciliation and worker tests. It processes
bounded batches, never charges Stripe or replays inference, and reports only
aggregate results. No scheduler is installed yet.

If native response headers were lost, its server-generated correlation ID is
unknown. Those entries remain pending and can block further spending: do not
infer matches from timestamps or use a zero-cost write to clear them. Operator
resolution and scheduled recovery are remaining release gates, along with
policy/price parity, saved-card off-session acceptance and real payment/UI tests.

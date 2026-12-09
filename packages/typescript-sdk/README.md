# WheelRouter TypeScript SDK

This package is a **private, unpublished preview** maintained inside the
WheelRouter repository. It is not available from a package registry, is not a
stable public API, and must not be treated as production-ready or published.

## Supported methods

The current preview provides these client groups:

- Model discovery: `models.list()` and `models.count()`
- Provider discovery: `providers.list()`
- Privacy preflight: authenticated, read-only `endpoints.zdr.list()`
- Account metadata: `key.get()`, `keys.list(filters?)`, `keys.get(id)`,
  `keys.create(body)`, `keys.update(id, body)`, `keys.revoke(id)`, and
  `credits.get()`
- Usage metadata: `activity.list()`, `generations.get()`, and
  `cache.analytics.get()`
- Inference: `chat.completions.create()`, `completions.create()`,
  `embeddings.create()`, and `responses.create()`

Streaming is supported by the chat completions, legacy text completions, and
responses methods. The SDK validates response envelopes at runtime and rejects
malformed responses. It also exports an OpenAPI-derived `OpenApiOperations`
type map for the nineteen covered operations and their reachable component
schemas. The public client method signatures remain handwritten and have not
yet been replaced wholesale by those generated contract types. Ten request
aliases now come directly from `OpenApiOperations`: the create/update managed
key bodies, the Embeddings body, the stream-neutral Chat, Text Completions, and
Responses bodies, plus the model-count, model-endpoint, managed-key-list, and
activity query maps. Model list/count/endpoints, ZDR
endpoints, provider list, current key, managed-key list/detail/create/revoke, credits,
activity, generation, cache-analytics, Embeddings, and non-streaming Text
Completions, Chat Completions, and non-streaming Responses responses also use
their generated operation response types. Chat and Responses SSE events remain
handwritten and runtime-validated.
The remaining public client aliases remain handwritten. This is not full
client generation.

`endpoints.zdr.list()` returns a catalog view of endpoints eligible under the
Zero Data Retention policy. It does not prove that any provider is configured,
healthy, or callable in this deployment, and the read-only preflight sends no
traffic to providers.

`keys.list(filters?)` is an authenticated, read-only inventory of API-key
metadata. It never returns secret key material and does not create, rotate,
disable, delete, or otherwise mutate keys.

`keys.get(id)` is an authenticated, read-only lookup of metadata for one
managed API key. It never returns secret key material and does not create,
rotate, disable, delete, or otherwise mutate keys.

`keys.create(body)` creates a managed API key. Its successful response contains
one-time secret key material: capture it immediately, store it in a secrets
store, and never write it to logs, analytics, error reports, or source control.
SDK errors remain safely redacted and do not expose the response body or API
key material. Before `fetch`, the SDK runtime-validates the request body against
an exact allowlist. Invalid values, unknown properties, and accessor-backed
properties fail locally with the fixed `Invalid managed key create body` error,
and no request is sent. This runtime check still executes even though the
method's request alias is generated from `OpenApiOperations`.

`keys.update(id, body)` mutates controls for an existing managed API key via
`PATCH /v1/keys/{id}`. Its response contains metadata only and never returns
secret key material. Before `fetch`, the SDK runtime-validates the request body
against an exact allowlist. Invalid values, unknown properties, and
accessor-backed properties fail locally with the fixed
`Invalid managed key update body` error, and no request is sent.
This runtime check still executes even though the method's request alias is
generated from `OpenApiOperations`.

`keys.revoke(id)` permanently revokes an existing managed API key via
`DELETE /v1/keys/{id}`. This destructive operation is irreversible. SDK tests
use injected fixtures and never execute a real revocation request.

## Credential safety

Use this SDK only from trusted Node.js or other server-side runtimes. Keep API
keys in server-side environment variables or a secrets store. Never embed a
gateway key in browser code, client bundles, public environment variables,
source control, logs, or error messages.

## Build and verify from the repository checkout

Run these commands from the `ai-gateway` repository root:

```sh
pnpm --filter @wheelrouter/sdk build
pnpm sdk:typescript:check
pnpm sdk:typescript:contract
pnpm sdk:typescript:build:check
pnpm sdk:typescript:pack:check
```

`pnpm sdk:typescript:generate` deterministically refreshes both the operation
manifest and `src/openapi.generated.ts`. The generated type map is a compile-time
contract aid; it performs no HTTP requests and does not certify Provider
availability.

The build writes ESM JavaScript, source maps, TypeScript declarations, and
declaration maps to `packages/typescript-sdk/dist`. The checks are local,
offline readiness evidence only; they do not publish the package, validate a
production deployment, send Provider traffic, or perform any key operation.

For source-level usage examples and the complete preview boundary, see
`docs/sdk/typescript-preview.md` in the repository checkout.

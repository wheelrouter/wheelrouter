# TypeScript SDK source preview

The TypeScript SDK is an unpublished, private preview for contributors working
from this repository checkout. It is not available from npm. Use the source at
`packages/typescript-sdk/src/index.ts`; do not treat the package name in its
metadata as an installation instruction.

## Deterministic package build

The package remains private and unpublished, but contributors can now produce
a deterministic ESM build with declaration files from the checked-in source:

```sh
pnpm --filter @wheelrouter/sdk build
```

The build uses `packages/typescript-sdk/tsconfig.build.json` and writes only
ESM JavaScript, source maps, TypeScript declaration files, and declaration
maps beneath `packages/typescript-sdk/dist`. Package exports resolve the root
import to `./dist/index.js` and its types to `./dist/index.d.ts`; package file
metadata limits a future package artifact to `dist`.

Generated `dist` output is local build-readiness evidence only. A successful
build is not publication evidence, does not mean the package has been uploaded
to npm, and does not change the private/unpublished preview boundary. Do not
run a publish command as part of SDK verification.

## Offline package archive check

After the build contract is ready, contributors can verify the exact package
archive locally without publishing it:

```sh
pnpm sdk:typescript:pack:check
```

The check creates only a temporary package archive, inspects its contents, and
removes the temporary output when it finishes. The archive must contain the
compiled `dist` tree and `packages/typescript-sdk/README.md`; source files and
repository-only configuration must stay out of it. No registry is contacted,
and this command must not run `publish` or otherwise upload the archive.
A successful result is package-artifact readiness evidence only, not npm
publication, release, production-readiness, or provider acceptance evidence.

The public client remains handwritten against the current gateway HTTP
contract. It is not yet a fully generated SDK or a stable release. It provides
no production-readiness evidence for the gateway or any provider. A successful
local call also does not establish provider compatibility or acceptance.

## OpenAPI operation and type generation

The deterministic OpenAPI-derived operation manifest and supplemental type map
live at `packages/typescript-sdk/src/operations.generated.ts` and
`packages/typescript-sdk/src/openapi.generated.ts`. They cover only the
nineteen operations currently exposed by this preview:

- `GET /v1/models`
- `GET /v1/models/count`
- `GET /v1/models/{author}/{slug}/endpoints`
- `GET /v1/providers`
- `GET /v1/endpoints/zdr`
- `GET /v1/key`
- `GET /v1/keys`
- `POST /v1/keys`
- `GET /v1/keys/{id}`
- `PATCH /v1/keys/{id}`
- `DELETE /v1/keys/{id}`
- `GET /v1/credits`
- `GET /v1/activity`
- `GET /v1/generation`
- `GET /v1/cache/analytics`
- `POST /v1/chat/completions`
- `POST /v1/completions`
- `POST /v1/embeddings`
- `POST /v1/responses`

Regenerate the manifest after an intentional change to those OpenAPI
operations, then verify that the checked-in file is current:

```sh
pnpm sdk:typescript:generate
pnpm sdk:typescript:generate:check
```

The check is deterministic, local, and secret-free. It reads the checked-in
OpenAPI contract and performs no HTTP requests. The manifest tracks method,
path, operation ID, and bearer-auth requirement. The generated
`OpenApiOperations` map adds path/query/body/success-response types plus the
transitively reachable `OpenApiSchemas` map. Unsupported or ambiguous schema
shapes fail generation instead of silently becoming `any`. Client methods and
most public request/response aliases are still handwritten. Ten request aliases
are now sourced from `OpenApiOperations`: `ManagedKeyCreateRequest` and
`ManagedKeyUpdateRequest`, `EmbeddingRequest`, and the stream-neutral Chat,
Text Completions, and Responses request bases use generated request bodies,
while `ModelCountRequest`, `ModelEndpointsRequest`, `ManagedKeyListRequest`, and
`ActivityListRequest` use generated query maps. Their streaming and
non-streaming wrappers retain explicit `true`/`false` discrimination. Model
list/count/endpoints, ZDR
endpoints, provider list, current-key, managed-key list/detail/create/revoke, credits,
activity, generation, cache-analytics, Embeddings, and non-streaming Text
Completions, Chat Completions, and non-streaming Responses response aliases
also use generated operation response types. Chat and Responses SSE events
remain handwritten and runtime-validated.
All remaining public client aliases remain handwritten (`not full client generation`).

## Configure a server-side example

Run examples from the `ai-gateway` checkout with a TypeScript runner that can
load `.ts` source directly. The snippets below assume the example file is in
the repository root and import the source entry point:

```ts
import {
  WheelRouter,
  WheelRouterError,
} from "./packages/typescript-sdk/src/index.ts";
```

Set both variables explicitly for the examples:

```sh
export AI_GATEWAY_BASE_URL="http://localhost:3000/v1"
export AI_GATEWAY_API_KEY="your-local-gateway-key"
```

Keep `AI_GATEWAY_API_KEY` in a server-side environment or secret store. Never
put it in browser code, a public build variable, source control, logs, or error
messages. This preview is intended for trusted server runtimes; it does not
make a gateway key safe to ship to a client.

Create the client after checking that both variables are present:

```ts
const apiKey = process.env.AI_GATEWAY_API_KEY;
const baseURL = process.env.AI_GATEWAY_BASE_URL;

if (!apiKey || !baseURL) {
  throw new Error("AI_GATEWAY_API_KEY and AI_GATEWAY_BASE_URL are required");
}

const client = new WheelRouter({ apiKey, baseURL });
```

## Supported preview methods

Only these methods are documented as supported by this preview:

- `client.models.list()` performs `GET /v1/models` and returns JSON.
- `client.models.count(filters?)` performs `GET /v1/models/count` and returns
  the number of matching models. Supported filters are `input_modalities`,
  `output_modalities`, `category`, `provider`, `max_input_price`,
  `max_output_price`, `min_context`, `q`, `search`, and
  `supported_parameters`.
- `client.models.endpoints.list(author, slug, filters?)` performs the
  optional-auth `GET /v1/models/{author}/{slug}/endpoints` operation and
  returns catalog discovery metadata for the named model. Supported filters
  are `provider`, `status`, `zdr`, `byok`, `shared_credits`, and `data_policy`.
  A returned catalog endpoint is not proof that its provider credentials are
  configured in this deployment or that the route is currently callable.
- `client.providers.list()` performs `GET /v1/providers` and returns JSON.
- `client.endpoints.zdr.list()` performs the authenticated, read-only
  `GET /v1/endpoints/zdr` privacy preflight and returns catalog endpoints
  eligible under the Zero Data Retention policy. This view does not prove that
  a provider is configured, healthy, or callable, and listing it sends no
  traffic to providers.
- `client.key.get()` performs the read-only `GET /v1/key` operation and
  returns metadata and usage limits for the authenticated API key.
- `client.keys.list(filters?)` performs the authenticated, read-only
  `GET /v1/keys` operation and returns API-key metadata only. Supported
  filters are `include_disabled`, `status`, `offset`, `limit`, and
  `workspace_id`. The response never includes secret key material, and this
  method does not create, rotate, disable, delete, or otherwise mutate keys.
- `client.keys.get(id)` performs the authenticated, read-only
  `GET /v1/keys/{id}` operation and returns metadata for one managed API key.
  The response never includes secret key material, and this method does not
  create, rotate, disable, delete, or otherwise mutate keys.
- `client.keys.create(body)` performs the authenticated `POST /v1/keys`
  operation. A successful response contains one-time secret key material:
  capture it immediately, store it in a secrets store, and never write it to
  logs, analytics, error reports, or source control. SDK errors remain safely
  redacted and do not expose the response body or API key material. Before
  `fetch`, the SDK runtime-validates the body against an exact allowlist.
  Invalid values, unknown properties, and accessor-backed properties fail
  locally with the fixed `Invalid managed key create body` error, and no
  request is sent. This runtime validation remains in force after adopting the
  generated `OpenApiOperations` request alias.
- `client.keys.update(id, body)` performs the authenticated
  `PATCH /v1/keys/{id}` operation and mutates controls for an existing managed
  API key. Its response contains metadata only and never returns secret key
  material. Before `fetch`, the SDK runtime-validates the body against an exact
  allowlist. Invalid values, unknown properties, and accessor-backed properties
  fail locally with the fixed `Invalid managed key update body` error, and no
  request is sent. This runtime validation remains in force after adopting the
  generated `OpenApiOperations` request alias.
- `client.keys.revoke(id)` performs the authenticated
  `DELETE /v1/keys/{id}` operation and permanently revokes an existing managed
  API key. This destructive operation is irreversible. SDK tests use injected
  fixtures and never execute a real revocation request.
- `client.credits.get()` performs the read-only `GET /v1/credits` operation
  and returns the authenticated wallet summary.
- `client.activity.list(filters?)` performs the read-only `GET /v1/activity`
  operation and returns activity summaries scoped by the authenticated API
  key. Supported string filters are `date`, `api_key_hash`, `user_id`,
  `endpoint`, `limit`, and `page`; the method does not mutate activity or
  billing state.
- `client.generations.get(id)` performs the authenticated, read-only
  `GET /v1/generation?id=...` operation and returns metadata for one
  generation. The generation ID must be a non-empty string; the method does
  not mutate generation or billing state.
- `client.cache.analytics.get()` performs the authenticated, read-only
  `GET /v1/cache/analytics` operation and returns response-cache analytics for
  the authenticated scope. It does not mutate cache entries or cache policy.
- `client.chat.completions.create(...)` performs
  `POST /v1/chat/completions`. It returns JSON by default and an async iterable
  of server-sent event (SSE) chunks when `stream: true` is passed.
- `client.completions.create(...)` performs the legacy-compatible
  `POST /v1/completions`. It returns JSON by default and an async iterable of
  SSE events when `stream: true` is passed.
- `client.embeddings.create(...)` performs `POST /v1/embeddings` and returns
  JSON.
- `client.responses.create(...)` performs `POST /v1/responses`. It returns
  JSON by default and an async iterable of SSE events when `stream: true` is
  passed.

List models:

```ts
const models = await client.models.list();
for (const model of models.data) {
  console.log(model.id);
}
```

Count models matching optional discovery filters:

```ts
const modelCount = await client.models.count({
  provider: "openai",
  input_modalities: "text",
  min_context: 128_000,
});

console.log(modelCount.data.count);
```

Discover catalog endpoints for one model:

```ts
const endpointCatalog = await client.models.endpoints.list(
  "openai",
  "gpt-5.6-sol",
  {
    provider: "openai",
    status: "available",
    zdr: true,
    byok: false,
    shared_credits: true,
    data_policy: "zero-data-retention",
  },
);

for (const endpoint of endpointCatalog.data.endpoints) {
  console.log(endpoint.provider_name, endpoint.model_id);
}
```

This response describes discovered catalog metadata only. It does not certify
that a provider is configured, accepted, healthy, or callable by this gateway.

List providers:

```ts
const providers = await client.providers.list();
for (const provider of providers.data) {
  console.log(provider.slug, provider.name);
}
```

Preview the authenticated Zero Data Retention endpoint catalog:

```ts
const zdrEndpoints = await client.endpoints.zdr.list();

for (const endpoint of zdrEndpoints.data) {
  console.log(endpoint.provider_name, endpoint.model_id);
}
```

This privacy preflight is catalog metadata only. It neither invokes a provider
nor certifies that provider credentials or a callable route are available.

Read the current API key metadata and wallet summary:

```ts
const currentKey = await client.key.get();
const credits = await client.credits.get();

console.log(currentKey.data.label, currentKey.data.limit_remaining);
console.log(credits.data.balance, credits.data.currency);
```

List activity for the authenticated API key:

```ts
const activity = await client.activity.list({
  date: "2026-09-25",
  endpoint: "/v1/chat/completions",
  limit: "25",
  page: "1",
});

for (const item of activity.data) {
  console.log(item.date, item.model, item.requests);
}
```

Read metadata for one generation:

```ts
const generation = await client.generations.get("gen_01example");

console.log(generation.data.id, generation.data.model);
```

Read response-cache analytics for the authenticated scope:

```ts
const cacheAnalytics = await client.cache.analytics.get();

console.log(cacheAnalytics.cache_hit_rate_30d);
```

Create a JSON chat completion:

```ts
const completion = await client.chat.completions.create({
  model: "openai/gpt-5.6-sol",
  messages: [{ role: "user", content: "Hello" }],
});

console.log(completion.choices[0]?.message.content);
```

Consume an SSE chat completion:

```ts
const stream = await client.chat.completions.create({
  model: "openai/gpt-5.6-sol",
  messages: [{ role: "user", content: "Hello" }],
  stream: true,
});

for await (const event of stream) {
  process.stdout.write(event.choices[0]?.delta.content ?? "");
}
```

Create a legacy text completion as JSON:

```ts
const textCompletion = await client.completions.create({
  model: "openai/gpt-5.6-sol",
  prompt: "Complete this sentence: The gateway",
});

console.log(textCompletion.choices[0]?.text);
```

Consume a legacy text completion as SSE:

```ts
const textStream = await client.completions.create({
  model: "openai/gpt-5.6-sol",
  prompt: "Count to three:",
  stream: true,
});

for await (const event of textStream) {
  process.stdout.write(event.choices[0]?.text ?? "");
}
```

Create embeddings and receive JSON:

```ts
const embeddings = await client.embeddings.create({
  model: "openai/text-embedding-3-small",
  input: ["First document", "Second document"],
});

console.log(embeddings.data[0]?.embedding);
```

Create a JSON response:

```ts
const response = await client.responses.create({
  model: "openai/gpt-5.6-sol",
  input: "Summarize the source-checkout SDK boundary.",
});

console.log(response.output);
```

Consume an SSE response:

```ts
const responseStream = await client.responses.create({
  model: "openai/gpt-5.6-sol",
  input: "Explain cancellation in one sentence.",
  stream: true,
});

for await (const event of responseStream) {
  console.log(event.type, event.sequence_number);
}
```

## Cancellation and errors

Pass an `AbortSignal` through the optional second argument to any supported
preview method. Abort the controller on timeout, shutdown, or caller
cancellation:

```ts
const controller = new AbortController();
const timeout = setTimeout(() => controller.abort(), 10_000);

try {
  const models = await client.models.list({ signal: controller.signal });
  console.log(models.data.length);
} catch (error) {
  if (error instanceof WheelRouterError) {
    console.error(error.status, error.code, error.requestId);
  } else if (error instanceof Error && error.name === "AbortError") {
    console.error("Request cancelled");
  } else {
    throw error;
  }
} finally {
  clearTimeout(timeout);
}
```

Non-success HTTP responses throw `WheelRouterError`, exposing a bounded
message plus `status`, `code`, and an optional `requestId`. Malformed JSON
success payloads also become a fixed-message `WheelRouterError`; malformed SSE
events fail with a fixed message, and a streaming response without a body
throws `WheelRouterError`. Cancellation and transport failures remain native errors.
These boundaries apply to model listing/counting, provider and ZDR endpoint
catalog listing, current-key and credits reads, chat completions, legacy text
completions, embeddings, and Responses.

## Runtime validation boundary

Supported JSON response envelopes and SSE events receive shallow runtime
validation before they are returned. Required envelope fields and the immediate
model, model count, provider, embedding, choice, message, output, or event
shape are checked, while
additive provider fields pass through unchanged. An invalid JSON shape throws a
fixed-message `WheelRouterError` with code `invalid_response_shape`; an invalid
SSE shape throws a fixed `SSE event does not match the expected schema` error.
Neither error includes the rejected payload.

This is a narrow runtime safety boundary, not complete OpenAPI schema
generation. The exported TypeScript interfaces describe more of the expected
contract but do not validate data by themselves.

This local contract check is static and secret-free. It does not send requests,
exercise credentials, certify providers, or replace integration and release
acceptance. The package remains private and unpublished, and this documentation
work performed no provider traffic or managed-key operation.

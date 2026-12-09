# LLD and API Contract: Runtime Model Catalog

- Date: 2026-07-16
- Status: Tracer implementation; interface review required
- Owner: Architecture + backend
- HLD: `MODEL-RUNTIME-CATALOG-HLD.md`

## 1. Internal interfaces

```ts
type RuntimeModelCatalogContext = {
  apiKeyHash: string;
  userId: string;
  workspaceId: string | null;
};

type RuntimeModelCatalogSource = {
  id: string;
  listModels(context: RuntimeModelCatalogContext): Promise<GatewayModel[]>;
};
```

`listCallableGatewayModels(context)` always begins with `gatewayModels`. It
dynamically imports remote sources only when `context` is present, then dedupes
by exact ID with local-first precedence. `findCallableGatewayModel` uses static
lookup first and the composed runtime catalog second; supported routing suffixes
are stripped only by the existing resolver rules.

Runtime OpenRouter rows carry:

```ts
{
  id: upstream.id,
  upstreamModel: upstream.id,
  provider: 'openrouter',
  billingMode: 'external_byok'
}
```

## 2. Public API behavior

### `GET /v1/models`

Authentication is optional. Anonymous requests return the static callable
catalog. Authenticated requests add runtime rows visible to that key, then apply
query filters and the gateway key's model allow-list.

```json
{
  "object": "list",
  "data": [
    {
      "id": "vendor/model-name",
      "object": "model",
      "owned_by": "vendor"
    }
  ]
}
```

### `GET /api/v1/models/user`

Requires a gateway API key. It uses the same callable catalog and returns the
OpenRouter-compatible `{ "data": [...] }` envelope after local policy filters.
This endpoint does not proxy the upstream response verbatim.

### `GET /v1/models/count`

Uses exactly the same authenticated catalog and filters as list. Count must not
be computed from the public discovery snapshot.

### `POST /v1/chat/completions`

An exact runtime ID resolves to an OpenRouter route. The selected scoped BYOK
credential is sent as `Authorization: Bearer ...` to
`{OPENROUTER_BASE_URL}/chat/completions`. Without a selected BYOK credential the
adapter returns:

```json
{
  "error": {
    "code": "openrouter_byok_required",
    "message": "An OpenRouter BYOK credential is required for this model.",
    "param": "model",
    "type": "invalid_request_error"
  }
}
```

## 3. Upstream catalog mapping

`GET {baseUrl}/models/user` uses the scoped user credential. A row is eligible
when all conditions are true:

- `id` is valid and unique after parser normalization;
- input modalities contain `text`;
- output modalities contain `text`;
- expiration is absent or in the future;
- prompt and completion prices are finite, non-negative decimal strings.

Context, input modalities, max completion tokens, pricing, and supported
parameters are projected into `GatewayModel`. Unknown parameters are dropped.
Categories are derived only for local filtering and are not presented as
upstream facts.

## 4. State machine

```text
NO_CONTEXT
  -> STATIC_ONLY

AUTHENTICATED
  -> LOOKUP_SCOPED_CREDENTIALS
      -> none: STATIC_ONLY
      -> present: FETCH_OR_CACHE
          -> valid response: MAP -> POLICY_FILTER -> MERGE -> CALLABLE
          -> failure: FAIL_CLOSED -> STATIC_ONLY

CALLABLE runtime model
  -> RESOLVE_EXACT_ID
  -> BUILD_BYOK_ONLY_ATTEMPTS
  -> DISPATCH
      -> success: RETAIN_USAGE (NO_LOCAL_DEBIT)
      -> failure: RETAIN_ATTEMPT/ERROR (NO_SHARED_RETRY)
```

## 5. Configuration

| Variable                  | Default                        | Contract                                                       |
| ------------------------- | ------------------------------ | -------------------------------------------------------------- |
| `OPENROUTER_BASE_URL`     | `https://openrouter.ai/api/v1` | HTTPS; loopback HTTP allowed only for deterministic tests      |
| `OPENROUTER_MAX_ATTEMPTS` | adapter default                | Bounds transport retries; must not change credential ownership |
| `OPENROUTER_API_KEY`      | unused by this slice           | Must not enable OpenRouter dispatch                            |

User OpenRouter keys are managed through the encrypted BYOK subsystem, not env.

## 6. UI/UX specification

- Dashboard provider settings identify OpenRouter as BYOK-only.
- No public card claims all discovery rows are routable.
- `/models` loads `/api/discovery/models` on the client, unions snapshot and
  local rows by exact id, and exposes all/available/discovery filters.
- Current fixture facts are 344 discovery rows + 18 local rows - 12 overlaps =
  350 unique display rows: 18 available and 332 discovery-only.
- `/models/reference` redirects to `/models`; it has no separate lazy UI.
- Runtime readiness shows the exact model ID and a direct Playground recovery
  action.
- Catalog loading/failure must not erase or block static models.
- English and Simplified Chinese user-visible copy must use the i18n layer.

## 7. Interface review gate

Review must check the schemas, status/error contract, state transitions,
credential ownership, list/count consistency, and exact-ID dispatch. OpenAPI
should document BYOK-only behavior before a milestone release.

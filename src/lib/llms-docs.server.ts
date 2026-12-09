type LlmDocEntry = {
  description: string;
  path: string;
  title: string;
};

const baseEntries: Array<LlmDocEntry> = [
  {
    title: "Quickstart",
    path: "/docs",
    description:
      "OpenAI SDK setup, curl examples, streaming, routing headers, and app attribution.",
  },
  {
    title: "API Reference",
    path: "/api-reference",
    description:
      "Human-readable API reference for compatibility routes, key management, credits, usage, and errors.",
  },
  {
    title: "SDK Guide",
    path: "/sdk",
    description:
      "OpenAI SDK, Vercel AI SDK, curl, and attribution examples for gateway-compatible clients.",
  },
  {
    title: "Examples",
    path: "/examples",
    description:
      "Copyable SDK, routing, discovery, and attribution examples grouped by integration task.",
  },
  {
    title: "OpenAPI Contract",
    path: "/openapi.json",
    description:
      "Machine-readable OpenAPI 3.1 contract for SDK generation and integration checks. YAML is available at /openapi.yaml.",
  },
  {
    title: "Models",
    path: "/models",
    description:
      "Public model catalog with pricing, context windows, aliases, and provider metadata.",
  },
  {
    title: "Providers",
    path: "/providers",
    description:
      "Provider catalog covering status, policy, routing, regions, features, and BYOK readiness.",
  },
  {
    title: "Chat",
    path: "/chat",
    description:
      "Public chat entry point that leads users into the playground, model catalog, docs, and API reference.",
  },
  {
    title: "Playground",
    path: "/playground",
    description:
      "Browser playground for testing chat requests, routing policy, attribution, and copyable SDK calls.",
  },
  {
    title: "Pricing",
    path: "/pricing",
    description:
      "Credits, BYOK fee policy, public plan matrix, model rates, and billing FAQ.",
  },
  {
    title: "Status",
    path: "/status",
    description:
      "Gateway and provider health, traffic, latency, and incident summary.",
  },
  {
    title: "Public Datasets",
    path: "/datasets",
    description:
      "Authenticated daily model, provider, and public app datasets with JSON, CSV, and JSONL downloads.",
  },
  {
    title: "Roadmap",
    path: "/roadmap",
    description:
      "OpenRouter parity plan, commercial-readiness roadmap, and version milestones.",
  },
  {
    title: "Enterprise",
    path: "/enterprise",
    description:
      "Commercial readiness for identity, teams, policy routing, audit, privacy, and global operations.",
  },
  {
    title: "Fusion Routing",
    path: "/fusion",
    description:
      "Public routing-policy surface for model intent, fallbacks, price ceilings, health, and data-policy choices.",
  },
  {
    title: "Data Policy",
    path: "/data",
    description:
      "BYOK, zero-data-retention routing, provider data collection, logging, audit, and enterprise governance controls.",
  },
  {
    title: "Labs",
    path: "/labs",
    description:
      "Experimental gateway capabilities with design, alpha, beta, and stable release gates.",
  },
  {
    title: "Support",
    path: "/support",
    description:
      "Support paths for docs, API integration, billing, incidents, and enterprise security readiness.",
  },
];

export function createLlmsTxt(origin: string) {
  const baseUrl = normalizeOrigin(origin);

  return [
    "# WheelRouter",
    "",
    "OpenRouter-style AI gateway with OpenAI-compatible APIs, provider routing, credits billing, usage analytics, and developer documentation.",
    "",
    "## Core Docs",
    "",
    ...baseEntries.map(
      (entry) =>
        `- [${entry.title}](${baseUrl}${entry.path}): ${entry.description}`,
    ),
    "",
    "## API Entrypoints",
    "",
    `- [Chat Completions](${baseUrl}/api/v1/chat/completions): OpenRouter-compatible chat endpoint.`,
    `- [OpenAI Chat Alias](${baseUrl}/v1/chat/completions): OpenAI SDK-friendly chat endpoint.`,
    `- [Models API](${baseUrl}/api/v1/models): OpenRouter-style model discovery.`,
    `- [ZDR Endpoints](${baseUrl}/api/v1/endpoints/zdr): Zero Data Retention endpoint preview.`,
    `- [Credits API](${baseUrl}/api/v1/credits): Credits balance and lifetime usage summary.`,
    `- [Status JSON](${baseUrl}/api/status): Public machine-readable provider status summary.`,
    `- [Status RSS](${baseUrl}/api/status/rss): Public RSS feed for provider incidents and status monitor subscriptions.`,
    `- [Routing Simulation](${baseUrl}/api/routing/simulate): Better Auth session-protected Dashboard endpoint for previewing provider route selection.`,
    `- [Sitemap](${baseUrl}/sitemap.xml): Public discovery map for product pages, developer contracts, datasets, and status feeds.`,
    `- [Public Datasets](${baseUrl}/datasets): Authenticated OpenRouter-style rankings datasets for models, providers, and public apps.`,
    "",
  ].join("\n");
}

export function createLlmsFullTxt(origin: string) {
  const baseUrl = normalizeOrigin(origin);

  // Keep this concise and stable. Agent tools can fetch linked pages or the
  // OpenAPI document for details, while this file gives them the product map
  // and compatibility guarantees without scraping UI copy.
  return [
    createLlmsTxt(baseUrl).trimEnd(),
    "",
    "## Compatibility Notes",
    "",
    "- Use `Authorization: Bearer sk-agw_...` for protected API routes.",
    "- Use `base_url` or `baseURL` set to `/v1` for OpenAI SDK compatibility.",
    "- Use `/api/v1` for gateway-stable API paths and `/v1` for OpenAI SDK aliases. OpenRouter root aliases such as `/models`, `/providers`, `/activity`, `/chat/completions`, `/responses`, `/embeddings`, `/key`, `/keys`, `/keys/{hash}`, `/auth/keys`, `/auth/keys/code`, `/credits`, `/generation`, `/endpoints/zdr`, `/models/count`, and `/models/{author}/{slug}/endpoints` are also available. For `/models`, `/providers`, and `/activity`, normal browser navigation renders the public page while explicit API requests with `Accept: application/json`, JSON content, Bearer auth, or `?format=json` return the JSON API. `/models?use_rss=true` and `Accept: application/rss+xml` return the RSS model catalog.",
    "- Error responses use the OpenAI-compatible `{ error: { message, type, param, code } }` envelope. Use stable `error.type` values for client control flow: `api_error`, `authentication_error`, `billing_error`, `invalid_request_error`, `permission_error`, and `rate_limit_error`. Use gateway-specific `error.code` values for detailed display or audit logs.",
    "- `/api/v1/responses`, `/v1/responses`, and `/responses` support JSON and native Responses API SSE for certified OpenAI text models, with usage ledger entries, credits billing, optional BYOK routing, and pending reconciliation when a stream ends without reliable usage. `/api/v1/embeddings`, `/v1/embeddings`, and `/embeddings` support certified static OpenAI models plus account-scoped dynamic OpenRouter BYOK embedding models, exact model IDs, batch input, dimensions/encoding capability checks, usage accounting, and separated upstream-versus-platform cost reporting. `/messages` is backed by a non-streaming Anthropic Messages adapter that translates supported requests through the shared chat-completions runtime for auth, billing, BYOK, routing, and usage metadata. `/generation/content` is backed by opt-in content retention for management keys; `GENERATION_CONTENT_RETENTION_ENABLED=true`, the workspace I/O logging toggle, deterministic sampling, and API-key scope must all allow the successful non-streaming Chat or Chat-backed Messages generation before its prompt/completion snapshot is stored. Managed key responses expose the Gateway `io_logging_id` extension used by the official integer scope field while keeping OpenRouter hash-based key paths unchanged. `/credits/coinbase` follows OpenRouter's deprecated unauthenticated 410 Gone contract because Coinbase Commerce charges have been removed. `/rerank` validates the official model/query/documents/top_n request shape before returning a certified 501 until adapters, pricing, and usage ledgers exist. `/audio/speech` validates model/input/voice/response_format/speed and `/audio/transcriptions` validates model/input_audio/language/temperature before returning authenticated OpenAI-compatible 501 errors until production TTS/STT adapters, pricing, storage, and usage ledgers are certified. `/videos` validates OpenRouter's prompt/model, aspect ratio, resolution, size, callback, frame image, reference image, audio, seed, duration, and provider request shape; `/videos/{jobId}` and `/videos/{jobId}/content` validate job id and content index parameters before returning authenticated OpenAI-compatible 501 errors until production adapters, pricing, storage, and usage ledgers are certified. `/videos/models` returns OpenRouter's official empty `{ data }` registry envelope until video models are configured. `/byok` list/create and `/byok/{id}` get/update/delete are backed by the encrypted provider credential vault and return masked OpenRouter-compatible records. `/workspaces`, `/workspaces/{id}`, workspace member add/remove endpoints, `/organization/members`, `/presets/{slug}/chat/completions`, `/presets/{slug}/messages`, `/presets/{slug}/responses`, `/guardrails`, `/guardrails/{id}`, `/guardrails/assignments/*`, `/observability/destinations`, and `/observability/destinations/{id}` are backed by local control-plane storage for management keys. `/api/billing/investigation` returns a Dashboard session or management-key read-only support snapshot with wallet state, usage, key risk, filtered billing alerts, recent ledger rows, recent receipts, and follow-up links. Control-plane list responses keep OpenRouter-style `total_count` and now include `has_more`, `limit`, and `offset` for stable admin pagination. Presets store only preset-compatible config plus reusable system/instruction text, not user messages or one-off inputs; they support active/disabled/archived lifecycle states, append-only rollback versions, and dashboard-visible audit events. `/api/presets` supports management-key and Dashboard session list pagination with `q`, `status`, `limit`, and `offset`, and returns `total` plus `has_more`; `/api/presets/{id}` returns one preset with versions, reusable config, designated version, and recent audit events; `/api/presets?audit=1&id={presetId}` returns paginated audit events with optional `action`, `limit`, and `offset` filters plus `total` and `has_more` metadata. `PATCH /api/presets` and `PATCH /api/presets/{id}` accept exactly one lifecycle or rollback update, record the acting session or management key as preset audit metadata, and return the updated dashboard record. `DELETE /api/presets` bulk archives up to 100 presets, while `DELETE /api/presets/{id}` archives one preset by resource id; both report `archived_ids` and `not_found_ids`, preserve versions, and write `bulk.archive` audit events. Observability destination configs are encrypted at rest and masked in API responses.",
    "- Chat `model` is optional only when `models[]` supplies the ordered fallback chain. When provided, `model` must be a non-empty string. `models` is validated as a non-empty string array. When both `model` and `models` are provided, the gateway tries `model` first, then the ordered `models` fallbacks.",
    "- Chat `messages` is validated before routing: the request must include a non-empty array, roles must be `system`, `developer`, `user`, `assistant`, or `tool`, content may be a string, null, or OpenRouter-style content-part array. Content parts support `text`, `image_url`, `input_audio`, legacy `input_video`, `video_url`, and `file` shapes; developer content arrays are restricted to text parts before provider adapters flatten developer/system prompts.",
    "- Chat tool controls are validated before routing: `tools` and `stop_server_tools_when` must be arrays of objects, `max_tool_calls` must be a non-negative integer/null, `tool_choice` must be `none`, `auto`, `required`, or an object, `parallel_tool_calls` must be boolean/null, and `logit_bias` must be an object of finite numeric values from -100 to 100 or null. `openrouter:datetime` executes once before provider dispatch and supplies bounded UTC context; the response exposes `x-gateway-server-tool-*` audit headers. Network, nested-model, image, and shell server tools still fail fast, so they are never leaked upstream as normal function tools.",
    "- Chat compatibility controls are validated before routing: `stream` and `logprobs` must be boolean/null, `stream_options.include_usage` and gateway extension `usage.include` must be boolean/null when provided, top-level `cache_control` must be an object, OpenAI extension `web_search_options.search_context_size` accepts `low`, `medium`, `high`, or null, and `image_config`/`route` must be bounded JSON-safe values. `stream` is published as the current OpenRouter boolean contract while null is treated as omitted for legacy runtime compatibility. `web_search_options` is stripped until gateway-side web search execution is certified. `image_config` is published as the current OpenRouter string/number/list contract; bounded objects are accepted only for legacy runtime compatibility.",
    "- `response_format` requires an explicit `type` discriminator before provider routing. `text`, `json_object`, `json_schema`, `grammar`, and `python` are documented in `/openapi.json`; JSON Schema mode requires `json_schema.name` and `json_schema.schema`. OpenRouter grammar/python formats are recognized but fail fast until constrained decoding is certified.",
    "- `debug` follows the OpenRouter object contract and accepts compact JSON-safe scalar values. It is stripped before upstream provider calls.",
    "- Chat generation controls are validated before routing: token limits must be positive integers when non-null, `temperature` is 0-2, `top_p` is 0-1, penalties are -2..2, `top_logprobs` is 0-20 and requires `logprobs=true`, and `stop` accepts null, one string, or bounded JSON-safe provider-specific stop values.",
    '- OpenRouter and gateway/OpenAI extension controls `top_k`, `min_p`, `top_a`, `repetition_penalty`, `verbosity`, `service_tier`, `structured_outputs`, static `prediction`, and `reasoning` are recognized for validation, catalog filtering, and `provider.require_parameters` preflight. `top_k` must be a non-negative integer; `repetition_penalty` must be between 0 and 2. `verbosity` accepts `low`, `medium`, `high`, `xhigh`, or `max`. `structured_outputs` accepts boolean/null. `service_tier` accepts `auto`, `default`, `flex`, `priority`, `scale`, or null. `prediction` accepts `{ type: "content", content: string }`. `reasoning` accepts `effort`, `max_tokens`, `summary`, and `exclude`; `summary` accepts `auto`, `concise`, `detailed`, or null. Legacy `include_reasoning` is accepted as a boolean/null compatibility flag. These controls are stripped before upstream calls until a model/provider route is certified to pass them through.',
    "- `trace` follows the current OpenRouter object contract in `/openapi.json`; the runtime also accepts compact string ids for legacy clients. Known object fields such as `trace_id`, `trace_name`, `span_name`, `generation_name`, `parent_span_id`, and `session_id` are copied into usage metadata; custom trace values are bounded and never forwarded upstream.",
    "- Chat `user` accepts a compact OpenAI/OpenRouter-compatible end-user identifier, capped at 256 characters before any OpenAI-compatible provider forwarding.",
    "- `HTTP-Referer`, `X-Title`, `X-OpenRouter-Title`, and `X-OpenRouter-Categories` are accepted for app attribution; categories follow OpenRouter-style compact lowercase slugs and are capped at two values.",
    "- `provider.only`, `provider.ignore`, `provider.order`, `provider.sort`, OpenRouter-style `provider.max_price` caps for prompt/completion/request/image/audio, `provider.data_collection`, `provider.zdr`, `provider.preferred_min_throughput`, `provider.preferred_max_latency` in seconds, and `provider.enforce_distillable_text` are gateway routing controls; `provider.order` is an explicit custom-provider subset, not just a priority boost. With `allow_fallbacks=false`, only the first compatible ordered provider is tried. Latency/throughput preferences rank providers without preventing fallback. `provider.sort` accepts `price`, `latency`, `throughput`, and `exacto`; public max-price caps follow OpenRouter BigNumber strings. Percentile preference objects with `p50`, `p75`, `p90`, and `p99` are accepted and conservatively normalized until full percentile routing is available.",
    "- `max_tokens` and `max_completion_tokens` are both accepted for chat token limits; `max_tokens` takes precedence when both are supplied.",
    "- Model `supported_parameters` are enforced when `provider.require_parameters` is true, including advanced OpenAI-compatible controls such as `max_completion_tokens`, `stream_options`, `seed`, `logprobs`, and penalties.",
    "- Nullable request controls set to `null` are treated as omitted for `provider.require_parameters` routing preflight, so compatibility serializers do not accidentally remove otherwise valid fallback routes.",
    "- Streaming chat requests automatically set upstream `stream_options.include_usage=true` for OpenAI-compatible providers; gateway extension `usage.include` is accepted as a compatibility no-op.",
    "- Model list/count APIs accept `input_modalities` (`text`, `image`, `file`), `output_modalities`, `category`, and `supported_parameters` filters for OpenRouter-style preflight discovery.",
    '- Chat `modalities` accepts `["text"]`; image/audio output modalities are rejected until provider routes, pricing, and response normalization are certified.',
    "- `/api/v1/models`, `/v1/models`, and root `/models` accept `use_rss=true`; add `use_rss_chat_links=true` to point RSS items at `/chat?model=...`.",
    "- `/api/v1/models/{author}/{slug}/endpoints` supports `provider`, `status`, `zdr`, `byok`, `shared_credits`, and `data_policy` filters plus a derived endpoint summary and recent provider latency/throughput windows for routing preflight.",
    "- `/api/v1/endpoints/zdr` previews endpoints that remain available under a Zero Data Retention policy and reports endpoints filtered out by that policy.",
    "- Public `/providers` and `/status` health surfaces use the latest completed UTC day, matching `/datasets/providers-daily`. `/api/status` exposes the same status summary, provider rows, and incident feed as machine-readable JSON for monitors and external dashboards. `/api/status/rss` exposes the same operational incident feed for RSS readers and status monitors. Provider health is classified as `ready` with no traffic, `degraded` at or above 20% 5xx errors, `slow` at or above 15s average latency, and `healthy` otherwise.",
    "- Provider incidents shown on `/status` can be managed with management keys through the gateway operations API: `GET|POST /api/v1/status/incidents`, `GET|PATCH|DELETE /api/v1/status/incidents/{id}`, and `POST /api/v1/status/incidents/{id}/resolve`. List requests accept `provider`, `severity`, `status=active|resolved`, `limit`, and `offset`; active incidents are ordered before resolved history, `limit` defaults to 50 and is capped at 100, and list responses include `total` plus `has_more` for admin pagination. Incident responses include derived `status=active|resolved`. Incident `provider` must be `gateway` or a configured provider id, and `resolved_at` cannot be earlier than `started_at`, including partial updates that change only one side of the timeline. These routes are intentionally separate from the OpenRouter-compatible runtime surface.",
    "- `/datasets/rankings-daily`, `/datasets/providers-daily`, and `/datasets/apps-daily` expose authenticated daily public-discovery datasets for model, provider, and app/agent rankings. They accept `start_date`/`end_date` UTC windows up to 30 days, optional per-day `limit`, and `format=json|csv|jsonl`. JSON responses include `meta.source`/`meta.citation`; all formats expose `x-dataset-source`, `x-dataset-citation`, `x-dataset-as-of`, and `x-dataset-version` headers. Dataset validation errors use the OpenAI-compatible envelope and set `error.param` to `format`, `limit`, `start_date`, or `end_date` for export-form handling. Dataset quotas are 30 requests/minute per key plus 500 requests/day per account; 429 responses expose `dataset_rate_limit_exceeded` or `dataset_daily_quota_exceeded` with `x-dataset-ratelimit-*` and `x-dataset-daily-*` headers.",
    "- Top-level `cache_control` is accepted as an OpenRouter-style Anthropic prompt-caching routing hint, then stripped before upstream calls.",
    "- Gateway-only and OpenRouter-only request controls are stripped before upstream calls when they are not OpenAI-compatible, including `trace`, `session_id`, `debug`, bounded `image_config`, bounded `route`, `max_tool_calls`, and `stop_server_tools_when`.",
    "- `plugins` follows the OpenRouter array shape at the API boundary. Empty arrays are treated as no-op; non-empty plugin lists fail fast until gateway-side plugin execution is implemented.",
    '- `transforms: ["middle-out"]` is supported as a gateway request transform: it preserves the first message and newest turns before upstream forwarding when message history exceeds `AI_GATEWAY_MIDDLE_OUT_MAX_MESSAGES`.',
    "- Successful non-streaming chat responses include token usage plus `usage.cost`, `usage.cost_micro_usd`, and gateway cost details.",
    "- Usage details include conservative `prompt_tokens_details` and `completion_tokens_details` objects; provider-supplied cache/reasoning fields are preserved when present.",
    "- Successful non-streaming chat responses use the gateway generation id as `id`, expose the same value in `x-generation-id`, return the final selected gateway model in `model`, and preserve upstream values as `provider_response_id` and `upstream_model`.",
    "- `/api/v1/key` and `/v1/key` expose OpenRouter-compatible limit fields including usage windows, `limit`, `limit_remaining`, `rate_limit`, and BYOK usage counters.",
    "- `/api/v1/keys?audit=1` and `/v1/keys?audit=1` expose paginated API key audit events with `total`, `has_more`, `limit`, and `offset`, plus optional `action` and `target_api_key_id` filters for enterprise evidence exports.",
    "- Chat and text-completion routing can use an enabled matching BYOK credential for the selected provider/model, persist the BYOK credential id on the usage event, and expose BYOK state in `/generation`, `/activity`, `x-gateway-byok` headers, and experimental router metadata.",
    "- Chat `metadata.trace_id`, `metadata.trace_name`, `metadata.span_name`, `metadata.generation_name`, `metadata.parent_span_id`, top-level string or object `trace`, body/header `session_id`, and `X-Session-Id` are stored as compact generation observability fields, never as prompt/completion text.",
    "- Chat `metadata` is validated at the gateway boundary: at most 16 string key/value pairs, keys up to 64 characters, and values up to 512 characters.",
    "- Runtime Broadcast currently delivers the metadata-only `gateway.usage` envelope to enabled webhook, OTLP/HTTP, and Datadog HTTP Logs destinations when the workspace Broadcast toggle is on and destination sampling/API-key filters match. Delivery is best-effort and fail-open; privacy mode removes API-key identity. Other destination types remain encrypted control-plane-only records.",
    "- Set `X-OpenRouter-Metadata: enabled` to receive conservative `openrouter_metadata` routing details on successful JSON chat responses, including route trace, fallback attempt statuses, selected endpoint latency, throughput, and uptime hints when available.",
    "- `/api/routing/simulate` is a Better Auth session-protected Dashboard/debug endpoint, not a Bearer API-key runtime endpoint. It accepts `model`, optional `provider`, `response_format`, `stream`, and `tools`, then returns `router.simulation` with `routing_policy`, `strategy`, `summary`, selected route, and candidate routes so operators can explain provider selection before sending production traffic upstream.",
    "",
    "## App Rankings Dataset",
    "",
    "Use a normal gateway API key. The core `category`, `subcategory`, `sort`, `start_date`, `end_date`, `limit`, and `offset` parameters mirror the public OpenRouter App Rankings contract.",
    "",
    "```bash",
    `curl "${baseUrl}/datasets/app-rankings?sort=trending&category=productivity&limit=20" \\`,
    '  -H "Authorization: Bearer sk-agw_..."',
    "```",
    "",
    "Gateway extensions: `format=json|csv|jsonl` selects the response format, `q` performs case-insensitive public app search, and `app_url` performs normalized exact public-app scoping. OpenRouter's public contract only guarantees the JSON response and does not advertise these three parameters.",
    `See [the endpoint map](${baseUrl}/api-reference#endpoint-map) and [OpenAPI](${baseUrl}/openapi.json) for generated request and response schemas.`,
    "",
    "## Current Public API Surface",
    "",
    `- ${baseUrl}/openapi.json`,
    `- ${baseUrl}/openapi.yaml`,
    `- ${baseUrl}/api/v1/chat/completions`,
    `- ${baseUrl}/v1/chat/completions`,
    `- ${baseUrl}/api/v1/completions`,
    `- ${baseUrl}/v1/completions`,
    `- ${baseUrl}/api/v1/models`,
    `- ${baseUrl}/v1/models`,
    `- ${baseUrl}/api/v1/providers`,
    `- ${baseUrl}/v1/providers`,
    `- ${baseUrl}/api/v1/models/count`,
    `- ${baseUrl}/v1/models/count`,
    `- ${baseUrl}/api/v1/models/{author}/{slug}/endpoints`,
    `- ${baseUrl}/v1/models/{author}/{slug}/endpoints`,
    `- ${baseUrl}/api/v1/endpoints/zdr`,
    `- ${baseUrl}/v1/endpoints/zdr`,
    `- ${baseUrl}/api/v1/key`,
    `- ${baseUrl}/v1/key`,
    `- ${baseUrl}/api/v1/keys`,
    `- ${baseUrl}/api/presets`,
    `- ${baseUrl}/v1/keys`,
    `- ${baseUrl}/api/v1/activity`,
    `- ${baseUrl}/v1/activity`,
    `- ${baseUrl}/api/v1/generation`,
    `- ${baseUrl}/v1/generation`,
    `- ${baseUrl}/api/v1/credits`,
    `- ${baseUrl}/v1/credits`,
    `- ${baseUrl}/api/status`,
    `- ${baseUrl}/api/status/rss`,
    `- ${baseUrl}/api/routing/simulate`,
    `- ${baseUrl}/sitemap.xml`,
    `- ${baseUrl}/datasets/rankings-daily`,
    `- ${baseUrl}/datasets/providers-daily`,
    `- ${baseUrl}/datasets/apps-daily`,
    `- ${baseUrl}/datasets/app-rankings`,
    "",
  ].join("\n");
}

function normalizeOrigin(origin: string) {
  return origin.replace(/\/$/, "");
}

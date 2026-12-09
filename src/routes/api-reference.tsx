import { createFileRoute, Link } from '@tanstack/react-router'

import { useI18n } from '#/lib/i18n'
import { ApiReferenceDocument } from '#/components/docs/ApiReferenceDocument'
import { useEffect, useRef } from 'react'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'
import {
  createPlaygroundSearch,
  emptyModelSearch,
} from '#/lib/public-route-search'
import {
  localizeRouteFilterReasonCatalog,
  routeDiagnosticHeaders,
} from '#/lib/routing-policy/route-filter-reasons'
import { routingPresets } from '#/lib/routing-presets'
import { createRoutingPresetProviderPayload } from '#/lib/routing-preset-request'

const defaultApiReferencePlaygroundSearch = createPlaygroundSearch({
  model: 'openai/gpt-4.1-mini',
  providerOnly: 'openai',
})

export const Route = createFileRoute('/api-reference')({
  head: () => ({
    links: [
      {
        href: '/api-reference',
        rel: 'canonical',
      },
      ...createLocaleAlternateLinks('/api-reference'),
      {
        href: '/docs',
        rel: 'related',
        title: 'WheelRouter Docs',
      },
      {
        href: '/openapi.json',
        rel: 'alternate',
        title: 'WheelRouter OpenAPI JSON',
        type: 'application/json',
      },
      {
        href: '/openapi.yaml',
        rel: 'alternate',
        title: 'WheelRouter OpenAPI YAML',
        type: 'application/yaml',
      },
      {
        href: '/llms.txt',
        rel: 'alternate',
        title: 'WheelRouter llms.txt',
        type: 'text/plain',
      },
      {
        href: '/llms-full.txt',
        rel: 'alternate',
        title: 'WheelRouter full LLM instructions',
        type: 'text/plain',
      },
    ],
    meta: [
      {
        title: 'WheelRouter API Reference',
      },
      {
        name: 'description',
        content:
          'OpenAI-compatible API reference for chat completions, model discovery, credits, API keys, datasets, public status, and incident operations.',
      },
      {
        property: 'og:title',
        content: 'WheelRouter API Reference',
      },
      {
        property: 'og:description',
        content:
          'Endpoint contracts, SDK examples, error codes, OpenAPI files, and OpenRouter-style operations for WheelRouter.',
      },
      {
        property: 'og:type',
        content: 'article',
      },
      {
        name: 'twitter:card',
        content: 'summary',
      },
    ],
    scripts: [
      {
        type: 'application/ld+json',
        children: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'TechArticle',
          about: [
            'OpenAI-compatible API',
            'model discovery',
            'credits API',
            'status operations',
          ],
          description:
            'API reference for WheelRouter chat completions, model discovery, credits, API keys, public datasets, status, and incident operations.',
          isPartOf: {
            '@type': 'WebSite',
            name: 'WheelRouter',
          },
          mainEntity: {
            '@type': 'WebAPI',
            documentation: '/api-reference',
            name: 'WheelRouter API',
            url: '/openapi.json',
          },
          name: 'WheelRouter API Reference',
          url: '/api-reference',
        }),
      },
    ],
  }),
  component: ApiReferencePage,
})

type Endpoint = {
  method: string
  path: string
  auth: string
  group: string
  description: string
  requestHeaders?: string
  request?: string
  response: string
}

const endpointGroups = [
  {
    id: 'compat',
    titleKey: 'apiReference.groupCompat',
    bodyKey: 'apiReference.groupCompatBody',
    paths: [
      '/api/v1/models',
      '/api/v1/providers',
      '/api/v1/models/count',
      '/api/v1/chat/completions',
      '/v1/chat/completions',
      '/v1/completions',
    ],
  },
  {
    id: 'management',
    titleKey: 'apiReference.groupManagement',
    bodyKey: 'apiReference.groupManagementBody',
    paths: [
      '/api/v1/key',
      '/api/v1/keys',
      '/api/v1/keys/{id}',
      '/api/v1/auth/keys/code',
      '/api/v1/auth/keys',
      '/api/v1/keys?audit=1',
    ],
  },
  {
    id: 'presets',
    titleKey: 'apiReference.groupPresets',
    bodyKey: 'apiReference.groupPresetsBody',
    paths: [
      '/api/presets',
      '/api/presets?audit=1',
      '/presets/{slug}/chat/completions',
      '/presets/{slug}/messages',
      '/presets/{slug}/responses',
    ],
  },
  {
    id: 'apps',
    titleKey: 'apiReference.groupApps',
    bodyKey: 'apiReference.groupAppsBody',
    paths: ['/api/apps'],
  },
  {
    id: 'operations',
    titleKey: 'apiReference.groupOperations',
    bodyKey: 'apiReference.groupOperationsBody',
    links: [{ labelKey: 'common.status', to: '/status' }],
    paths: [
      '/api/status',
      '/api/status/rss',
      '/api/routing/filter-reasons',
      '/api/routing/simulate',
      '/api/v1/status/incidents',
      '/api/v1/status/incidents/{id}',
      '/api/v1/status/incidents/{id}/resolve',
    ],
  },
  {
    id: 'datasets',
    titleKey: 'apiReference.groupDatasets',
    bodyKey: 'apiReference.groupDatasetsBody',
    links: [{ labelKey: 'common.datasets', to: '/datasets' }],
    paths: [
      '/datasets/rankings-daily',
      '/datasets/providers-daily',
      '/datasets/apps-daily',
    ],
  },
]

// These request fields are part of our OpenRouter-compatible public contract.
// Keep this table close to the examples so docs, playground, and API behavior
// evolve together when routing parameters are added or deprecated.
const chatParameters = [
  {
    name: 'model',
    support: 'GA',
    descriptionKey: 'apiReference.paramModel',
  },
  {
    name: 'models',
    support: 'GA',
    descriptionKey: 'apiReference.paramModels',
  },
  {
    name: 'messages',
    support: 'GA',
    descriptionKey: 'apiReference.paramMessages',
  },
  {
    name: 'stream',
    support: 'GA',
    descriptionKey: 'apiReference.paramStream',
  },
  {
    name: 'tools / tool_choice',
    support: 'Beta',
    descriptionKey: 'apiReference.paramTools',
  },
  {
    name: 'stop / frequency_penalty / presence_penalty / seed',
    support: 'GA',
    descriptionKey: 'apiReference.paramGenerationControls',
  },
  {
    name: 'logprobs / top_logprobs / logit_bias / parallel_tool_calls',
    support: 'Beta',
    descriptionKey: 'apiReference.paramAdvancedControls',
  },
  {
    name: 'response_format',
    support: 'Beta',
    descriptionKey: 'apiReference.paramResponseFormat',
  },
  {
    name: 'provider.only / ignore / order',
    support: 'GA',
    descriptionKey: 'apiReference.paramProviderLists',
  },
  {
    name: 'provider.sort',
    support: 'GA',
    descriptionKey: 'apiReference.paramProviderSort',
  },
  {
    name: 'provider.max_price',
    support: 'GA',
    descriptionKey: 'apiReference.paramProviderMaxPrice',
  },
  {
    name: 'provider.data_collection / zdr',
    support: 'GA',
    descriptionKey: 'apiReference.paramProviderPrivacy',
  },
  {
    name: 'user',
    support: 'Planned',
    descriptionKey: 'apiReference.paramUser',
  },
]

const usageDetailFields = [
  {
    field: 'usage.prompt_tokens_details.cached_tokens',
    descriptionKey: 'apiReference.usageCachedTokens',
  },
  {
    field: 'usage.prompt_tokens_details.cache_write_tokens',
    descriptionKey: 'apiReference.usageCacheWriteTokens',
  },
  {
    field: 'usage.prompt_tokens_details.cache_discount_micro_usd',
    descriptionKey: 'apiReference.usageCacheDiscount',
  },
  {
    field: 'usage.completion_tokens_details.reasoning_tokens',
    descriptionKey: 'apiReference.usageReasoningTokens',
  },
] as const

const sdkExamples = [
  {
    titleKey: 'apiReference.sdkOpenAi',
    body: `import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.AI_GATEWAY_API_KEY,
  baseURL: "http://localhost:3000/v1",
  defaultHeaders: {
    "HTTP-Referer": "https://your-app.example",
    "X-OpenRouter-Title": "Your App"
  }
});

const completion = await client.chat.completions.create({
  model: "auto",
  messages: [{ role: "user", content: "Say hi" }]
});`,
  },
  {
    titleKey: 'apiReference.sdkCurl',
    body: `curl -X POST http://localhost:3000/api/v1/chat/completions \\
  -H "Authorization: Bearer sk-agw_..." \\
  -H "HTTP-Referer: https://your-app.example" \\
  -H "X-OpenRouter-Title: Your App" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "auto",
    "messages": [
      { "role": "user", "content": "Say hi" }
    ]
  }'`,
  },
]

const endpoints: Array<Endpoint> = [
  {
    method: 'GET',
    path: '/api/v1/key or /v1/key',
    auth: 'Bearer sk-agw_...',
    group: 'management',
    description: 'apiReference.endpointKey',
    response: `{
  "object": "key",
  "id": "key_...",
  "name": "Production key",
  "status": "active",
  "disabled": false,
  "expires_at": null,
  "last_used_at": "2026-05-22T10:00:00.000Z",
  "can_manage_keys": true,
  "is_free_tier": true,
  "is_management_key": true,
  "is_provisioning_key": true,
  "limit": 10,
  "limit_remaining": 9.9818,
  "limit_reset": "monthly",
  "include_byok_in_limit": true,
  "include_byok_usage_in_limits": true,
  "byok_usage": 0,
  "byok_usage_daily": 0,
  "byok_usage_weekly": 0,
  "byok_usage_monthly": 0,
  "allowed_models": ["openai/gpt-4.1-mini"],
  "model_count": 1,
  "credits": {
    "balance_micro_usd": 5000000
  },
  "rate_limit": {
    "requests_per_minute": 60,
    "remaining": 59,
    "reset_seconds": 60
  },
  "monthly_budget": {
    "budget_micro_usd": 10000000,
    "reset_interval": "monthly",
    "used_micro_usd": 1200000,
    "remaining_micro_usd": 8800000
  },
  "usage": {
    "daily": {
      "requests": 12,
      "tokens": 4200,
      "costMicroUsd": 3300,
      "errors": 0
    },
    "weekly": {
      "requests": 58,
      "tokens": 21000,
      "costMicroUsd": 18200,
      "errors": 1
    }
  },
  "usage_breakdown": {
    "top_models": [
      {
        "model": "openai/gpt-4.1-mini",
        "requests": 42,
        "tokens": 18000,
        "costMicroUsd": 14400,
        "errors": 0
      }
    ],
    "top_providers": [
      {
        "provider": "openai",
        "requests": 42,
        "tokens": 18000,
        "costMicroUsd": 14400,
        "errors": 0
      }
    ]
  },
  "data": {
    "label": "Production key",
    "usage": 0.0182,
    "usage_daily": 0.0033,
    "usage_weekly": 0.0182,
    "usage_monthly": 0.0182,
    "disabled": false,
    "limit": 10,
    "limit_remaining": 9.9818,
    "limit_reset": "monthly",
    "is_free_tier": true,
    "is_management_key": true,
    "is_provisioning_key": true,
    "include_byok_in_limit": true,
    "include_byok_usage_in_limits": true,
    "byok_usage": 0,
    "byok_usage_daily": 0,
    "byok_usage_weekly": 0,
    "byok_usage_monthly": 0
  }
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/keys?status=active&limit=50&offset=0 or /v1/keys?status=active',
    auth: 'Bearer sk-agw_... with can_manage_keys',
    group: 'management',
    description: 'apiReference.endpointKeysList',
    response: `{
  "object": "list",
  "status_filter": "active",
  "limit": 50,
  "offset": 0,
  "has_more": false,
  "total": 1,
  "data": [
    {
      "id": "key_...",
      "hash": "sha256_...",
      "label": "Customer key",
      "status": "active",
      "disabled": false,
      "expires_at": "2026-12-31T00:00:00.000Z",
      "limit": 10,
      "limit_micro_usd": 10000000,
      "limit_remaining": 9.8,
      "limit_remaining_micro_usd": 9800000,
      "limit_exhausted": false,
      "limit_reset": "monthly",
      "include_byok_in_limit": true
    }
  ]
}`,
  },
  {
    method: 'POST',
    path: '/api/v1/keys or /v1/keys',
    auth: 'Bearer sk-agw_... with can_manage_keys',
    group: 'management',
    description: 'apiReference.endpointKeysCreate',
    request: `{
  "name": "Customer key",
  "allowedModels": "openai/gpt-4.1-mini",
  "requestsPerMinute": 30,
  "monthlyBudgetUsd": 10,
  "budgetResetInterval": "monthly",
  "expires_at": "2026-12-31T00:00:00.000Z",
  "includeByokUsageInLimits": true,
  "canManageKeys": false
}`,
    response: `{
  "data": {
    "id": "key_...",
    "hash": "sha256_...",
    "label": "Customer key",
    "status": "active",
    "expires_at": "2026-12-31T00:00:00.000Z",
    "limit": 10,
    "limit_micro_usd": 10000000,
    "limit_remaining": 10,
    "limit_remaining_micro_usd": 10000000,
    "limit_exhausted": false,
    "limit_reset": "monthly",
    "usage": 0,
    "usage_daily": 0,
    "usage_weekly": 0,
    "usage_monthly": 0,
    "include_byok_in_limit": true,
    "include_byok_usage_in_limits": true,
    "byok_usage": 0,
    "byok_usage_daily": 0,
    "byok_usage_weekly": 0,
    "byok_usage_monthly": 0
  },
  "key": "sk-agw_..."
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/keys/{id} or /v1/keys/{id}',
    auth: 'Bearer sk-agw_... with can_manage_keys',
    group: 'management',
    description: 'apiReference.endpointKeysGet',
    response: `{
  "data": {
    "id": "key_...",
    "hash": "sha256_...",
    "label": "Customer key",
    "status": "active",
    "keyPrefix": "sk-agw_abc12",
    "keyLast4": "x9z0",
    "expires_at": "2026-12-31T00:00:00.000Z",
    "limit": 10,
    "limit_micro_usd": 10000000,
    "limit_remaining": 9.8,
    "limit_remaining_micro_usd": 9800000,
    "limit_exhausted": false,
    "limit_reset": "monthly",
    "usage": 0.2,
    "usage_daily": 0.01,
    "usage_weekly": 0.05,
    "usage_monthly": 0.2,
    "include_byok_in_limit": true,
    "include_byok_usage_in_limits": true,
    "byok_usage": 0,
    "byok_usage_daily": 0,
    "byok_usage_weekly": 0,
    "byok_usage_monthly": 0,
    "allowedModels": "openai/gpt-4.1-mini",
    "requestsPerMinute": 30,
    "monthlyBudgetMicroUsd": 10000000,
    "budgetResetInterval": "monthly",
    "canManageKeys": false,
    "includeByokUsageInLimits": true,
    "createdAt": "2026-05-22T10:00:00.000Z",
    "disabledAt": null,
    "lastUsedAt": null
  }
}`,
  },
  {
    method: 'PATCH',
    path: '/api/v1/keys/{id} or /v1/keys/{id}',
    auth: 'Bearer sk-agw_... with can_manage_keys',
    group: 'management',
    description: 'apiReference.endpointKeysUpdate',
    request: `{
  "limit": 10,
  "limit_reset": "monthly",
  "include_byok_in_limit": true,
  "expires_at": "2026-12-31T00:00:00.000Z",
  "name": "Production key",
  "requestsPerMinute": 30,
  "disabled": false
}`,
    response: `{
  "data": {
    "id": "key_...",
    "hash": "sha256_...",
    "label": "Production key",
    "expires_at": "2026-12-31T00:00:00.000Z",
    "limit": 10,
    "limit_reset": "monthly",
    "include_byok_in_limit": true,
    "requestsPerMinute": 30
  }
}`,
  },
  {
    method: 'DELETE',
    path: '/api/v1/keys/{id} or /v1/keys/{id}',
    auth: 'Bearer sk-agw_... with can_manage_keys',
    group: 'management',
    description: 'apiReference.endpointKeysDelete',
    response: `{
  "ok": true
}`,
  },
  {
    method: 'POST',
    path: '/api/v1/auth/keys/code',
    auth: 'Cookie session',
    group: 'management',
    description: 'apiReference.endpointAuthKeyCode',
    request: `{
  "name": "Connected app key",
  "allowedModels": "openai/gpt-4.1-mini",
  "requestsPerMinute": 30,
  "monthlyBudgetUsd": 10,
  "budgetResetInterval": "monthly",
  "includeByokUsageInLimits": true
}`,
    response: `{
  "data": {
    "code": "agw_code_...",
    "expiresAt": "2026-05-22T10:10:00.000Z"
  }
}`,
  },
  {
    method: 'POST',
    path: '/api/v1/auth/keys',
    auth: 'Authorization code',
    group: 'management',
    description: 'apiReference.endpointAuthKeyExchange',
    request: `{
  "code": "agw_code_..."
}`,
    response: `{
  "data": {
    "id": "key_...",
    "name": "Connected app key",
    "key": "sk-agw_...",
    "keyPrefix": "sk-agw_abc12",
    "keyLast4": "x9z0",
    "requestsPerMinute": 30,
    "monthlyBudgetMicroUsd": 10000000,
    "createdAt": "2026-05-22T10:00:00.000Z"
  }
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/keys?audit=1 or /v1/keys?audit=1',
    auth: 'Bearer sk-agw_... with can_manage_keys',
    group: 'management',
    description: 'apiReference.endpointKeyAudit',
    response: `{
  "object": "list",
  "total": 12,
  "has_more": true,
  "limit": 1,
  "offset": 0,
  "data": [
    {
      "id": "audit_...",
      "action": "create",
      "actorApiKeyId": "key_...",
      "targetApiKeyId": "key_...",
      "metadata": {
        "name": "Customer key",
        "requestsPerMinute": 30,
        "includeByokUsageInLimits": true
      },
      "createdAt": "2026-05-22T10:00:00.000Z"
    }
  ]
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/activity or /v1/activity',
    auth: 'Bearer sk-agw_...',
    group: 'management',
    description: 'apiReference.endpointActivity',
    response: `{
  "object": "list",
  "data": [
    {
      "endpoint": "/api/v1/chat/completions:openai/gpt-4.1-mini",
      "requests": 42,
      "errors": 0,
      "success_rate": 1,
      "prompt_tokens": 18000,
      "completion_tokens": 2400,
      "total_tokens": 20400,
      "cost_micro_usd": 11040,
      "avg_latency_ms": 842,
      "last_seen_at": "2026-05-22T10:00:00.000Z"
    }
  ],
  "has_more": false,
  "limit": 25,
  "page": 1,
  "total": 1
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/cache/analytics or /v1/cache/analytics',
    auth: 'Bearer sk-agw_...',
    group: 'management',
    description: 'apiReference.endpointCacheAnalytics',
    response: `{
  "object": "response_cache.analytics",
  "cache_hits_30d": 12,
  "cache_hit_rate_30d": 0.18,
  "cached_tokens_30d": 42000,
  "cache_write_tokens_30d": 8000,
  "savings_micro_usd_30d": 21000,
  "active_entries": 7
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/generation?id=usage_... or /v1/generation?id=usage_...',
    auth: 'Bearer sk-agw_...',
    group: 'management',
    description: 'apiReference.endpointGeneration',
    response: `{
  "data": {
    "id": "usage_...",
    "model": "openai/gpt-4.1-mini",
    "provider": "openai",
    "provider_name": "openai",
    "status": "success",
    "status_code": 200,
    "created_at": "2026-05-22T10:00:00.000Z",
    "upstream_id": "req_...",
    "upstream_status_code": 200,
    "total_cost": 0.001104,
    "total_cost_micro_usd": 1104,
    "tokens_prompt": 1800,
    "tokens_completion": 240,
    "tokens_total": 2040,
    "native_tokens_prompt": 1800,
    "native_tokens_completion": 240,
    "native_tokens_reasoning": 0,
    "native_tokens_total": 2040,
    "finish_reason": "stop",
    "native_finish_reason": "stop",
    "is_byok": false,
    "usage": 2040,
    "usage_include": true,
    "generation_time": 0.842,
    "latency": 0.842,
    "latency_ms": 842,
    "provider_request_id": "req_...",
    "trace_id": "trace_123",
    "trace_name": "checkout flow",
    "span_name": "chat.completions",
    "generation_name": "checkout answer",
    "parent_span_id": "span_parent",
    "session_id": "sess_123",
    "origin": "https://your-app.example",
    "streamed": false,
    "cancelled": false
  }
}`,
  },
  {
    method: 'GET',
    path: '/api/routing/filter-reasons',
    auth: 'None',
    group: 'operations',
    description: 'apiReference.endpointRoutingFilterReasons',
    response: `{
  "object": "list",
  "data": [
    {
      "code": "max_price_exceeded",
      "label": "Price cap would be exceeded",
      "action": "Raise max_price or choose a cheaper model/provider before retrying the request."
    }
  ]
}`,
  },
  {
    method: 'POST',
    path: '/api/routing/simulate',
    auth: 'Better Auth session cookie',
    group: 'operations',
    description: 'apiReference.endpointRoutingSimulation',
    request: `{
  "model": "openai/gpt-4.1-mini",
  "provider": {
    "only": ["openai"],
    "allow_fallbacks": false,
    "data_collection": "deny",
    "zdr": true
  }
}`,
    response: `{
  "object": "router.simulation",
  "model": "openai/gpt-4.1-mini",
  "route_count": 1,
  "filtered_routes": [],
  "strategy": "direct",
  "summary": "available=1, selected=openai",
  "routing_policy": {
    "allow_fallbacks": false,
    "data_collection": "deny",
    "ignore": [],
    "max_price": null,
    "only": ["openai"],
    "order": [],
    "quantizations": [],
    "require_parameters": false,
    "sort": null,
    "zdr": true
  },
  "selected": {
    "provider": "openai",
    "upstreamModel": "gpt-4.1-mini"
  },
  "routes": [
    {
      "index": 0,
      "latency_ms": 480,
      "provider": "openai",
      "selected": true,
      "throughput_tokens_per_second": 84,
      "upstream_model": "gpt-4.1-mini",
      "uptime_last_30m": 100
    }
  ]
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/credits or /v1/credits',
    auth: 'Bearer sk-agw_... with can_manage_keys',
    group: 'management',
    description: 'apiReference.endpointCredits',
    response: `{
  "data": {
    "total_credits": 25,
    "total_usage": 3.42,
    "balance": 21.58,
    "balance_micro_usd": 21580000,
    "total_credits_micro_usd": 25000000,
    "total_usage_micro_usd": 3420000
  }
}`,
  },
  {
    method: 'GET',
    path: '/api/billing/ledger?type=debit&generation=usage_...&start_date=2026-05-01&end_date=2026-05-31&limit=50&offset=0&format=json',
    auth: 'Better Auth session or Bearer sk-agw_... with can_manage_keys',
    group: 'management',
    description: 'apiReference.endpointBillingLedger',
    response: `{
  "object": "list",
  "data": [
    {
      "id": "ledger_...",
      "usage_event_id": "usage_...",
      "type": "debit",
      "amount": -0.0042,
      "amount_micro_usd": -4200,
      "balance_after": 24.9958,
      "balance_after_micro_usd": 24995800,
      "stripe_invoice_id": "in_...",
      "stripe_receipt_url": "https://pay.stripe.com/receipts/...",
      "receipt_evidence_status": "linked",
      "receipt_support_action": "view_stripe_receipt",
      "receipt_support_action_href": "/api/billing/receipts?limit=1&offset=0&type=all&ledger_id=ledger_...",
      "receipt_support_report_href": "/api/billing/investigation?escalation=all&limit=10&severity=all&support_action=all&receipt_evidence_status=linked&receipt_support_action=view_stripe_receipt&format=markdown",
      "receipt_reconciliation_href": "/api/billing/receipts?limit=50&offset=0&type=all&stripe_invoice_id=in_...",
      "resolve_href": "/api/billing/receipts?limit=1&offset=0&type=all&ledger_id=ledger_...",
      "created_at": "2026-05-31T03:19:37.330Z"
    }
  ],
  "type_filter": "debit",
  "generation_filter": "usage_...",
  "start_date": "2026-05-01T00:00:00.000Z",
  "end_date": "2026-05-31T23:59:59.999Z",
  "auth_type": "management_key",
  "actor_api_key_id": "key_...",
  "account_user_id": "user_...",
  "total": 1,
  "has_more": false,
  "limit": 50,
  "offset": 0,
  "links": {
    "self": "/api/billing/ledger?limit=50&offset=0&type=debit&start_date=2026-05-01T00%3A00%3A00.000Z&end_date=2026-05-31T23%3A59%3A59.999Z&generation=usage_...",
    "csv": "/api/billing/ledger?limit=50&offset=0&type=debit&start_date=2026-05-01T00%3A00%3A00.000Z&end_date=2026-05-31T23%3A59%3A59.999Z&generation=usage_...&format=csv",
    "markdown_report": "/api/billing/investigation?escalation=all&limit=50&severity=all&support_action=all&receipt_evidence_status=all&receipt_support_action=all&format=markdown",
    "export_csv": "/api/billing/export?format=csv&type=debit&start_date=2026-05-01T00%3A00%3A00.000Z&end_date=2026-05-31T23%3A59%3A59.999Z"
  }
}`,
  },
  {
    method: 'GET/PATCH',
    path: '/api/billing/settings',
    auth: 'Better Auth session or Bearer sk-agw_... with can_manage_keys',
    group: 'management',
    description: 'apiReference.endpointBillingSettings',
    response: `{
  "id": "wallet_...",
  "balanceMicroUsd": 21580000,
  "lowBalanceAlertMicroUsd": 3000000,
  "autoTopUpAmountMicroUsd": 25000000,
  "autoTopUpEnabled": true,
  "authType": "management_key",
  "actorApiKeyId": "key_...",
  "accountUserId": "user_..."
}`,
  },
  {
    method: 'GET',
    path: '/api/billing/guardrails',
    auth: 'Better Auth session or Bearer sk-agw_... with can_manage_keys',
    group: 'management',
    description: 'apiReference.endpointBillingGuardrails',
    response: `{
  "object": "billing.guardrails",
  "auth_type": "management_key",
  "actor_api_key_id": "key_...",
  "account_user_id": "user_...",
  "wallet": {
    "balance": 21.58,
    "balance_micro_usd": 21580000,
    "is_low_balance": false,
    "auto_top_up_enabled": true,
    "suggested_top_up_micro_usd": 0,
    "runway_days": 42
  },
  "usage_30d": {
    "requests": 1200,
    "cost_micro_usd": 15420000,
    "daily_burn_micro_usd": 514000
  },
  "keys": {
    "total": 4,
    "limited": 3,
    "unlimited": 1,
    "exhausted_rate_limit": 0,
    "exhausted_budget": 1,
    "wallet_coverage_percent": 86
  },
  "key_limits": [
    {
      "id": "key_...",
      "name": "Production",
      "status": "active",
      "requests_per_minute": 60,
      "requests_remaining_this_minute": 42,
      "monthly_budget_micro_usd": 25000000,
      "monthly_budget_remaining_micro_usd": 9500000,
      "risk_codes": []
    }
  ],
  "key_support_queues": [
    {
      "object": "billing.key_support_queue",
      "action": "review_budget",
      "reason": "budget_exhausted",
      "count": 1,
      "action_href": "/dashboard#api-keys",
      "resolve_href": "/dashboard#api-keys",
      "queue_href": "/api/billing/alerts?code=budget_exhausted&limit=50&offset=0&severity=warning&follow_up=true&support_action=review_budget",
      "csv_href": "/api/billing/alerts?code=budget_exhausted&limit=50&offset=0&severity=warning&follow_up=true&support_action=review_budget&format=csv",
      "report_href": "/api/billing/investigation?escalation=follow_up&limit=10&severity=warning&support_action=review_budget&receipt_evidence_status=all&receipt_support_action=all&format=markdown"
    }
  ],
  "guardrail_rejections_30d": {
    "by_code": {
      "guardrail_zdr_required": 3,
      "guardrail_request_limit_exceeded": 1
    },
    "by_model": [
      {
        "model": "openai/gpt-4o-mini",
        "count": 3,
        "activity_href": "/activity?status=guardrail&q=openai%2Fgpt-4o-mini"
      }
    ],
    "by_provider": [
      {
        "provider": "openai",
        "count": 3,
        "activity_href": "/activity?status=guardrail&q=openai"
      }
    ],
    "recent": [
      {
        "id": "usage_...",
        "code": "guardrail_zdr_required",
        "model": "openai/gpt-4o-mini",
        "provider": "openai",
        "status_code": "403",
        "generation_href": "/api/v1/generation?id=usage_...",
        "activity_href": "/activity?status=guardrail&q=Production",
        "created_at": "2026-06-02T18:47:20.000Z",
        "api_key_name": "Production"
      }
    ],
    "total": 4,
    "window_days": 30
  },
  "findings": [
    {
      "code": "unlimited_active_keys",
      "severity": "warning",
      "message": "One or more active API keys do not have a monthly budget cap."
    }
  ]
}`,
  },
  {
    method: 'GET',
    path: '/api/billing/alerts?severity=warning',
    auth: 'Better Auth session or Bearer sk-agw_... with can_manage_keys',
    group: 'management',
    description: 'apiReference.endpointBillingAlerts',
    response: `{
  "object": "list",
  "auth_type": "management_key",
  "actor_api_key_id": "key_...",
  "account_user_id": "user_...",
  "data": [
    {
      "id": "billing_unlimited_active_keys",
      "type": "billing",
      "code": "unlimited_active_keys",
      "severity": "warning",
      "message": "One or more active API keys do not have a monthly budget cap.",
      "action": "Add monthly budgets to active production keys.",
      "href": "/dashboard",
      "alert_href": "/api/billing/alerts?code=unlimited_active_keys&severity=warning",
      "requires_support_follow_up": true,
      "support_action": "review_budget",
      "support_action_href": "/dashboard#api-keys",
      "resolve_href": "/dashboard#api-keys"
    },
    {
      "id": "billing_key_key_..._budget_exhausted",
      "type": "billing",
      "code": "budget_exhausted",
      "severity": "warning",
      "message": "API key \"Production\" has exhausted its monthly budget.",
      "action": "Increase this key budget or disable traffic for the key.",
      "href": "/dashboard",
      "alert_href": "/api/billing/alerts?code=budget_exhausted&severity=warning&api_key_id=key_...",
      "requires_support_follow_up": true,
      "support_action": "review_budget",
      "support_action_href": "/dashboard#api-keys",
      "resolve_href": "/dashboard#api-keys",
      "api_key_id": "key_...",
      "api_key_name": "Production"
    },
    {
      "id": "billing_guardrail_rejection_usage_...",
      "type": "billing",
      "code": "guardrail_zdr_required",
      "severity": "warning",
      "message": "Runtime guardrail guardrail_zdr_required blocked openai/gpt-4o-mini via openai for API key \"Production\".",
      "action": "Open the rejected generation metadata, then adjust the assigned guardrail or route policy if the block was unexpected.",
      "href": "/api/v1/generation?id=usage_...",
      "alert_href": "/api/billing/alerts?code=guardrail_zdr_required&severity=warning&support_action=review_guardrail_activity",
      "requires_support_follow_up": true,
      "support_action": "review_guardrail_activity",
      "support_action_href": "/api/v1/generation?id=usage_...",
      "resolve_href": "/api/v1/generation?id=usage_...",
      "activity_href": "/activity?status=guardrail&q=Production",
      "generation_href": "/api/v1/generation?id=usage_...",
      "api_key_id": "key_...",
      "api_key_name": "Production",
      "model": "openai/gpt-4o-mini",
      "provider": "openai",
      "status_code": "403",
      "created_at": "2026-06-02T18:47:20.000Z"
    }
  ],
  "generated_at": "2026-05-31T04:20:07.347Z",
  "severity_filter": "warning",
  "total": 1,
  "has_more": false,
  "links": {
    "self": "/api/billing/alerts?code=all&limit=50&offset=0&severity=warning",
    "csv": "/api/billing/alerts?code=all&limit=50&offset=0&severity=warning&format=csv",
    "markdown_report": "/api/billing/investigation?escalation=all&limit=50&severity=warning&support_action=all&receipt_evidence_status=all&receipt_support_action=all&format=markdown"
  }
}`,
  },
  {
    method: 'GET',
    path: '/api/billing/investigation?severity=warning&limit=10',
    auth: 'Better Auth session or Bearer sk-agw_... with can_manage_keys',
    group: 'management',
    description: 'apiReference.endpointBillingInvestigation',
    response: `{
  "object": "billing.investigation",
  "auth_type": "management_key",
  "actor_api_key_id": "key_...",
  "account_user_id": "user_...",
  "alert_severity_filter": "warning",
  "receipt_evidence_status_filter": "ledger_only",
  "receipt_support_action_filter": "review_ledger_receipt",
  "receipt_support_queue": {
    "object": "billing.investigation_receipt_support_queue",
    "selected": true,
    "name": "review_ledger_receipt",
    "receipt_evidence_status": "ledger_only",
    "receipt_support_action": "review_ledger_receipt",
    "requires_support_follow_up": true,
    "suggested_next_action": "review_ledger_receipt",
    "queue_href": "/api/billing/receipts?limit=10&offset=0&type=all&receipt_evidence_status=ledger_only&receipt_support_action=review_ledger_receipt",
    "csv_href": "/api/billing/receipts?limit=10&offset=0&type=all&receipt_evidence_status=ledger_only&receipt_support_action=review_ledger_receipt&format=csv",
    "resolve_href": "/api/billing/receipts?limit=10&offset=0&type=all&receipt_evidence_status=ledger_only&receipt_support_action=review_ledger_receipt",
    "report_href": "/api/billing/investigation?escalation=follow_up&limit=10&severity=all&support_action=all&receipt_evidence_status=ledger_only&receipt_support_action=review_ledger_receipt&format=markdown"
  },
  "paid_usage_support_queue": {
    "object": "billing.investigation_paid_usage_support_queue",
    "selected": false,
    "name": "all_paid_usage_support_queues",
    "support_action": null,
    "reason": null,
    "count": 2,
    "suggested_next_action": "review_paid_usage_support_queues",
    "action_href": "/billing",
    "resolve_href": "/billing",
    "queue_href": "/api/billing/alerts?code=all&follow_up=true&limit=10&offset=0&severity=warning&support_action=all",
    "csv_href": "/api/billing/alerts?code=all&follow_up=true&limit=10&offset=0&severity=warning&support_action=all&format=csv",
    "report_href": "/api/billing/investigation?escalation=follow_up&limit=10&severity=warning&support_action=all&format=markdown"
  },
  "limit": 10,
  "summary": {
    "warning_alerts": 2,
    "recent_ledger_entries": 10,
    "recent_receipts": 3,
    "paid_usage_readiness": {
      "code": "payment_method_missing",
      "tone": "warning",
      "blockers": ["payment_method_missing"],
      "actionHref": "/api/billing/payment-method/setup"
    },
    "key_support_queues": [
      {
        "object": "billing.key_support_queue",
        "action": "review_limit",
        "reason": "rate_limit_exhausted",
        "count": 0,
        "action_href": "/dashboard#api-keys",
        "resolve_href": "/dashboard#api-keys",
        "queue_href": "/api/billing/alerts?code=rate_limit_exhausted&limit=50&offset=0&severity=warning&follow_up=true&support_action=review_limit",
        "csv_href": "/api/billing/alerts?code=rate_limit_exhausted&limit=50&offset=0&severity=warning&follow_up=true&support_action=review_limit&format=csv",
        "report_href": "/api/billing/investigation?escalation=follow_up&limit=10&severity=warning&support_action=review_limit&receipt_evidence_status=all&receipt_support_action=all&format=markdown"
      }
    ],
    "paid_usage_support_queues": [
      {
        "object": "billing.paid_usage_support_queue",
        "action": "configure_stripe",
        "reason": "paid_usage_stripe_checkout_missing",
        "count": 0,
        "action_href": "/billing#top-up-credits",
        "resolve_href": "/billing#top-up-credits",
        "queue_href": "/api/billing/alerts?severity=warning&follow_up=true&support_action=configure_stripe&limit=50&offset=0",
        "csv_href": "/api/billing/alerts?severity=warning&follow_up=true&support_action=configure_stripe&limit=50&offset=0&format=csv",
        "report_href": "/api/billing/investigation?severity=warning&escalation=follow_up&support_action=configure_stripe&limit=10&format=markdown"
      },
      {
        "object": "billing.paid_usage_support_queue",
        "action": "top_up_credits",
        "reason": "paid_usage_stripe_customer_missing",
        "count": 0,
        "action_href": "/billing#top-up-credits",
        "resolve_href": "/billing#top-up-credits",
        "queue_href": "/api/billing/alerts?severity=warning&follow_up=true&support_action=top_up_credits&limit=50&offset=0",
        "csv_href": "/api/billing/alerts?severity=warning&follow_up=true&support_action=top_up_credits&limit=50&offset=0&format=csv",
        "report_href": "/api/billing/investigation?severity=warning&escalation=follow_up&support_action=top_up_credits&limit=10&format=markdown"
      },
      {
        "object": "billing.paid_usage_support_queue",
        "action": "setup_payment_method",
        "reason": "paid_usage_payment_method_missing",
        "count": 2,
        "action_href": "/billing#auto-top-up-ops",
        "resolve_href": "/billing#auto-top-up-ops",
        "queue_href": "/api/billing/alerts?severity=warning&follow_up=true&support_action=setup_payment_method&limit=50&offset=0",
        "csv_href": "/api/billing/alerts?severity=warning&follow_up=true&support_action=setup_payment_method&limit=50&offset=0&format=csv",
        "report_href": "/api/billing/investigation?severity=warning&escalation=follow_up&support_action=setup_payment_method&limit=10&format=markdown"
      }
    ],
    "receipt_evidence": {
      "total": 3,
      "pending_support_action_count": 1,
      "links": {
        "all": "/api/billing/receipts?limit=10&offset=0&type=all&receipt_evidence_status=all&receipt_support_action=all",
        "by_status": {
          "ledger_only": "/api/billing/receipts?limit=10&offset=0&type=all&receipt_evidence_status=ledger_only"
        },
        "by_support_action": {
          "review_ledger_receipt": "/api/billing/receipts?limit=10&offset=0&type=all&receipt_support_action=review_ledger_receipt"
        }
      }
    },
    "receipt_support_queue_manifest": [
      {
        "object": "billing.receipt_support_queue_manifest_entry",
        "name": "all_receipts",
        "receipt_support_action": "all",
        "receipt_evidence_status": "all",
        "queue_href": "/api/billing/receipts?limit=10&offset=0&type=all&receipt_evidence_status=all&receipt_support_action=all",
        "csv_href": "/api/billing/receipts?limit=10&offset=0&type=all&receipt_evidence_status=all&receipt_support_action=all&format=csv",
        "resolve_href": "/api/billing/receipts?limit=10&offset=0&type=all&receipt_evidence_status=all&receipt_support_action=all",
        "report_href": "/api/billing/investigation?escalation=all&limit=10&severity=all&support_action=all&receipt_evidence_status=all&receipt_support_action=all&format=markdown"
      },
      {
        "object": "billing.receipt_support_queue_manifest_entry",
        "name": "receipt_ledger_review_queue",
        "receipt_support_action": "review_ledger_receipt",
        "receipt_evidence_status": "ledger_only",
        "queue_href": "/api/billing/receipts?limit=10&offset=0&type=all&receipt_evidence_status=ledger_only&receipt_support_action=review_ledger_receipt",
        "csv_href": "/api/billing/receipts?limit=10&offset=0&type=all&receipt_evidence_status=ledger_only&receipt_support_action=review_ledger_receipt&format=csv",
        "resolve_href": "/api/billing/receipts?limit=10&offset=0&type=all&receipt_evidence_status=ledger_only&receipt_support_action=review_ledger_receipt",
        "report_href": "/api/billing/investigation?escalation=follow_up&limit=10&severity=all&support_action=all&receipt_evidence_status=ledger_only&receipt_support_action=review_ledger_receipt&format=markdown"
      }
    ],
    "guardrail_rejections_30d": {
      "total": 1,
      "window_days": 30,
      "by_code": {
        "guardrail_zdr_required": 1
      },
      "by_model": [
        {
          "model": "openai/gpt-4o-mini",
          "count": 1,
          "activity_href": "/activity?status=guardrail&q=openai%2Fgpt-4o-mini"
        }
      ],
      "by_provider": [
        {
          "provider": "openai",
          "count": 1,
          "activity_href": "/activity?status=guardrail&q=openai"
        }
      ],
      "recent": [
        {
          "id": "usage_...",
          "code": "guardrail_zdr_required",
          "api_key_id": "key_...",
          "api_key_name": "Production",
          "model": "openai/gpt-4o-mini",
          "provider": "openai",
          "status_code": "403",
          "created_at": "2026-06-02T18:47:20.000Z",
          "generation_href": "/api/v1/generation?id=usage_...",
          "activity_href": "/activity?status=guardrail&q=Production"
        }
      ]
    }
  },
  "links": {
    "ledger": "/api/billing/ledger?type=all&limit=10&offset=0",
    "ledger_csv": "/api/billing/ledger?type=all&limit=10&offset=0&format=csv",
    "receipts": "/api/billing/receipts?limit=10&offset=0",
    "receipt_all_queue": "/api/billing/receipts?limit=10&offset=0&type=all&receipt_evidence_status=all&receipt_support_action=all",
    "paid_usage_all_queue": "/api/billing/alerts?code=all&follow_up=true&limit=50&offset=0&severity=warning&support_action=all",
    "paid_usage_all_queue_csv": "/api/billing/alerts?code=all&follow_up=true&limit=50&offset=0&severity=warning&support_action=all&format=csv",
    "paid_usage_all_queue_report": "/api/billing/investigation?escalation=follow_up&limit=10&severity=warning&support_action=all&format=markdown",
    "alerts": "/api/billing/alerts?severity=warning"
  },
  "next_actions": [
    {
      "code": "guardrail_zdr_required",
      "severity": "warning",
      "action": "Open the rejected generation metadata, then adjust the assigned guardrail or route policy if the block was unexpected.",
      "message": "Runtime guardrail guardrail_zdr_required blocked openai/gpt-4o-mini via openai for API key \"Production\".",
      "href": "/api/v1/generation?id=usage_...",
      "alert_href": "/api/billing/alerts?code=guardrail_zdr_required&severity=warning&support_action=review_guardrail_activity",
      "support_action": "review_guardrail_activity",
      "support_action_href": "/api/v1/generation?id=usage_...",
      "activity_href": "/activity?status=guardrail&q=Production",
      "api_key_name": "Production",
      "created_at": "2026-06-02T18:47:20.000Z",
      "generation_href": "/api/v1/generation?id=usage_...",
      "model": "openai/gpt-4o-mini",
      "provider": "openai",
      "status_code": "403"
    }
  ]
}`,
  },
  {
    method: 'GET',
    path: '/api/billing/export?format=json&type=topup&start_date=2026-05-01&end_date=2026-05-31',
    auth: 'Better Auth session or Bearer sk-agw_... with can_manage_keys',
    group: 'management',
    description: 'apiReference.endpointBillingExport',
    response: `{
  "object": "billing.export",
  "format": "json",
  "auth_type": "management_key",
  "actor_api_key_id": "key_...",
  "account_user_id": "user_...",
  "generated_at": "2026-05-31T05:20:07.724Z",
  "type_filter": "topup",
  "start_date": "2026-05-01T00:00:00.000Z",
  "end_date": "2026-05-31T23:59:59.999Z",
  "total": 1,
  "links": {
    "self": "/api/billing/export?format=json&type=topup&start_date=2026-05-01T00%3A00%3A00.000Z&end_date=2026-05-31T23%3A59%3A59.999Z",
    "csv": "/api/billing/export?format=csv&type=topup&start_date=2026-05-01T00%3A00%3A00.000Z&end_date=2026-05-31T23%3A59%3A59.999Z",
    "json": "/api/billing/export?format=json&type=topup&start_date=2026-05-01T00%3A00%3A00.000Z&end_date=2026-05-31T23%3A59%3A59.999Z",
    "markdown_report": "/api/billing/investigation?escalation=all&limit=50&severity=all&support_action=all&receipt_evidence_status=all&receipt_support_action=all&format=markdown"
  },
  "data": [
    {
      "created_at": "2026-05-31T04:50:07.422Z",
      "id": "abc123...",
      "type": "topup",
      "amount_micro_usd": 25000000,
      "balance_after_micro_usd": 25000000,
      "stripe_invoice_id": "in_...",
      "stripe_receipt_url": "https://pay.stripe.com/receipts/..."
    }
  ]
}`,
  },
  {
    method: 'GET',
    path: '/api/billing/receipts?start_date=2026-05-01&end_date=2026-05-31&limit=50&offset=0',
    auth: 'Better Auth session or Bearer sk-agw_... with can_manage_keys',
    group: 'management',
    description: 'apiReference.endpointBillingReceipts',
    response: `{
  "object": "list",
  "auth_type": "management_key",
  "actor_api_key_id": "key_...",
  "account_user_id": "user_...",
  "start_date": "2026-05-01T00:00:00.000Z",
  "end_date": "2026-05-31T23:59:59.999Z",
  "stripe_invoice_id": null,
  "stripe_payment_intent_id": null,
  "stripe_receipt_url": null,
  "support_queue": {
    "object": "billing.receipt_support_queue",
    "name": "review_ledger_receipt",
    "selected": true,
    "receipt_evidence_status": "ledger_only",
    "receipt_support_action": "review_ledger_receipt",
    "requires_support_follow_up": true,
    "suggested_next_action": "review_ledger_receipt",
    "queue_href": "/api/billing/receipts?limit=50&offset=0&type=all&receipt_evidence_status=ledger_only&receipt_support_action=review_ledger_receipt",
    "csv_href": "/api/billing/receipts?limit=50&offset=0&type=all&receipt_evidence_status=ledger_only&receipt_support_action=review_ledger_receipt&format=csv",
    "resolve_href": "/api/billing/receipts?limit=50&offset=0&type=all&receipt_evidence_status=ledger_only&receipt_support_action=review_ledger_receipt",
    "investigation_href": "/api/billing/investigation?escalation=follow_up&limit=10&severity=all&support_action=all&receipt_evidence_status=ledger_only&receipt_support_action=review_ledger_receipt",
    "report_href": "/api/billing/investigation?escalation=follow_up&limit=10&severity=all&support_action=all&receipt_evidence_status=ledger_only&receipt_support_action=review_ledger_receipt&format=markdown"
  },
  "data": [
    {
      "id": "rcpt_abc123",
      "ledger_id": "abc123...",
      "type": "topup",
      "amount": 25,
      "amount_micro_usd": 25000000,
      "currency": "USD",
      "stripe_invoice_id": "in_...",
      "stripe_receipt_url": "https://pay.stripe.com/receipts/...",
      "receipt_evidence_status": "linked",
      "receipt_support_action": "view_stripe_receipt",
      "receipt_support_action_href": "/api/billing/receipts?limit=1&offset=0&type=all&ledger_id=abc123...",
      "receipt_support_report_href": "/api/billing/investigation?escalation=all&limit=10&severity=all&support_action=all&receipt_evidence_status=linked&receipt_support_action=view_stripe_receipt&format=markdown",
      "resolve_href": "/api/billing/receipts?limit=1&offset=0&type=all&ledger_id=abc123...",
      "created_at": "2026-05-31T04:50:07.422Z"
    }
  ],
  "total": 1,
  "has_more": false,
  "limit": 50,
  "offset": 0,
  "links": {
    "self": "/api/billing/receipts?limit=50&offset=0&type=all&start_date=2026-05-01T00%3A00%3A00.000Z&end_date=2026-05-31T23%3A59%3A59.999Z",
    "csv": "/api/billing/receipts?limit=50&offset=0&type=all&start_date=2026-05-01T00%3A00%3A00.000Z&end_date=2026-05-31T23%3A59%3A59.999Z&format=csv",
    "markdown_report": "/api/billing/investigation?escalation=follow_up&limit=50&severity=all&support_action=all&receipt_evidence_status=ledger_only&receipt_support_action=review_ledger_receipt&format=markdown"
  }
}`,
  },
  {
    method: 'GET',
    path: '/api/presets or /api/presets?audit=1&id={presetId}',
    auth: 'Bearer sk-agw_... with can_manage_keys',
    group: 'presets',
    description: 'apiReference.endpointPresetControlPlane',
    response: `{
  "object": "list",
  "data": [
    {
      "id": "preset_...",
      "slug": "support-agent",
      "status": "active",
      "versionCount": 2
    }
  ]
}`,
  },
  {
    method: 'GET',
    path: '/api/presets/{id}',
    auth: 'Bearer sk-agw_... with can_manage_keys or Dashboard session',
    group: 'presets',
    description: 'apiReference.endpointPresetControlPlaneDetail',
    response: `{
  "object": "preset",
  "data": {
    "id": "preset_...",
    "slug": "support-agent",
    "designatedVersionId": "preset_version_...",
    "versions": [],
    "auditEvents": []
  }
}`,
  },
  {
    method: 'PATCH',
    path: '/api/presets/{id}',
    auth: 'Bearer sk-agw_... with can_manage_keys or Dashboard session',
    group: 'presets',
    description: 'apiReference.endpointPresetControlPlanePathUpdate',
    request: `// Set exactly one field: status or designatedVersionId.
{
  "status": "disabled"
}

{
  "designatedVersionId": "preset_version_..."
}`,
    response: `{
  "id": "preset_...",
  "slug": "support-agent",
  "status": "disabled",
  "versionCount": 2
}`,
  },
  {
    method: 'PATCH',
    path: '/api/presets',
    auth: 'Bearer sk-agw_... with can_manage_keys or Dashboard session',
    group: 'presets',
    description: 'apiReference.endpointPresetControlPlaneUpdate',
    request: `// Set exactly one field after id: status or designatedVersionId.
{
  "id": "preset_...",
  "status": "disabled"
}

{
  "id": "preset_...",
  "designatedVersionId": "preset_version_..."
}`,
    response: `{
  "id": "preset_...",
  "slug": "support-agent",
  "status": "disabled",
  "versionCount": 2
}`,
  },
  {
    method: 'DELETE',
    path: '/api/presets/{id}',
    auth: 'Bearer sk-agw_... with can_manage_keys or Dashboard session',
    group: 'presets',
    description: 'apiReference.endpointPresetControlPlanePathArchive',
    response: `{
  "object": "list",
  "archived_ids": ["preset_..."],
  "not_found_ids": [],
  "data": [
    {
      "id": "preset_...",
      "status": "archived"
    }
  ]
}`,
  },
  {
    method: 'DELETE',
    path: '/api/presets',
    auth: 'Bearer sk-agw_... with can_manage_keys or Dashboard session',
    group: 'presets',
    description: 'apiReference.endpointPresetControlPlaneArchive',
    request: `{
  "ids": ["preset_..."]
}`,
    response: `{
  "object": "list",
  "archived_ids": ["preset_..."],
  "not_found_ids": [],
  "data": [
    {
      "id": "preset_...",
      "status": "archived"
    }
  ]
}`,
  },
  {
    method: 'GET',
    path: '/api/status',
    auth: 'Public',
    group: 'operations',
    description: 'apiReference.endpointStatusJson',
    response: `{
  "object": "status",
  "summary": {
    "avgLatencyMs": 842,
    "completedDayRequests": 42,
    "errorRate": 0,
    "systemStatus": "healthy",
    "totalProviders": 3
  },
  "providers": [
    {
      "provider": "openai",
      "requests": 42,
      "errorRate": 0,
      "avgLatencyMs": 842,
      "lastSeenAt": "2026-05-27T10:00:00.000Z",
      "status": "healthy"
    }
  ],
  "incidents": [],
  "generated_at": "2026-05-27T10:00:00.000Z",
  "links": {
    "self": "http://localhost:3000/api/status",
    "rss": "http://localhost:3000/api/status/rss",
    "status_page": "http://localhost:3000/status"
  },
  "version": "v1"
}`,
  },
  {
    method: 'GET',
    path: '/api/status/rss',
    auth: 'Public',
    group: 'operations',
    description: 'apiReference.endpointStatusRss',
    response: `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
<channel>
<title>WheelRouter Status</title>
<link>http://localhost:3000/status</link>
<description>System status: healthy; tracked providers: 3.</description>
<item>
  <guid isPermaLink="false">status:healthy</guid>
  <title>WheelRouter status: healthy</title>
  <link>http://localhost:3000/status</link>
  <description>All tracked providers are healthy.</description>
</item>
</channel>
</rss>`,
  },
  {
    method: 'GET',
    path: '/api/v1/status/incidents?provider=openai&status=active&limit=25&offset=0',
    auth: 'Bearer sk-agw_... with can_manage_keys',
    group: 'operations',
    description: 'apiReference.endpointStatusIncidentsList',
    response: `{
  "object": "list",
  "data": [
    {
      "id": "incident_...",
      "provider": "openai",
      "severity": "degraded",
      "title": "Elevated upstream errors",
      "body": "OpenAI requests are seeing elevated 5xx responses.",
      "source": "manual",
      "status": "active",
      "started_at": "2026-05-27T10:00:00.000Z",
      "resolved_at": null,
      "created_at": "2026-05-27T10:01:00.000Z",
      "updated_at": "2026-05-27T10:01:00.000Z"
    }
  ],
  "filters": {
    "provider": "openai",
    "severity": null,
    "status": "active"
  },
  "has_more": false,
  "limit": 25,
  "offset": 0,
  "total": 1
}`,
  },
  {
    method: 'POST',
    path: '/api/v1/status/incidents',
    auth: 'Bearer sk-agw_... with can_manage_keys',
    group: 'operations',
    description: 'apiReference.endpointStatusIncidentsCreate',
    request: `{
  "provider": "openai",
  "severity": "degraded",
  "title": "Elevated upstream errors",
  "body": "OpenAI requests are seeing elevated 5xx responses.",
  "started_at": "2026-05-27T10:00:00.000Z",
  "source": "manual"
}`,
    response: `{
  "id": "incident_...",
  "provider": "openai",
  "severity": "degraded",
  "title": "Elevated upstream errors",
  "body": "OpenAI requests are seeing elevated 5xx responses.",
  "source": "manual",
  "status": "active",
  "started_at": "2026-05-27T10:00:00.000Z",
  "resolved_at": null,
  "created_at": "2026-05-27T10:01:00.000Z",
  "updated_at": "2026-05-27T10:01:00.000Z"
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/status/incidents/{id}',
    auth: 'Bearer sk-agw_... with can_manage_keys',
    group: 'operations',
    description: 'apiReference.endpointStatusIncidentsGet',
    response: `{
  "id": "incident_...",
  "provider": "openai",
  "severity": "degraded",
  "title": "Elevated upstream errors",
  "body": "OpenAI requests are seeing elevated 5xx responses.",
  "source": "manual",
  "status": "active",
  "started_at": "2026-05-27T10:00:00.000Z",
  "resolved_at": null,
  "created_at": "2026-05-27T10:01:00.000Z",
  "updated_at": "2026-05-27T10:01:00.000Z"
}`,
  },
  {
    method: 'PATCH',
    path: '/api/v1/status/incidents/{id}',
    auth: 'Bearer sk-agw_... with can_manage_keys',
    group: 'operations',
    description: 'apiReference.endpointStatusIncidentsUpdate',
    request: `{
  "severity": "slow",
  "body": "Latency remains elevated while upstream errors have recovered."
}`,
    response: `{
  "id": "incident_...",
  "provider": "openai",
  "severity": "slow",
  "title": "Elevated upstream errors",
  "body": "Latency remains elevated while upstream errors have recovered.",
  "source": "manual",
  "status": "active",
  "started_at": "2026-05-27T10:00:00.000Z",
  "resolved_at": null,
  "created_at": "2026-05-27T10:01:00.000Z",
  "updated_at": "2026-05-27T10:20:00.000Z"
}`,
  },
  {
    method: 'POST',
    path: '/api/v1/status/incidents/{id}/resolve',
    auth: 'Bearer sk-agw_... with can_manage_keys',
    group: 'operations',
    description: 'apiReference.endpointStatusIncidentsResolve',
    response: `{
  "id": "incident_...",
  "provider": "openai",
  "severity": "slow",
  "title": "Elevated upstream errors",
  "body": "Latency recovered.",
  "source": "manual",
  "status": "resolved",
  "started_at": "2026-05-27T10:00:00.000Z",
  "resolved_at": "2026-05-27T10:30:00.000Z",
  "created_at": "2026-05-27T10:01:00.000Z",
  "updated_at": "2026-05-27T10:30:00.000Z"
}`,
  },
  {
    method: 'DELETE',
    path: '/api/v1/status/incidents/{id}',
    auth: 'Bearer sk-agw_... with can_manage_keys',
    group: 'operations',
    description: 'apiReference.endpointStatusIncidentsDelete',
    response: `{
  "deleted": true,
  "id": "incident_..."
}`,
  },
  {
    method: 'GET',
    path: '/datasets/rankings-daily?start_date=2026-05-01&end_date=2026-05-27&limit=10',
    auth: 'Bearer sk-agw_...',
    group: 'datasets',
    description: 'apiReference.endpointRankingsDaily',
    response: `{
  "data": [
    {
      "date": "2026-05-27",
      "model_permaslug": "openai/gpt-4.1-mini",
      "total_tokens": "128000"
    },
    {
      "date": "2026-05-27",
      "model_permaslug": "other",
      "total_tokens": "0"
    }
  ],
  "meta": {
    "as_of": "2026-05-28T00:00:00.000Z",
    "source": "WheelRouter",
    "citation": "WheelRouter, as of 2026-05-28T00:00:00.000Z",
    "start_date": "2026-05-01",
    "end_date": "2026-05-27",
    "version": "v1"
  }
}`,
  },
  {
    method: 'GET',
    path: '/datasets/providers-daily?start_date=2026-05-01&end_date=2026-05-27&limit=20&format=csv',
    auth: 'Bearer sk-agw_...',
    group: 'datasets',
    description: 'apiReference.endpointProvidersDaily',
    response: `date,provider,requests,errors,total_tokens,avg_latency_ms
2026-05-27,openai,42,0,128000,842

# Metadata is returned in x-dataset-* response headers for CSV/JSONL exports.`,
  },
  {
    method: 'GET',
    path: '/datasets/apps-daily?start_date=2026-05-01&end_date=2026-05-27&limit=50&format=jsonl',
    auth: 'Bearer sk-agw_...',
    group: 'datasets',
    description: 'apiReference.endpointAppsDaily',
    response: `{"date":"2026-05-27","app_url":"https://your-app.example/","app_title":"Your App","app_categories":["coding"],"requests":"42","total_tokens":"128000"}

# Metadata is returned in x-dataset-* response headers for CSV/JSONL exports.`,
  },
  {
    method: 'POST',
    path: '/api/apps',
    auth: 'Cookie session',
    group: 'apps',
    description: 'apiReference.endpointAppsCreate',
    request: `{
  "name": "Production Console",
  "appUrl": "https://your-app.example",
  "title": "Your App",
  "description": "Gateway-compatible app attribution.",
  "isPublic": false
}`,
    response: `{
  "id": "app_...",
  "name": "Production Console",
  "appUrl": "https://your-app.example/",
  "isPublic": false,
  "publicOptInAt": null,
  "verificationStatus": "pending",
  "verificationToken": "agw-app-verify=..."
}`,
  },
  {
    method: 'PATCH',
    path: '/api/apps',
    auth: 'Cookie session',
    group: 'apps',
    description: 'apiReference.endpointAppsVerify',
    request: `{
  "id": "app_..."
}`,
    response: `{
  "id": "app_...",
  "verificationStatus": "verified"
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/models?q=gpt&provider=openai',
    auth: 'Public, optional Bearer sk-agw_...',
    group: 'compat',
    description: 'apiReference.endpointModels',
    response: `{
  "object": "list",
  "data": [
    {
      "id": "openai/gpt-5.6-sol",
      "name": "GPT-5.6 Sol",
      "aliases": ["gpt-5.6", "openai/gpt-5.6", "openai/latest", "~openai/latest", "~openai/gpt-latest", "~openai/gpt-5.6-latest"],
      "object": "model",
      "owned_by": "openai",
      "context_length": 1050000,
      "top_provider": {
        "context_length": 1050000,
        "max_completion_tokens": 16384,
        "is_moderated": false
      },
      "per_request_limits": {
        "prompt_tokens": 1050000,
        "completion_tokens": 16384,
        "total_tokens": 1050000
      },
      "architecture": {
        "input_modalities": ["text", "image"],
        "output_modalities": ["text"],
        "modality": "text+image->text"
      },
      "categories": ["coding", "multimodal", "reasoning", "text"],
      "supported_parameters": ["max_completion_tokens", "parallel_tool_calls", "response_format", "stream", "stream_options", "structured_outputs", "tool_choice", "tools"],
      "pricing": {
        "prompt": "0.000005",
        "completion": "0.00003",
        "long_context": {
          "prompt_token_threshold": 272000,
          "input_per_million_usd": 10,
          "output_per_million_usd": 45
        }
      }
    },
    {
      "id": "gemini/gemini-2.5-flash",
      "name": "Gemini 2.5 Flash",
      "aliases": ["gemini/latest", "~gemini/latest", "~gemini/gemini-latest"],
      "object": "model",
      "owned_by": "google",
      "context_length": 1000000
    }
  ]
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/models or /models?use_rss=true&use_rss_chat_links=true',
    auth: 'Public, optional Bearer sk-agw_...',
    group: 'compat',
    description:
      'OpenRouter-compatible RSS model catalog for readers and crawlers.',
    response: `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
<channel>
<title>WheelRouter Models</title>
<item>
  <guid isPermaLink="false">openai/gpt-4.1-mini</guid>
  <title>GPT-4.1 Mini</title>
  <link>http://localhost:3000/chat?model=openai%2Fgpt-4.1-mini</link>
</item>
</channel>
</rss>`,
  },
  {
    method: 'GET',
    path: '/api/v1/models/count?q=gpt&provider=openai&input_modalities=image&output_modalities=text&category=coding&supported_parameters=max_completion_tokens,tools',
    auth: 'Public, optional Bearer sk-agw_...',
    group: 'compat',
    description: 'apiReference.endpointModelCount',
    response: `{
  "data": {
    "count": 4,
    "total": 11,
    "filtered": true,
    "aliases": 11,
    "providers": 8
  }
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/providers or /v1/providers',
    auth: 'Public, optional Bearer sk-agw_...',
    group: 'compat',
    description: 'apiReference.endpointProviders',
    response: `{
  "data": [
    {
      "slug": "openai",
      "name": "OpenAI",
      "description": "High quality general-purpose models with streaming support.",
      "privacy_policy_url": "https://openai.com/policies/privacy-policy/",
      "terms_of_service_url": "https://openai.com/policies/terms-of-use/",
      "status_page_url": "https://status.openai.com",
      "may_log_prompts": true,
      "may_train_on_data": false,
      "moderated_by_openrouter": false,
      "data_policy": "configurable",
      "regions": ["US"],
      "model_count": 3,
      "features": {
        "streaming": true,
        "tools": true,
        "structuredOutputs": true
      }
    }
  ]
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/models/{author}/{slug}/endpoints?status=available&shared_credits=true',
    auth: 'Public, optional Bearer sk-agw_...',
    group: 'compat',
    description: 'apiReference.endpointModelEndpoints',
    response: `{
  "data": {
    "id": "openai/gpt-4.1-mini",
    "name": "GPT-4.1 Mini",
    "architecture": {
      "input_modalities": ["text", "image"],
      "output_modalities": ["text"],
      "modality": "text+image->text"
    },
    "summary": {
      "total_endpoints": 2,
      "available_endpoints": 2,
      "unavailable_endpoints": 0,
      "zdr_endpoints": 0,
      "byok_endpoints": 0,
      "shared_credit_endpoints": 2,
      "best_latency_p50": null,
      "lowest_input_price_per_million_usd": 0.4,
      "lowest_output_price_per_million_usd": 1.6,
      "data_policies": ["configurable"],
      "providers": ["openai"]
    },
    "endpoints": [
      {
        "id": "openai/gpt-4.1-mini:openai",
        "name": "OpenAI: GPT-4.1 Mini",
        "model_id": "openai/gpt-4.1-mini",
        "model_name": "GPT-4.1 Mini",
        "provider_name": "OpenAI",
        "provider_id": "openai",
        "tag": "openai",
        "upstream_model": "gpt-4.1-mini",
        "context_length": 1047576,
        "max_prompt_tokens": 1047576,
        "max_completion_tokens": 16384,
        "supported_parameters": ["frequency_penalty", "logit_bias", "logprobs", "max_completion_tokens", "max_tokens", "parallel_tool_calls", "presence_penalty", "response_format", "seed", "stop", "stream", "stream_options", "temperature", "tool_choice", "tools", "top_logprobs", "top_p"],
        "uptime_last_30m": null,
        "status": 0,
        "latency_last_30m": {
          "p50": null,
          "p75": null,
          "p90": null,
          "p99": null
        },
        "throughput_last_30m": {
          "p50": null,
          "p75": null,
          "p90": null,
          "p99": null
        },
        "data_policy": "configurable",
        "regions": ["US"],
        "byok": false,
        "shared_credits": true,
        "zero_data_retention": false,
        "pricing": {
          "prompt": "0.0000004",
          "completion": "0.0000016",
          "input_per_million_usd": 0.4,
          "output_per_million_usd": 1.6
        }
      }
    ]
  }
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/endpoints/zdr or /v1/endpoints/zdr',
    auth: 'Bearer sk-agw_...',
    group: 'compat',
    description: 'apiReference.endpointZdrEndpoints',
    response: `{
  "data": []
}`,
  },
  {
    method: 'POST',
    path: '/api/v1/chat/completions or /v1/chat/completions',
    auth: 'Bearer sk-agw_...',
    group: 'compat',
    description: 'apiReference.endpointChat',
    requestHeaders: `HTTP-Referer: https://your-app.example
X-OpenRouter-Title: Your App
X-OpenRouter-Metadata: enabled`,
    request: `{
  "model": "auto",
  "models": ["gemini/latest", "groq/latest", "openai/nitro"],
  "provider": {
    "only": ["gemini", "groq", "openai"],
    "ignore": [],
    "order": ["groq", "gemini", "openai"],
    "sort": {"by": "latency", "partition": "none"},
    "require_parameters": true,
    "data_collection": "allow",
    "zdr": false,
    "preferred_min_throughput": {"p50": 80, "p90": 40},
    "preferred_max_latency": {"p50": 0.6, "p90": 1.2},
    "enforce_distillable_text": false,
    "quantizations": ["fp16", "unknown"],
    "max_price": {
      "prompt": "1",
      "completion": "5"
    },
    "allow_fallbacks": true
  },
  "metadata": {
    "tenant": "acme"
  },
  "trace": "trace_123",
  "session_id": "sess_123",
  "cache_control": {
    "type": "ephemeral",
    "ttl": "5m"
  },
  "prompt_cache_key": "customer-thread-42",
  "transforms": ["middle-out"],
  "modalities": ["text"],
  "messages": [
    { "role": "user", "content": "Say hi" }
  ],
  "response_format": {
    "type": "json_schema",
    "json_schema": {
      "name": "short_answer",
      "strict": true,
      "schema": {
        "type": "object",
        "properties": {
          "answer": { "type": "string" }
        },
        "required": ["answer"],
        "additionalProperties": false
      }
    }
  },
  "max_completion_tokens": 80,
  "stream": false,
  "stream_options": {
    "include_usage": true
  }
}`,
    response: `{
  "id": "usage_...",
  "provider_response_id": "chatcmpl_...",
  "model": "openai/gpt-4.1-mini",
  "upstream_model": "gpt-4.1-mini",
  "object": "chat.completion",
  "choices": [
    {
      "index": 0,
      "message": {
        "role": "assistant",
        "content": "Hi there."
      }
    }
  ],
  "usage": {
    "prompt_tokens": 8,
    "completion_tokens": 4,
    "total_tokens": 12,
    "cost": 0.00001,
    "cost_micro_usd": 10,
    "cost_details": {
      "gateway_cost": 0.00001,
      "gateway_cost_micro_usd": 10,
      "upstream_inference_cost": null
    },
    "prompt_tokens_details": {
      "cached_tokens": 0,
      "cache_write_tokens": 0,
      "cache_discount_micro_usd": 0
    },
    "completion_tokens_details": {
      "reasoning_tokens": 0
    }
  },
  "openrouter_metadata": {
    "generation_id": "usage_...",
    "strategy": "direct",
    "summary": "available=1, selected=openai",
    "routing_policy": {
      "allow_fallbacks": false,
      "data_collection": "deny",
      "ignore": [],
      "max_price": {
        "prompt": "1",
        "completion": "5"
      },
      "only": ["openai"],
      "order": [],
      "quantizations": [],
      "require_parameters": false,
      "sort": "latency",
      "zdr": true
    },
    "attempt": 1,
    "attempts": [
      {
        "provider": "openai",
        "model": "gpt-4.1-mini",
        "reason": "selected",
        "status": 200
      }
    ],
    "filtered_routes": [],
    "endpoints": {
      "available": [
        {
          "provider": "openai",
          "model": "gpt-4.1-mini",
          "route_index": 0,
          "selected": true,
          "latency_ms": 480,
          "throughput_tokens_per_second": 84,
          "uptime_last_30m": 99.5
        },
        {
          "provider": "groq",
          "model": "openai/gpt-oss-120b",
          "route_index": 1,
          "selected": false,
          "latency_ms": null,
          "throughput_tokens_per_second": null,
          "uptime_last_30m": null
        }
      ],
      "total": 2
    }
  }
}`,
  },
  {
    method: 'POST',
    path: '/v1/completions',
    auth: 'Bearer sk-agw_...',
    group: 'compat',
    description: 'apiReference.endpointCompletions',
    requestHeaders: `HTTP-Referer: https://your-app.example
X-OpenRouter-Title: Your App`,
    request: `{
  "model": "openai/gpt-4.1-mini",
  "prompt": "Say hi",
  "max_tokens": 80,
  "temperature": 0.7
}`,
    response: `{
  "id": "chatcmpl_...",
  "object": "text_completion",
  "choices": [
    {
      "index": 0,
      "text": "Hi there.",
      "logprobs": null,
      "finish_reason": "stop"
    }
  ],
  "usage": {
    "prompt_tokens": 8,
    "completion_tokens": 4,
    "total_tokens": 12
  }
}`,
  },
]

const headers = [
  'HTTP-Referer',
  'X-OpenRouter-Title',
  'X-OpenRouter-Categories',
  'X-OpenRouter-Metadata',
  'X-Title',
  'cache-control',
  'x-ratelimit-limit',
  'x-ratelimit-remaining',
  'x-dataset-ratelimit-limit',
  'x-dataset-ratelimit-remaining',
  'x-dataset-ratelimit-reset',
  'x-dataset-daily-limit',
  'x-dataset-daily-remaining',
  'x-dataset-as-of',
  'x-dataset-citation',
  'x-dataset-source',
  'x-dataset-version',
  'x-quota-daily-limit',
  'x-quota-daily-remaining',
  'x-quota-monthly-cost-remaining-micro-usd',
  'x-credits-balance-micro-usd',
  'x-generation-id',
  'x-key-monthly-budget-micro-usd',
  'x-key-monthly-budget-remaining-micro-usd',
  'x-gateway-provider',
  'x-gateway-fallback-used',
  'x-gateway-route-count',
  'x-gateway-route-index',
  'x-gateway-route-trace',
  'x-gateway-upstream-model',
  'x-gateway-model',
  'x-gateway-model-count',
  'x-gateway-model-index',
  'x-gateway-model-trace',
  'x-gateway-streaming',
  'x-accel-buffering',
  'x-upstream-provider',
  'x-upstream-status',
]

const errors = [
  'app_not_found',
  'invalid_app',
  'invalid_api_key',
  'invalid_incident_timeline',
  'disabled_api_key',
  'invalid_json',
  'invalid_body',
  'invalid_provider',
  'invalid_resolved_at',
  'invalid_severity',
  'invalid_source',
  'invalid_started_at',
  'invalid_title',
  'model_not_found',
  'model_not_allowed',
  'rate_limit_exceeded',
  'key_monthly_budget_exceeded',
  'management_permission_required',
  'insufficient_credits',
  'missing_app_id',
  'missing_prompt',
  'unsupported_openrouter_parameter',
  'upstream_error',
  'provider_not_configured',
  'provider_incident_not_found',
]

const errorTypes = [
  'api_error',
  'authentication_error',
  'billing_error',
  'invalid_request_error',
  'permission_error',
  'rate_limit_error',
]

export function ApiReferencePage() {
  const { t } = useI18n()
  const localizedRouteFilterReasons = localizeRouteFilterReasonCatalog(t)

  const appendix = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    function openLinkedAppendix() {
      let id: string
      try { id = decodeURIComponent(window.location.hash.slice(1)) } catch { return }
      const target = document.getElementById(id)
      if (target && appendix.current?.contains(target)) appendix.current.open = true
    }
    openLinkedAppendix()
    window.addEventListener('hashchange', openLinkedAppendix)
    return () => window.removeEventListener('hashchange', openLinkedAppendix)
  }, [])
  return (
    <ApiReferenceDocument>
      <details ref={appendix} className="dq-reference-appendix" id="endpoint-catalogue">
        <summary>{t('apiReference.endpointMap')}</summary>
        <article className="docs-wide" id="endpoint-map">
          <h2>{t('apiReference.endpointMap')}</h2>
          <p className="muted">{t('apiReference.endpointMapBody')}</p>
          <div className="api-endpoint-map">
            {endpointGroups.map((group) => (
              <div key={group.id}>
                <h3>{t(group.titleKey)}</h3>
                <p>{t(group.bodyKey)}</p>
                {group.links ? (
                  <p className="api-group-links">
                    {group.links.map((link) => (
                      <Link
                        className="model-detail-link"
                        key={link.to}
                        to={link.to}
                      >
                        {t(link.labelKey)}
                      </Link>
                    ))}
                  </p>
                ) : null}
                <ul>
                  {group.paths.map((path) => (
                    <li key={`${group.id}-${path}`}>
                      <code>{path}</code>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </article>

        <article className="docs-wide">
          <h2>{t('apiReference.chatParameters')}</h2>
          <p className="muted">{t('apiReference.chatParametersBody')}</p>
          <div className="api-parameter-table">
            <table>
              <thead>
                <tr>
                  <th>{t('apiReference.parameter')}</th>
                  <th>{t('apiReference.support')}</th>
                  <th>{t('apiReference.description')}</th>
                </tr>
              </thead>
              <tbody>
                {chatParameters.map((parameter) => (
                  <tr key={parameter.name}>
                    <td>
                      <code>{parameter.name}</code>
                    </td>
                    <td>{parameter.support}</td>
                    <td>{t(parameter.descriptionKey)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>

        <article className="docs-wide">
          <h2>{t('apiReference.routingPresets')}</h2>
          <p className="muted">{t('apiReference.routingPresetsBody')}</p>
          <div className="api-parameter-table">
            <table>
              <thead>
                <tr>
                  <th>{t('apiReference.preset')}</th>
                  <th>{t('apiReference.policy')}</th>
                  <th>{t('apiReference.request')}</th>
                </tr>
              </thead>
              <tbody>
                {routingPresets.map((preset) => (
                  <tr key={preset.id}>
                    <td>{t(preset.labelKey)}</td>
                    <td>{t(preset.bodyKey)}</td>
                    <td>
                      <code data-contract-marker="createRoutingPresetProviderPayload(preset.search)">
                        {JSON.stringify({
                          provider: createRoutingPresetProviderPayload(
                            preset.search,
                          ),
                        })}
                      </code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>

        <article className="docs-wide">
          <h2>{t('apiReference.presetLifecycle')}</h2>
          <p className="muted">{t('apiReference.presetLifecycleBody')}</p>
          <pre className="code-sample">
            <code>{`{
  "status": "active | disabled | archived",
  "versions": "append-only",
  "designated_version_id": "preset_version_...",
  "audit": ["create", "version.create", "version.designate", "status.update"]
}`}</code>
          </pre>
        </article>

        <article className="docs-wide">
          <h2>{t('apiReference.routingSimulation')}</h2>
          <p className="muted">{t('apiReference.routingSimulationBody')}</p>
          <div className="api-card-grid">
            <div className="api-card">
              <strong>POST /api/routing/simulate</strong>
              <p>{t('apiReference.routingSimulationAuth')}</p>
              <pre className="code-sample compact">
                <code>{`{
  "model": "openai/gpt-4.1-mini",
  "provider": {
    "sort": "latency",
    "only": ["openai"],
    "allow_fallbacks": false,
    "data_collection": "deny",
    "zdr": true
  }
}`}</code>
              </pre>
            </div>
            <div className="api-card">
              <strong>{t('apiReference.response')}</strong>
              <p>{t('apiReference.routingSimulationResponse')}</p>
              <pre className="code-sample compact">
                <code>{`{
  "object": "router.simulation",
  "model": "openai/gpt-4.1-mini",
  "route_count": 1,
  "filtered_routes": [],
  "strategy": "direct",
  "summary": "available=1, selected=openai",
  "routing_policy": {
    "allow_fallbacks": false,
    "data_collection": "deny",
    "ignore": [],
    "max_price": null,
    "only": ["openai"],
    "order": [],
    "quantizations": [],
    "require_parameters": false,
    "sort": "latency",
    "zdr": true
  },
  "routes": [
    {
      "index": 0,
      "latency_ms": null,
      "pricing": {
        "audio_usd": null,
        "exceeded": [],
        "image_usd": null,
        "input_per_million_usd": 0.4,
        "max_price_exceeded": false,
        "output_per_million_usd": 1.6,
        "pricing_available": true,
        "request_usd": null
      },
      "provider": "openai",
      "routing_signals": {
        "latency_ms": null,
        "source": "none",
        "throughput_tokens_per_second": null,
        "uptime_last_30m": null
      },
      "selected": true,
      "throughput_tokens_per_second": null,
      "upstream_model": "gpt-4.1-mini",
      "uptime_last_30m": null
    }
  ],
  "selected": {
    "provider": "openai",
    "upstreamModel": "gpt-4.1-mini"
  },
  "support_diagnostic": {
    "candidate_routes": [
      {
        "health": "health warming up",
        "index": 0,
        "pricing": {
          "exceeded_summary": null,
          "input": "$0.4000/M",
          "max_price_exceeded": false,
          "output": "$1.60/M",
          "pricing_available": true
        },
        "provider": "openai",
        "routing_signals": {
          "latency": null,
          "source": "none",
          "summary": "none",
          "throughput": null,
          "uptime": null
        },
        "selected": true,
        "upstream_model": "gpt-4.1-mini"
      }
    ],
    "cap_failures": [],
    "filtered_routes": [],
    "markdown": "# WheelRouter routing support diagnostic\\nmodel: openai/gpt-4.1-mini\\nselected: openai:gpt-4.1-mini",
    "next_actions": [
      "Use selected_route plus candidate_routes as support evidence.",
      "Compare pricing input/output rates before changing max_price or provider sort.",
      "Use routing_signals.source to explain latency/throughput ranking."
    ],
    "selected_route": {
      "health": "health warming up",
      "pricing": {
        "exceeded_summary": null,
        "input": "$0.4000/M",
        "max_price_exceeded": false,
        "output": "$1.60/M",
        "pricing_available": true
      },
      "provider": "openai",
      "routing_signals": {
        "latency": null,
        "source": "none",
        "summary": "none",
        "throughput": null,
        "uptime": null
      },
      "upstream_model": "gpt-4.1-mini"
    }
  }
}`}</code>
              </pre>
            </div>
          </div>
          <div className="api-parameter-table compact">
            <h3>Diagnostic response headers</h3>
            <table>
              <thead>
                <tr>
                  <th>Header</th>
                  <th>Use</th>
                </tr>
              </thead>
              <tbody>
                {routeDiagnosticHeaders.map((header) => (
                  <tr key={header.name}>
                    <td>
                      <code>{header.name}</code>
                    </td>
                    <td>{header.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="api-parameter-table compact">
            <h3>{t('apiReference.routingReasons')}</h3>
            <table>
              <thead>
                <tr>
                  <th>{t('apiReference.routingReasonCode')}</th>
                  <th>{t('apiReference.routingReasonMeaning')}</th>
                  <th>{t('apiReference.routingReasonAction')}</th>
                </tr>
              </thead>
              <tbody>
                {localizedRouteFilterReasons.map((reason) => (
                  <tr key={reason.code}>
                    <td>
                      <code>{reason.code}</code>
                    </td>
                    <td>{reason.label}</td>
                    <td>{reason.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>

        <article className="docs-wide">
          <h2>{t('apiReference.sdkExamples')}</h2>
          <p className="muted">{t('apiReference.sdkExamplesBody')}</p>
          <div className="api-sdk-grid">
            {sdkExamples.map((example) => (
              <div key={example.titleKey}>
                <h3>{t(example.titleKey)}</h3>
                <pre className="code-sample">
                  <code>{example.body}</code>
                </pre>
              </div>
            ))}
          </div>
        </article>

        <article className="docs-wide">
          <h2>{t('apiReference.usageDetails')}</h2>
          <p className="muted">{t('apiReference.usageDetailsBody')}</p>
          <div className="api-parameter-table">
            <table>
              <thead>
                <tr>
                  <th>{t('apiReference.field')}</th>
                  <th>{t('apiReference.description')}</th>
                </tr>
              </thead>
              <tbody>
                {usageDetailFields.map((field) => (
                  <tr key={field.field}>
                    <td>
                      <code>{field.field}</code>
                    </td>
                    <td>{t(field.descriptionKey)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>

        {endpoints.map((endpoint) => (
          <article
            className="api-reference-endpoint"
            key={`${endpoint.method}-${endpoint.path}`}
          >
            <div className="endpoint-heading">
              <span>{endpoint.method}</span>
              <code>{endpoint.path}</code>
            </div>
            <p className="muted">{t(endpoint.description)}</p>
            <dl>
              <div>
                <dt>{t('apiReference.auth')}</dt>
                <dd>{endpoint.auth}</dd>
              </div>
            </dl>
            {(endpoint as { requestHeaders?: string }).requestHeaders ? (
              <>
                <h3>Headers</h3>
                <pre className="code-sample">
                  <code>
                    {(endpoint as { requestHeaders?: string }).requestHeaders}
                  </code>
                </pre>
              </>
            ) : null}
            {endpoint.request ? (
              <>
                <h3>{t('apiReference.request')}</h3>
                <pre className="code-sample">
                  <code>{endpoint.request}</code>
                </pre>
              </>
            ) : null}
            <h3>{t('apiReference.response')}</h3>
            <pre className="code-sample">
              <code>{endpoint.response}</code>
            </pre>
          </article>
        ))}

        <article>
          <h2>{t('apiReference.headers')}</h2>
          <ul>
            {headers.map((header) => (
              <li key={header}>
                <code>{header}</code>
              </li>
            ))}
          </ul>
        </article>

        <article>
          <h2>{t('apiReference.errors')}</h2>
          <p className="muted">{t('apiReference.errorTypesBody')}</p>
          <div className="api-parameter-table compact">
            <table>
              <thead>
                <tr>
                  <th>{t('apiReference.errorType')}</th>
                  <th>{t('apiReference.description')}</th>
                </tr>
              </thead>
              <tbody>
                {errorTypes.map((errorType) => (
                  <tr key={errorType}>
                    <td>
                      <code>{errorType}</code>
                    </td>
                    <td>{t(`apiReference.errorType.${errorType}`)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul>
            {errors.map((error) => (
              <li key={error}>
                <code>{error}</code>
              </li>
            ))}
          </ul>
        </article>
      </details>
      <section aria-label={t('apiReference.integrationLabel')}>
        <h2>{t('apiReference.integrationLabel')}</h2>
        <ul>{apiIntegrationPath(t).map(step => <li key={step.to}>{renderApiIntegrationLink(step)}</li>)}</ul>
        <h3>{t('apiReference.productionChecklistTitle')}</h3>
        <ul>{apiProductionChecklist(t).map(item => <li key={item.title}>{renderApiProductionChecklistLink(item)} — {item.body}</li>)}</ul>
      </section>
    </ApiReferenceDocument>
  )
}

type ApiIntegrationStep = ReturnType<typeof apiIntegrationPath>[number]
type ApiProductionChecklistItem = ReturnType<
  typeof apiProductionChecklist
>[number]

function renderApiIntegrationLink(step: ApiIntegrationStep) {
  if (step.to === '/models') {
    return (
      <Link
        className="button-link secondary"
        search={emptyModelSearch}
        to="/models"
      >
        {step.action}
      </Link>
    )
  }

  if (step.to === '/playground') {
    return (
      <Link
        className="button-link secondary"
        search={defaultApiReferencePlaygroundSearch}
        to="/playground"
      >
        {step.action}
      </Link>
    )
  }

  return (
    <Link className="button-link secondary" to={step.to}>
      {step.action}
    </Link>
  )
}

function renderApiProductionChecklistLink(item: ApiProductionChecklistItem) {
  if (item.to === '/models') {
    return (
      <Link
        className="model-detail-link"
        search={emptyModelSearch}
        to="/models"
      >
        {item.action}
      </Link>
    )
  }

  if (item.to === '/playground') {
    return (
      <Link
        className="model-detail-link"
        search={defaultApiReferencePlaygroundSearch}
        to="/playground"
      >
        {item.action}
      </Link>
    )
  }

  if ('href' in item) {
    return (
      <a className="model-detail-link" href={item.href}>
        {item.action}
      </a>
    )
  }

  return (
    <Link className="model-detail-link" to={item.to}>
      {item.action}
    </Link>
  )
}

function apiIntegrationPath(t: (key: string) => string) {
  // Keep the reference page actionable: OpenRouter-like developers usually
  // move from endpoint semantics to model choice, a live request, SDK code, and
  // finally production monitoring.
  return [
    {
      action: t('common.models'),
      body: t('apiReference.integrationModelsBody'),
      title: t('apiReference.integrationModels'),
      to: '/models',
    },
    {
      action: t('common.playground'),
      body: t('apiReference.integrationPlaygroundBody'),
      title: t('apiReference.integrationPlayground'),
      to: '/playground',
    },
    {
      action: t('common.sdk'),
      body: t('apiReference.integrationSdkBody'),
      title: t('apiReference.integrationSdk'),
      to: '/sdk',
    },
    {
      action: t('common.status'),
      body: t('apiReference.integrationStatusBody'),
      title: t('apiReference.integrationStatus'),
      to: '/status',
    },
  ] as const
}

function apiProductionChecklist(t: (key: string) => string) {
  // API Reference should not be a passive endpoint dump. These links turn the
  // contract into an operational launch path that developers can verify before
  // sending production traffic.
  return [
    {
      action: t('common.models'),
      body: t('apiReference.productionChecklistModelsBody'),
      title: t('apiReference.productionChecklistModels'),
      to: '/models',
    },
    {
      action: t('common.playground'),
      body: t('apiReference.productionChecklistPlaygroundBody'),
      title: t('apiReference.productionChecklistPlayground'),
      to: '/playground',
    },
    {
      action: t('common.status'),
      body: t('apiReference.productionChecklistStatusBody'),
      title: t('apiReference.productionChecklistStatus'),
      to: '/status',
    },
    {
      action: 'OpenAPI',
      body: t('apiReference.productionChecklistContractBody'),
      href: '/openapi.json',
      title: t('apiReference.productionChecklistContract'),
      to: '/api-reference',
    },
  ] as const
}

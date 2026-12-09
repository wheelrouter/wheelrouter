# New API Architecture Review

Reference source: `QuantumNous/new-api`, reviewed from the local
`new-api-main.zip` snapshot on 2026-05-24.

This file records architecture ideas worth translating into AI Gateway. It is
not a code port. The referenced project is primarily a Go gateway, while AI
Gateway remains a TanStack Start, TypeScript, Drizzle, and PostgreSQL product.

## What To Borrow

- Provider/channel separation: keep model routing, provider credentials,
  provider health, and request adapters as separate layers.
- Relay adaptor registry: each provider should expose a small adapter contract,
  while the gateway owns OpenAI-compatible request/response normalization.
- Channel health policy: provider status, retry behavior, automatic disable,
  error thresholds, and health scores should be data-driven rather than hardcoded.
- Priority and weight routing: routing should eventually support ordered,
  weighted, group-based, and policy-based provider selection.
- Multi-key rotation: shared provider credentials should support disabled keys,
  random or round-robin selection, and safe failover.
- Billing policy layer: model price, provider cost, group/customer price rules,
  cache pricing, and multimodal pricing should be isolated from adapters.
- Middleware pipeline: request id, auth, rate limit, model rate limit, stats,
  performance metrics, and abuse controls should run before provider execution.
- Model and pricing sync: provider model lists and pricing metadata should be
  refreshed through jobs, then reviewed before public catalog updates.
- Operations dashboards: admin/provider views should make health, balance,
  error rate, latency, and billing anomalies visible.

## What Not To Copy

- Do not copy Go/Gin/Gorm implementation details into this repository.
- Do not couple AI Gateway to another project's schema, naming, or UI structure.
- Do not import license-bound code. Rebuild behavior from product requirements
  and our own TypeScript abstractions.
- Do not make the provider adapter layer responsible for billing, auth, or
  request policy. Those belong in platform-owned services.

## Translation Into Our Architecture

```text
API request
  -> Auth and API key policy
  -> Budget, quota, and rate-limit policy
  -> Provider capability policy
  -> Routing policy and channel selection
  -> Provider adapter
  -> Usage, cost, ledger, metrics, and audit records
```

Immediate implementation direction:

- Keep provider capability checks in `src/lib/ai/provider-capability-policy.ts`.
- Keep provider channel selection rules in `src/lib/ai/provider-channel-policy.ts`.
- Add a future `provider_channels` table for shared provider credentials,
  health, priority, weight, region, data policy, and failure state.
- Keep price calculation outside provider adapters so invoices, credits, and
  margin reports are consistent.
- Add compatibility tests per adapter before enabling advanced features such as
  tool calls, structured outputs, image/audio, and response caching.

# OpenRouter Public Source Review

Reviewed source: the public `OpenRouterTeam` GitHub organization on 2026-05-24.

This is an architecture reference, not a code-copying plan. OpenRouter's public
repositories expose SDKs, provider packages, examples, docs tooling, tool-call
checks, evaluations, and ecosystem demos. They do not appear to expose the full
private production gateway backend.

## Why There Are Many Modules

- SDK distribution: a standalone TypeScript SDK lets app developers integrate
  without depending on the web app codebase.
- Framework adapters: the Vercel AI SDK provider is its own package because it
  must follow Vercel AI SDK contracts and release cadence.
- Examples and cookbooks: examples are separate from core code so they can stay
  small, runnable, and language/framework-specific.
- Docs and support surfaces: public docs, issues, examples, and workflows are
  part of the developer platform, not just marketing.
- Compatibility tests: separate tool-call checks and eval/benchmark repos show
  that provider compatibility needs repeatable verification outside the UI.
- Ecosystem experiments: agent demos, open-source integrations, and research
  projects help distribution without bloating the gateway core.

## What To Borrow

- Keep the gateway core small and strict: auth, billing, provider routing,
  compatibility, and usage accounting.
- Split SDK and framework adapters only when the internal API stabilizes.
- Maintain examples as tested assets, not random snippets.
- Treat compatibility tests as first-class product infrastructure.
- Document provider routing and advanced options as API contracts.
- Keep public docs, examples, and SDK releases versioned separately from
  operational backend internals.

## What Not To Borrow Yet

- Do not split into many repositories before the API and database contracts are
  stable.
- Do not create SDK packages before the OpenAI-compatible API is covered by
  tests and a generated spec.
- Do not mirror repo names, file layout, or implementation details.
- Do not move core billing/routing/auth code out of the app prematurely.

## Recommended Module Boundaries For AI Gateway

Start as one repository with clear internal modules:

- `gateway-core`: OpenAI-compatible request/response, errors, model registry.
- `provider-adapters`: OpenAI, Anthropic, Gemini, Groq, Mistral, DeepSeek,
  xAI, Together, and custom OpenAI-compatible adapters.
- `routing-policy`: provider options, channel selection, health scoring,
  fallback, ZDR, data collection, quantization, and capability filters.
- `billing-ledger`: credits, Stripe, invoices, receipts, margin accounting.
- `identity-access`: Better Auth, social login, sessions, API key policy.
- `observability`: usage events, request traces, provider health, status.
- `public-platform`: homepage, docs, models, pricing, rankings, examples.
- `developer-experience`: examples, smoke scripts, OpenAPI, future SDKs.

Only extract external packages later:

- `@ai-gateway/sdk` after OpenAPI and compatibility tests are stable.
- `@ai-gateway/ai-sdk-provider` after streaming, tools, structured outputs, and
  provider options are stable.
- Example repositories after the examples are release-gated and tested.

## Refactor Rule

Prefer internal module boundaries now, package boundaries later. A module should
be extracted only when it has a stable public contract, independent release
cadence, and tests that can run without the full web app.

import { createFileRoute, Link } from '@tanstack/react-router'

import { createLocaleAlternateLinks } from '#/lib/locale-discovery'

export const Route = createFileRoute('/roadmap')({
  head: () => ({
    links: [
      { href: '/roadmap', rel: 'canonical' },
      ...createLocaleAlternateLinks('/roadmap'),
      { href: '/announcements', rel: 'related' },
      { href: '/docs', rel: 'help' },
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
    ],
    meta: [
      { title: 'WheelRouter Roadmap' },
      {
        name: 'description',
        content:
          'Commercial roadmap for building an OpenRouter-style AI gateway with model discovery, routing, billing, localization, teams, and data policy controls.',
      },
      { property: 'og:title', content: 'WheelRouter Roadmap' },
      {
        property: 'og:description',
        content:
          'Follow the version plan for WheelRouter as it moves from MVP to a commercial OpenRouter-style model gateway.',
      },
      { property: 'og:type', content: 'website' },
      { name: 'twitter:card', content: 'summary' },
    ],
    scripts: [
      {
        type: 'application/ld+json',
        children: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'WheelRouter Roadmap',
          url: '/roadmap',
          description:
            'Commercial roadmap for building an OpenRouter-style AI gateway with model discovery, routing, billing, localization, teams, and data policy controls.',
          isPartOf: {
            '@type': 'WebSite',
            name: 'WheelRouter',
          },
          // The roadmap is intentionally data-driven so every public milestone
          // has one source of truth for the rendered page and crawler metadata.
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: releases.length,
            itemListElement: releases.map((release, index) => ({
              '@type': 'ListItem',
              position: index + 1,
              name: release.name,
              description: release.goal,
            })),
          },
        }),
      },
    ],
  }),
  component: RoadmapPage,
})

const releases = [
  {
    name: 'v0.1 Local MVP',
    status: 'Done',
    goal: 'Prove the gateway chain works end to end.',
    items: [
      'Better Auth, API keys, PostgreSQL, usage logging',
      'OpenAI-compatible models and chat completions',
      'OpenAI and Anthropic provider adapters',
      'Credits wallet, Stripe top-up, quota, per-key rate limits',
    ],
  },
  {
    name: 'v0.2 Private Alpha',
    status: 'Done',
    goal: 'Make the product reliable enough for invited users.',
    items: [
      'Streaming chat completions and provider fallback',
      'Per-key model allowlists and provider health analytics',
      'Usage CSV, billing history, status, and rankings',
      'Production env template, Railway guide, and Stripe webhook guide',
    ],
  },
  {
    name: 'v0.3 Public Beta Foundation',
    status: 'Done',
    goal: 'Make the public product understandable and self-serve.',
    items: [
      'Examples, provider catalog, pricing, and API reference',
      'Model search, comparison, detail pages, and provider badges',
      'English and Simplified Chinese language switcher',
      'Hosted smoke checks and release gates',
    ],
  },
  {
    name: 'v0.4 API Key Controls',
    status: 'Done',
    goal: 'Match OpenRouter-style key operations and spend controls.',
    items: [
      'Current-key introspection and management API endpoints',
      'OpenRouter-compatible key limits envelope for label, usage windows, limit, and BYOK usage fields',
      'RESTful single-key read and revoke endpoints for provisioning workflows',
      'OpenRouter-compatible expires_at support for key creation, updates, responses, and authentication rejection',
      'Connected-app authorization code exchange for constrained API key creation',
      'Per-key budget, RPM, reset window, allowlist, and disabled state',
      'Audit events, activity summaries, and generation lookup for API key operations',
      'Dashboard controls for key policies and limits',
    ],
  },
  {
    name: 'v0.5 Routing Engine',
    status: 'Done',
    goal: 'Move from simple fallback to configurable provider routing.',
    items: [
      'Provider order, only, ignore, allow_fallbacks, and max_price',
      'Price sorting, capability filtering, trace headers, and aliases',
      'Multi-model fallback list support',
      'Authenticated router simulator in Dashboard',
    ],
  },
  {
    name: 'v0.6 Provider Network & BYOK',
    status: 'Current',
    goal: 'Expand providers and let users bring provider keys.',
    items: [
      'Encrypted BYOK credential vault and provider credential CRUD',
      'Gemini, Mistral, DeepSeek, xAI, Together, Groq catalog/routes started',
      'Docs/examples/API reference for multi-provider routing',
      'Next: BYOK route filters, usage split, and shared-credit fallback',
    ],
  },
  {
    name: 'v0.7 Playground & First Run',
    status: 'Current',
    goal: 'Let users try models and copy working code before reading docs.',
    items: [
      'Browser chat playground with model picker, streaming output, and stop generation',
      'Max token and temperature controls for first-run testing',
      'Copy-as-curl, Python, and JavaScript snippets from playground state',
      'Shareable non-sensitive Playground state for model, routing, price, token, temperature, and streaming controls',
      'Copy share link for Playground without exposing API keys, prompts, or attribution headers',
      'Dashboard first-run panel: create key, test call, copy SDK snippet',
    ],
  },
  {
    name: 'v0.8 Billing & Revenue Ops',
    status: 'Current',
    goal: 'Make production money movement and account controls solid.',
    items: [
      'Stripe production Checkout and webhook verification',
      'Credit purchases, grants, refunds, receipt center, and invoice history',
      'OpenRouter-style credits API for lifetime credits, usage, and current balance',
      'OpenRouter-style ZDR endpoint preview for enterprise privacy planning',
      'Low-balance warnings, spend runway insights, and wallet controls started',
      'Margin tracking by model and provider',
    ],
  },
  {
    name: 'v0.9 Global Identity & Localization',
    status: 'Planned',
    goal: 'Make onboarding work for global individual users and teams.',
    items: [
      'Browser-language detection, URL locale override, and persistent user language',
      'Google, WeChat, and Slack one-click sign-in with account linking',
      'Localized auth, docs, dashboard, pricing, and transactional emails',
      'Locale-aware SEO, hreflang, currencies, tax display, and regional compliance notes',
    ],
  },
  {
    name: 'v0.10 API Compatibility',
    status: 'Current',
    goal: 'Add higher-level API affordances across providers.',
    items: [
      'Tool/function calling pass-through for compatible providers',
      'Structured output and JSON schema normalization',
      'OpenRouter-compatible model catalog alias on /api/v1/models',
      'OpenRouter-style model architecture, modality, supported-parameter, and per-token pricing metadata',
      'Legacy text completions compatibility on /v1/completions and /api/v1/completions',
      'OpenRouter-compatible model count preflight on /api/v1/models/count and /v1/models/count',
      'Model catalog search and provider filtering shared by list and count endpoints',
      'OpenRouter-style provider discovery API with policy links, regions, model counts, and capability hints',
      'Reusable presets for model, routing, budget, logging, and transforms',
      'OpenRouter-compatible preset creation endpoints for chat completions, Messages, and Responses request bodies',
      'Preset creation stores reusable system/instruction text while excluding user messages and one-off inputs',
      'Preset lifecycle now supports active, disabled, and archived states with append-only versions and rollback',
      'Preset create, version, status, and rollback actions now write dashboard-visible audit events',
      'Preset endpoints are covered by OpenAPI parity, release gate, and smoke checks',
      'Management-key control plane now covers BYOK, Presets, Workspaces, Guardrails, and Observability Destinations',
      'Release gate smoke now verifies Workspaces lifecycle/member operations, Guardrails assignments, Observability Destination masking, and stable control-plane error envelopes',
      'Provider compatibility message transforms',
    ],
  },
  {
    name: 'v0.11 Routing Intelligence',
    status: 'Planned',
    goal: 'Use live health data for better route decisions.',
    items: [
      'Response caching controls and cache analytics',
      'Latency and throughput scoring from provider health data',
      'Sort by latency and throughput in addition to price',
      'Policy-aware route selection and detailed fallback reasons',
    ],
  },
  {
    name: 'v0.12 Apps & Rankings',
    status: 'Current',
    goal: 'Build OpenRouter-like discovery loops.',
    items: [
      'App attribution headers, public app pages, app verification, and app rankings started',
      'Rankings for models, providers, tools, images, audio, apps, and traffic share started',
      'Shareable URL filters for models, providers, rankings, compare, and apps',
      'SEO-friendly public model, provider, ranking, compare, app, docs, API reference, and status pages',
      'Sitemap, robots, llms docs discovery, dataset/API alternates, and structured-data contract checks',
      'Chat, model catalog, model detail, compare, and pricing pages hand off selected models directly into Playground',
      'Docs, API Reference, SDK, Examples, Datasets, Status, Chat, and Playground form a linked developer discovery network',
      'Model detail pages expose provider endpoint summaries, route comparison tables, privacy/billing badges, and API preflight links',
      'Playground now exposes fallback, data-collection, and ZDR routing policy controls in safe share links and copied SDK snippets',
      'Model endpoint rows now hand provider-specific routes into Playground with provider-only constraints',
      'Examples, Compare, and Pricing now preserve provider intent when handing model choices into Playground',
      'Model catalog, Rankings, and App detail pages now preserve provider intent in Playground handoff links',
      'Chat, SDK, and API Reference developer paths now open Playground with provider-aware starter requests',
      'Public Playground handoff links now use a shared helper that allowlists non-sensitive routing fields',
      'Playground chat now keeps the latest message in view during normal and streaming responses',
      'Routing presets for balanced, cheapest, fastest, and privacy policies now drive Playground and example handoffs',
      'Docs and API Reference now publish the same routing presets with request-shape examples',
      'Routing preset examples now use a shared converter for OpenRouter-compatible provider request payloads',
      'Playground requests and copied SDK snippets now use the same provider-payload converter',
      'Playground can copy the exact non-secret JSON request body for replay in external API clients',
      'Playground shows a collapsible non-secret request body preview next to routing controls',
      'Playground request previews include redacted Authorization and attribution headers',
      'Playground can copy redacted request headers separately for local replay',
      'Playground copy actions show accessible success and failure notices',
      'Playground request summaries expose copyable base URL and chat endpoint values',
      'Playground request summaries expose a copyable selected model id',
      'Playground can copy the OpenRouter-compatible provider routing object separately',
      'Playground curl snippets shell-escape JSON bodies that contain single quotes',
      'Playground streaming curl snippets include -N to avoid terminal buffering',
      'Playground curl snippets shell-quote headers as full arguments',
      'Playground request preview copy controls use descriptive labels and accurate naming',
      'Playground separates chat reset from request-settings reset',
      'Playground can copy a safe .env snippet for local SDK setup',
      'Playground JavaScript and Python snippets safely quote base URL and attribution values',
      'Playground request summaries include max tokens, temperature, and streaming state',
      'Playground request summaries expose input and output price caps',
      'Playground can copy a redacted SDK config JSON with base URL and attribution headers',
      'Playground can copy a dependency-free fetch snippet with streaming-reader handling',
      'Playground streaming fetch snippets flush decoded stream output correctly',
      'Playground streaming fetch snippets choose Node or browser output at runtime',
      'Playground usage output shows prompt, completion, and total token counts',
      'Playground can copy the last response usage JSON for billing/debug checks',
      'Playground estimates last-run cost from usage and selected model prices',
      'Playground copied usage JSON includes model id, estimated cost, and pricing inputs',
      'Playground can copy a redacted debug report for support and billing investigations',
      'Playground debug reports include generation time, locale, and page URL',
      'Backend routing-policy coverage now parses the same preset provider payloads used by docs and Playground',
      'Experimental openrouter_metadata now includes a safe routing_policy snapshot for route explainability',
      'Dashboard routing simulation now returns the same safe routing_policy snapshot, route strategy, and summary as the experimental metadata path',
      'OpenAPI now publishes the authenticated routing simulation endpoint and reusable simulation schemas for typed internal debug clients',
      'Docs and API Reference now document the session-protected routing simulation flow with request and response examples',
      'Agent-readable llms.txt and llms-full.txt now advertise routing simulation as a Dashboard/debug surface, not an API-key runtime endpoint',
      'Route explainability now uses a shared helper for strategy and summary text across metadata and simulation responses',
      'API Reference now lists routing simulation in the Operations endpoint map and endpoint examples',
      'OpenAPI now enumerates runtime-compatible error types including billing_error and permission_error',
      'API Reference now documents stable OpenAI-compatible error type values separately from gateway-specific error codes',
      'Agent-readable llms-full.txt now documents the stable OpenAI-compatible error envelope and error.type values',
      'Docs and API Reference now document the experimental routing_policy metadata block',
      'OpenAPI now publishes structured router metadata and routing_policy schemas for generated clients',
      'OpenAPI JSON/YAML now publish routing presets through WheelRouter extension metadata for generated clients',
      'Models, providers, rankings, apps, pricing, compare, chat, and examples expose endpoint JSON preflight links',
      'Status links status feeds, incident APIs, provider discovery JSON, and provider datasets from one operations hub',
      'Dataset cards expose JSON, CSV, and JSONL export links matching structured DataDownload metadata',
      'Homepage, Models, Rankings, Compare, Apps, Chat, Playground, Status, Roadmap, Enterprise, Fusion, Data, Labs, Support, Docs, Examples, Datasets, Providers, Pricing, and SDK guidance expose OpenAPI JSON and YAML contracts for generated clients',
      'Static public discovery pages now publish English, Simplified Chinese, and x-default hreflang alternates through a shared locale discovery helper',
      'Model and app detail pages now publish parameter-aware hreflang alternates from their canonical paths',
      'Examples gallery with real app templates',
    ],
  },
  {
    name: 'v0.13 Teams & Workspaces',
    status: 'Planned',
    goal: 'Support small teams sharing billing, keys, and usage.',
    items: [
      'Workspaces API, workspace preferences, and member add/remove operations started',
      'Invitations, role policy, and workspace-scoped API keys',
      'Workspace credit pools and usage analytics',
      'Workspace billing ownership and team audit log',
      'SSO/SAML preparation',
    ],
  },
  {
    name: 'v0.14 Data Policies',
    status: 'Planned',
    goal: 'Add privacy, logging, and policy-based routing controls.',
    items: [
      'Management APIs for Guardrails and Observability Destinations started',
      'Release gate covers secret masking for observability configs and fail-closed control-plane permissions',
      'ZDR-required routing, no-training filters, and region preferences',
      'Input/output logging controls and retention windows',
      'Prompt redaction hooks and user data export/delete workflow',
      'Admin-managed policy enforcement',
    ],
  },
  {
    name: 'v1.0 Public Launch',
    status: 'Target',
    goal: 'Launch a commercial self-serve OpenRouter-style gateway.',
    items: [
      'Launch-ready global homepage, docs, rankings, status, and pricing',
      'Stable OpenAI-compatible chat, streaming, models, keys, and provisioning APIs',
      'Multi-provider routing with BYOK, credits, budgets, and invoices',
      'Operational admin console, fraud controls, observability, and launch monitoring',
    ],
  },
]

function RoadmapPage() {
  return (
    <main className="roadmap-page">
      <section className="roadmap-hero">
        <p className="eyebrow">Release plan</p>
        <h1>OpenRouter-like AI gateway roadmap</h1>
        <p className="muted">
          This plan tracks OpenRouter parity as of 2026-05-28. Each major
          iteration should compare against OpenRouter public pages and docs
          before changing scope.
        </p>
        <div className="home-actions">
          <Link className="button-link" to="/dashboard">
            Dashboard
          </Link>
          <Link className="button-link secondary" to="/">
            Home
          </Link>
          <a className="button-link secondary" href="/openapi.json">
            OpenAPI JSON
          </a>
          <a className="button-link secondary" href="/openapi.yaml">
            OpenAPI YAML
          </a>
        </div>
      </section>

      <section className="roadmap-list">
        {releases.map((release) => (
          <article className="roadmap-card" key={release.name}>
            <div>
              <span>{release.status}</span>
              <h2>{release.name}</h2>
              <p>{release.goal}</p>
            </div>
            <ul>
              {release.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </article>
        ))}
      </section>
    </main>
  )
}

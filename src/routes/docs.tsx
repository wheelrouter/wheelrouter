import { createFileRoute, Link, useRouterState } from '@tanstack/react-router'
import { DocsQuickstart } from '#/components/docs/DocsQuickstart'
import { SiteHeader } from '#/components/site-header'
import { CommandPalette } from '#/components/command-palette'

import { useI18n } from '#/lib/i18n'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'
import {
  emptyAppsSearch,
  emptyExamplesSearch,
  emptyModelSearch,
  emptyPlaygroundSearch,
} from '#/lib/public-route-search'
import { routingPresets } from '#/lib/routing-presets'
import { createRoutingPresetProviderPayload } from '#/lib/routing-preset-request'

export const Route = createFileRoute('/docs')({
  head: () => ({
    links: [
      {
        href: '/docs',
        rel: 'canonical',
      },
      ...createLocaleAlternateLinks('/docs'),
      {
        href: '/api-reference',
        rel: 'related',
        title: 'WheelRouter API Reference',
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
        title: 'WheelRouter Docs',
      },
      {
        name: 'description',
        content:
          'Developer documentation for the WheelRouter OpenAI-compatible API, model routing, datasets, status feeds, and billing workflows.',
      },
      {
        property: 'og:title',
        content: 'WheelRouter Docs',
      },
      {
        property: 'og:description',
        content:
          'Quickstarts, SDK examples, public datasets, status feeds, and OpenRouter-style gateway operations.',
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
            'provider routing',
            'public datasets',
            'status feeds',
          ],
          description:
            'Developer documentation for WheelRouter quickstarts, SDK usage, model routing, public datasets, status feeds, and billing operations.',
          isPartOf: {
            '@type': 'WebSite',
            name: 'WheelRouter',
          },
          name: 'WheelRouter Docs',
          url: '/docs',
        }),
      },
    ],
  }),
  component: DocsPage,
})

function DocsPage() {
  const location = useRouterState({ select: state => state.location })
  const quickstartAnchors = new Set(['', 'overview', 'api', 'client-sdks', 'agent-sdk', 'openai-sdk', 'third-party-sdks', 'ai-assistant'])
  const legacy = new URLSearchParams(location.searchStr).get('guide') === 'advanced'
    || !quickstartAnchors.has(location.hash.replace(/^#/, ''))
  if (!legacy) return <DocsQuickstart />
  return <><SiteHeader /><CommandPalette /><div className="site-shell"><a href="/docs" style={{ display: 'inline-block', margin: '16px 28px' }}>← Quickstart</a><LegacyDocsPage /></div></>
}

function LegacyDocsPage() {
  const { locale, t } = useI18n()
  const copy = integrationCopy[locale === 'zh-CN' ? 'zh-CN' : 'en']
  const nav = docsNav[locale === 'zh-CN' ? 'zh-CN' : 'en']

  return (
    <main className="docs-page">
      <nav className="docs-subnav" aria-label={nav.subnavLabel}>
        <span className="docs-subnav-tab is-active" aria-current="page">
          {nav.subnav.docs}
        </span>
        <Link className="docs-subnav-tab" to="/api-reference">
          {nav.subnav.api}
        </Link>
        <Link className="docs-subnav-tab" to="/sdk">
          {nav.subnav.clientSdk}
        </Link>
        <a className="docs-subnav-tab" href="#agent-sdk">
          {nav.subnav.agentSdk}
        </a>
        <Link className="docs-subnav-tab" search={emptyExamplesSearch} to="/examples">
          {nav.subnav.cookbook}
        </Link>
      </nav>

      <div className="docs-layout">
        <aside className="docs-sidebar" aria-label={nav.sidebarLabel}>
          <nav>
            {nav.groups.map((group) => (
              <div className="docs-sidebar-group" key={group.heading}>
                <p className="docs-sidebar-heading">{group.heading}</p>
                {group.items.map((item) => (
                  <a className="docs-sidebar-link" href={`#${item.id}`} key={item.id}>
                    {item.label}
                  </a>
                ))}
              </div>
            ))}
          </nav>
        </aside>

        <div className="docs-content">
      <section className="docs-hero" id="overview">
        <p className="eyebrow">{t('docs.eyebrow')}</p>
        <h1>{t('docs.title')}</h1>
        <p className="muted">{t('docs.subtitle')}</p>
        <div className="home-actions hero-compact-actions">
          <Link className="button-link" to="/dashboard">
            {t('common.dashboard')}
          </Link>
          <Link className="button-link secondary" to="/roadmap">
            {t('common.roadmap')}
          </Link>
          <Link className="button-link secondary" search={emptyExamplesSearch} to="/examples">
            {t('common.examples')}
          </Link>
          <Link className="button-link secondary" to="/sdk">
            {t('common.sdk')}
          </Link>
          <Link className="button-link secondary" to="/datasets">
            {t('common.datasets')}
          </Link>
          <Link className="button-link secondary" search={emptyPlaygroundSearch} to="/playground">
            {t('common.playground')}
          </Link>
          <Link className="button-link secondary" to="/api-reference">
            {t('common.apiReference')}
          </Link>
          <Link className="button-link secondary" to="/status">
            {t('common.status')}
          </Link>
          <Link className="button-link secondary" to="/pricing">
            {t('common.pricing')}
          </Link>
          <a className="button-link secondary" href="/llms.txt">
            llms.txt
          </a>
          <a className="button-link secondary" href="/openapi.json">
            OpenAPI JSON
          </a>
          <a className="button-link secondary" href="/openapi.yaml">
            OpenAPI YAML
          </a>
          <a className="button-link secondary" href="/sitemap.xml">
            sitemap.xml
          </a>
        </div>
      </section>

      <section className="docs-integrate" aria-label={nav.integrateTitle}>
        <h2>{nav.integrateTitle}</h2>
        <table className="docs-integrate-table">
          <thead>
            <tr>
              <th>{nav.integrateCols.method}</th>
              <th>{nav.integrateCols.bestFor}</th>
            </tr>
          </thead>
          <tbody>
            {nav.integrateRows.map((row) => (
              <tr key={row.id}>
                <td>
                  {'hash' in row ? (
                    <a href={`#${row.hash}`}>{row.label}</a>
                  ) : (
                    <Link to={row.to}>{row.label}</Link>
                  )}
                </td>
                <td>{row.desc}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="docs-quickstart" id="quickstart">
        <article>
          <span>1</span>
          <h2>{t('docs.stepKey')}</h2>
          <p>{t('docs.stepKeyBody')}</p>
        </article>
        <article>
          <span>2</span>
          <h2>{t('docs.stepBaseUrl')}</h2>
          <p>{t('docs.stepBaseUrlBody')}</p>
        </article>
        <article>
          <span>3</span>
          <h2>{t('docs.stepHeaders')}</h2>
          <p>{t('docs.stepHeadersBody')}</p>
        </article>
      </section>

      <section
        className="docs-quickstart"
        data-docs-first-success-checklist="true"
        id="first-success"
      >
        {firstSuccessChecklist(t).map((step, index) => (
          <article
            data-docs-first-success-step={step.key}
            key={step.key}
          >
            <span>{index + 1}</span>
            <h2>{step.title}</h2>
            <p>{step.body}</p>
            {renderFirstSuccessChecklistLink(step)}
            {'nextFixSources' in step ? (
              <div
                className="docs-first-success-next-fixes"
                data-docs-first-success-next-fixes="true"
              >
                {step.nextFixSources.map((source) => (
                  <a
                    data-docs-first-success-next-fix={source.key}
                    href={source.href}
                    key={source.key}
                  >
                    <span>{source.label}</span>
                    <strong>{source.object}</strong>
                    <small>{source.body}</small>
                  </a>
                ))}
              </div>
            ) : null}
          </article>
        ))}
      </section>

      <section className="docs-quickstart" id="journey" aria-label={t('docs.journeyLabel')}>
        {developerJourney(t).map((step, index) => (
          <article key={step.title}>
            <span>{index + 1}</span>
            <h2>{step.title}</h2>
            <p>{step.body}</p>
            {renderDeveloperJourneyLink(step)}
          </article>
        ))}
      </section>

      <section
        className="docs-wide docs-dashboard-handoff-map"
        data-docs-dashboard-handoff-map="true"
        id="dashboard-handoff-map"
      >
        <div>
          <p className="eyebrow">{t('docs.dashboardHandoffMapEyebrow')}</p>
          <h2>{t('docs.dashboardHandoffMapTitle')}</h2>
          <p className="muted">{t('docs.dashboardHandoffMapBody')}</p>
        </div>
        <div className="docs-builder-grid">
          {docsDashboardHandoffLinks(t).map((link) => (
            <article
              className="api-card"
              data-docs-dashboard-handoff={link.key}
              key={link.key}
            >
              <strong>{link.title}</strong>
              <p>{link.body}</p>
              <a href={link.href}>{link.action}</a>
            </article>
          ))}
        </div>
      </section>

      <section className="docs-production-checklist" id="checklist">
        <div>
          <p className="eyebrow">{t('docs.productionChecklist')}</p>
          <h2>{t('docs.productionChecklistTitle')}</h2>
          <p className="muted">{t('docs.productionChecklistBody')}</p>
        </div>
        <div className="docs-builder-grid">
          {productionChecklist(t).map((item) => (
            <article className="api-card" key={item.title}>
              <strong>{item.title}</strong>
              <p>{item.body}</p>
              {renderProductionChecklistLink(item)}
            </article>
          ))}
        </div>
      </section>

      <section className="docs-tiers" id="tiers" aria-label={copy.tiersLabel}>
        <div className="docs-tiers-intro">
          <p className="eyebrow">{copy.tiersEyebrow}</p>
          <h2>{copy.tiersTitle}</h2>
          <p className="muted">{copy.tiersBody}</p>
        </div>
        <div className="docs-tier-grid">
          {copy.tiers.map((tier, index) => (
            <article className="docs-tier-card" key={tier.title}>
              <header>
                <span className="docs-tier-index">{index + 1}</span>
                <div>
                  <strong>{tier.title}</strong>
                  <p className="muted">{tier.body}</p>
                </div>
              </header>
              <pre className="code-sample compact">
                <code>{tier.code}</code>
              </pre>
            </article>
          ))}
        </div>
      </section>

      <section
        className="docs-agent-sdk"
        data-docs-agent-sdk="true"
        id="agent-sdk"
      >
        <div>
          <p className="eyebrow">{copy.agentEyebrow}</p>
          <h2>{copy.agentTitle}</h2>
          <p className="muted">{copy.agentBody}</p>
        </div>
        <div className="docs-agent-grid">
          {copy.agentCards.map((card) => (
            <article className="api-card" key={card.title}>
              <strong>{card.title}</strong>
              <p>{card.body}</p>
            </article>
          ))}
        </div>
        <pre className="code-sample" data-docs-agent-sdk-example="true">
          <code>{copy.agentCode}</code>
        </pre>
      </section>

      <section className="docs-wide docs-capability-index" id="docs-capability-index">
        <div>
          <p className="eyebrow">{copy.capabilityIndexEyebrow}</p>
          <h2>{copy.capabilityIndexTitle}</h2>
          <p className="muted">{copy.capabilityIndexBody}</p>
        </div>
        <div className="docs-builder-grid">
          {copy.capabilityIndex.map((item) => (
            <article className="api-card" key={item.title}>
              <strong>{item.title}</strong>
              <p>{item.body}</p>
              <ol className="docs-capability-path" data-docs-capability-path="true">
                {item.path.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <a href={item.href}>{item.cta}</a>
            </article>
          ))}
        </div>
      </section>

      <section className="docs-wide docs-advanced-guides" id="advanced-guides">
        <div>
          <p className="eyebrow">{copy.advancedGuidesEyebrow}</p>
          <h2>{copy.advancedGuidesTitle}</h2>
          <p className="muted">{copy.advancedGuidesBody}</p>
        </div>
        <div className="docs-builder-grid">
          {copy.advancedGuides.map((guide) => (
            <article className="api-card" key={guide.title}>
              <div className="docs-guide-heading">
                <strong>{guide.title}</strong>
                <span data-docs-advanced-guide-status="true">{guide.status}</span>
              </div>
              <p>{guide.body}</p>
              <code>{guide.contract}</code>
              <a href={guide.href}>{guide.cta}</a>
            </article>
          ))}
        </div>
      </section>

      <section className="docs-grid" id="capabilities">
        <article
          className="docs-wide docs-capability"
          data-docs-tool-calling-guide="true"
          id="tool-calling"
        >
          <h2>{copy.toolsTitle}</h2>
          <p className="muted">{copy.toolsBody}</p>
          <ul>
            {copy.toolsPoints.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
          <pre className="code-sample">
            <code>{`curl -X POST http://localhost:3000/api/v1/chat/completions \\
  -H "Authorization: Bearer sk-agw_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "anthropic/claude-sonnet-4",
    "messages": [
      {"role": "user", "content": "What is the weather in Paris?"}
    ],
    "tools": [
      {
        "type": "function",
        "function": {
          "name": "get_weather",
          "description": "Get the current weather for a city.",
          "parameters": {
            "type": "object",
            "properties": { "city": { "type": "string" } },
            "required": ["city"]
          }
        }
      }
    ],
    "tool_choice": "auto"
  }'

# The assistant turn comes back with finish_reason "tool_calls":
# choices[0].message.tool_calls[] = [
#   { "id": "call_abc", "type": "function",
#     "function": { "name": "get_weather", "arguments": "{\\"city\\":\\"Paris\\"}" } }
# ]
#
# Run the tool yourself, then round-trip the result with a role:"tool" message:
#   {"role": "assistant", "tool_calls": [ ... ]}
#   {"role": "tool", "tool_call_id": "call_abc", "content": "18C, clear"}
# Tools[] / tool_choice pass through per provider; the provider runs the loop.
# Boundary: the gateway preserves tool call shape and billing/routing evidence,
# but your app owns tool execution, idempotency, and user-facing retries.`}</code>
          </pre>
        </article>

        <article
          className="docs-wide docs-capability"
          data-docs-structured-outputs-guide="true"
          id="structured-outputs"
        >
          <h2>{copy.structuredTitle}</h2>
          <p className="muted">{copy.structuredBody}</p>
          <ul>
            {copy.structuredPoints.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
          <pre className="code-sample">
            <code>{`# response_format: {type:"json_object"} or {type:"json_schema", json_schema:{schema}}
curl -X POST http://localhost:3000/api/v1/chat/completions \\
  -H "Authorization: Bearer sk-agw_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "openai/gpt-4.1-mini",
    "messages": [{"role": "user", "content": "Give me a city and its country."}],
    "response_format": {
      "type": "json_schema",
      "json_schema": {
        "name": "city",
        "schema": {
          "type": "object",
          "properties": {
            "city": { "type": "string" },
            "country": { "type": "string" }
          },
          "required": ["city", "country"],
          "additionalProperties": false
        },
        "strict": true
      }
    }
  }'

# Conformant responses carry:  x-gateway-structured-output: verified
# Non-conformant responses return a 502 OpenAI-style error, with header
#   x-gateway-structured-output: rejected
# and error.code one of:
#   structured_output_not_json     (body was not parseable JSON)
#   structured_output_schema_mismatch  (JSON did not satisfy the schema)
#
# Known limits: streaming responses are not enforced; the JSON-Schema check is a
# focused subset (type, required, properties, enum, nested objects/arrays).`}</code>
          </pre>
        </article>

        <article className="docs-wide docs-capability" id="aliases">
          <h2>{copy.aliasTitle}</h2>
          <p className="muted">{copy.aliasBody}</p>
          <ul>
            {copy.aliasPoints.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
          <pre className="code-sample">
            <code>{`# ~vendor/family-latest resolves to the newest concrete model for that family.
# The leading ~ is OpenRouter's exact syntax; the plain form works identically.
response = client.chat.completions.create(
    model="~anthropic/claude-opus-latest",   # -> anthropic/claude-opus-4.8
    messages=[{"role": "user", "content": "Say hi"}],
)

# vendor/family-latest (no tilde) is the same:
#   anthropic/claude-latest   -> anthropic/claude-sonnet-5
#   anthropic/latest          -> anthropic/claude-sonnet-5
#   openai/latest             -> openai/gpt-5.6-sol
# The legacy anthropic/claude-opus-4.1 id remains a compatibility alias for 4.8.
# Resolution runs in the catalog layer before routing, so every
# OpenAI-compatible surface (chat, responses, embeddings, text) inherits it.
# Unknown vendors/families fall through to the normal model_not_found behavior.`}</code>
          </pre>
        </article>

        <article className="docs-wide" id="request-builder">
          <h2>{t('docs.requestBuilder')}</h2>
          <p className="muted">{t('docs.requestBuilderBody')}</p>
          <div className="docs-builder-grid">
            {requestBuilderFields(t).map((field) => (
              <div key={field.name}>
                <code>{field.name}</code>
                <p>{field.description}</p>
              </div>
            ))}
          </div>
        </article>

        <article
          className="docs-wide docs-capability"
          data-docs-message-transforms-guide="true"
          id="message-transforms"
        >
          <h2>{t('docs.messageTransforms')}</h2>
          <p className="muted">{t('docs.messageTransformsBody')}</p>
          <pre className="code-sample">
            <code>{`# Messages and Responses requests share the chat runtime:
#   POST /messages
#   POST /responses
#   POST /v1/chat/completions
#
# Transform boundary:
# - normalize input/messages into the shared chat request shape
# - preserve auth, BYOK, provider routing, fallback policy, and usage ledger
# - emit consistent usage evidence and support diagnostics
# - keep tool calls and response_format visible to the runtime
#
# Inspect the OpenAPI endpoint map for the exact request body accepted today:
#   /api-reference#endpoint-map
#
# Boundary:
# Message transforms are compatibility adapters, not a separate model runtime.`}</code>
          </pre>
        </article>

        <article
          className="docs-wide docs-capability"
          data-docs-workspaces-guide="true"
          id="workspaces"
        >
          <h2>{t('docs.workspaces')}</h2>
          <p className="muted">{t('docs.workspacesBody')}</p>
          <pre className="code-sample">
            <code>{`# Dashboard/Workspaces is the signed-in home:
#   /dashboard#workspaces
#
# Use the visible workspace panels to:
# - create or select a workspace
# - invite members and review membership
# - scope API keys per workspace at /dashboard#api-keys
# - review billing credits and budgets at /dashboard#billing
# - tune settings, privacy, and preferences:
#   /dashboard#settings
#   /dashboard#privacy
#   /dashboard#preferences
# - use the visible workspace panels for direct links to:
#   /dashboard#guardrails
#   /dashboard#byok
#   /dashboard#presets
#   /dashboard#plugins
#   /dashboard#observability
#
# Legacy route:
# /workbench redirects to /dashboard and is not the canonical docs target.`}</code>
          </pre>
        </article>

        <article
          className="docs-wide docs-capability"
          data-docs-mcp-guide="true"
          id="mcp"
        >
          <h2>{t('docs.mcp')}</h2>
          <p className="muted">{t('docs.mcpBody')}</p>
          <pre className="code-sample">
            <code>{`# Current MCP handoff path:
# 1. Open Dashboard/Workspaces API keys:
#      /dashboard#api-keys
# 2. Create a scoped key for the workspace and budget you want the tool to use.
# 3. Configure the local tool with the OpenAI-compatible transport:
#
#      base_url = "http://localhost:3000/v1"
#      api_key  = "sk-agw_..."
#
# 4. Discover available models through the model catalog:
#      GET /v1/models
#
# Boundary:
# Workspaces, model discovery, and scoped keys are supported today.
# A packaged MCP connector/server distribution is still planned separately.`}</code>
          </pre>
        </article>

        <article
          className="docs-wide docs-capability"
          data-docs-byok-guide="true"
          id="byok"
        >
          <h2>{t('docs.byok')}</h2>
          <p className="muted">{t('docs.byokBody')}</p>
          <pre className="code-sample">
            <code>{`# Configure BYOK from Dashboard/Workspaces:
#   /dashboard#settings
#
# Route with provider filters and BYOK-aware key limits:
curl -X POST http://localhost:3000/v1/chat/completions \\
  -H "Authorization: Bearer sk-agw_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "openai/gpt-4.1-mini",
    "messages": [{"role": "user", "content": "Say hi"}],
    "provider": {
      "only": ["openai"],
      "ignore": ["anthropic"],
      "allow_fallbacks": true
    },
    "include_byok_in_limit": true
  }'

# Current local contract:
# - BYOK credentials are stored in the encrypted provider credential vault
# - API and Dashboard responses show masked references, not raw provider keys
# - provider.only and provider.ignore steer BYOK/shared endpoint selection
# - shared-credit fallback can continue when a BYOK key fails or rate-limits
# - Pricing documents the BYOK platform fee boundary at /pricing#byok
#
# Boundary:
# BYOK is a routing, billing, and credential-vault policy. It does not imply
# that every catalog provider has a configured user-owned upstream key.`}</code>
          </pre>
        </article>

        <article
          className="docs-wide docs-capability"
          data-docs-plugins-guide="true"
          id="plugins"
        >
          <h2>{t('docs.plugins')}</h2>
          <p className="muted">{t('docs.pluginsBody')}</p>
          <pre className="code-sample">
            <code>{`curl -X POST http://localhost:3000/v1/chat/completions \\
  -H "Authorization: Bearer sk-agw_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "openai/gpt-4.1-mini",
    "messages": [{"role": "user", "content": "Use web context if available."}],
    "plugins": [
      { "id": "web-search", "max_results": 3 },
      { "id": "response-healing", "mode": "json-repair" }
    ],
    "tools": [
      {
        "type": "function",
        "function": {
          "name": "lookup_order",
          "parameters": { "type": "object", "properties": { "id": { "type": "string" } } }
        }
      }
    ]
  }'

# Supported local plugin schema ids:
# web-search, web-fetch, file-parser, response-healing,
# context-compression, routing, fusion
#
# Contract boundary:
# Plugins are OpenRouter-compatible request/control-plane schema today.
# Packaged third-party connector distribution is still tracked separately.
# Use response metadata to inspect plugin decisions, tool calls, and routing evidence.

# Fusion runtime verified today:
# npm run smoke:fusion-runtime
# - two existing candidate model routes fan out in parallel
# - one existing fuser route synthesizes the successful candidate answers
# - every execution records distinct generation, measured cost, usage, and debit facts
#
# Planned OpenRouter parity:
# The openrouter:fusion server tool, structured judge JSON, web-search/web-fetch
# tool loops, and x-openrouter-fusion-depth recursion protection are not shipped.`}</code>
          </pre>
        </article>

        <article
          className="docs-wide docs-capability"
          data-docs-guardrails-guide="true"
          id="guardrails"
        >
          <h2>{t('docs.guardrails')}</h2>
          <p className="muted">{t('docs.guardrailsBody')}</p>
          <pre className="code-sample">
            <code>{`# Session users can inspect billing guardrail evidence:
curl http://localhost:3000/api/billing/guardrails \\
  -H "Cookie: better-auth.session_token=..."

# Management-key callers can inspect account-level risk:
curl http://localhost:3000/guardrails \\
  -H "Authorization: Bearer sk-agw_management..."

# Evidence returned by the local control plane includes:
# - wallet_runway and low-balance warnings
# - active key budget exposure and unlimited key risk
# - per-key rate/budget findings
# - key_support_queues for support handoff
# - workspace budget coverage visible from /dashboard#billing
#
# Boundary:
# Guardrails currently cover spend, key risk, workspace budgets,
# support review, and model/provider restrictions documented in Workspaces.
# They do not claim a full external content moderation firewall.`}</code>
          </pre>
        </article>

        <article className="docs-wide" id="routing">
          <h2>{t('docs.routingPresets')}</h2>
          <p className="muted">{t('docs.routingPresetsBody')}</p>
          <div className="routing-preset-grid">
            {routingPresets.map((preset) => (
              <div key={preset.id}>
                <strong>{t(preset.labelKey)}</strong>
                <p>{t(preset.bodyKey)}</p>
                <pre>
                  <code>
                    {JSON.stringify(
                      { provider: createRoutingPresetProviderPayload(preset.search) },
                      null,
                      2,
                    )}
                  </code>
                </pre>
              </div>
            ))}
          </div>
        </article>

        <article
          className="docs-wide docs-capability"
          data-docs-presets-guide="true"
          id="presets"
        >
          <h2>{t('docs.presetManagement')}</h2>
          <p className="muted">{t('docs.presetManagementBody')}</p>
          <pre className="code-sample">
            <code>{`curl -X POST http://localhost:3000/presets/support-agent/responses \\
  -H "Authorization: Bearer sk-agw_management..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "openai/gpt-4.1-mini",
    "instructions": "You are a concise support assistant.",
    "temperature": 0.2,
    "provider": {
      "only": ["openai"],
      "allow_fallbacks": false
    },
    "input": "This one-off customer message is not stored in the preset."
  }'

# Compatible creation routes:
# POST /presets/{slug}/chat/completions
# POST /presets/{slug}/messages
# POST /presets/{slug}/responses
#
# Lifecycle: active, disabled, archived
# Versions: append-only snapshots with dashboard rollback
# PATCH /api/presets/{id}: set exactly one of status or designatedVersionId
# DELETE /api/presets/{id}: missing resources return preset_not_found
# DELETE /api/presets: bulk archive returns archived_ids and not_found_ids
# Read API: GET /presets, /presets/{slug}, /presets/{slug}/versions
# Dashboard: /dashboard#settings shows audit and rollback handoff
# Boundary: presets store reusable system/instruction text and safe request settings,
# not one-off user messages or private customer inputs.
# Audit: preset create/version/status changes are visible in Dashboard`}</code>
          </pre>
        </article>

        <article
          className="docs-wide docs-capability"
          data-docs-router-metadata-guide="true"
          id="router-metadata"
        >
          <h2>{t('docs.routerMetadata')}</h2>
          <p className="muted">{t('docs.routerMetadataBody')}</p>
          <pre className="code-sample">
            <code>{`curl -i -X POST http://localhost:3000/v1/chat/completions \
  -H "Authorization: Bearer sk-agw_..." \
  -H "Content-Type: application/json" \
  -H "X-OpenRouter-Metadata: enabled" \
  -d '{
    "model": "openai/gpt-4.1-mini",
    "messages": [{"role": "user", "content": "Say hi"}],
    "stream": false,
    "provider": {
      "only": ["openai"],
      "allow_fallbacks": true,
      "sort": "latency"
    }
  }'

"openrouter_metadata": {
  "generation_id": "usage_123",
  "strategy": "direct",
  "attempt": 1,
  "attempts": [
    {"model": "openai/gpt-4.1-mini", "provider": "openai", "status": 200, "reason": "selected"}
  ],
  "endpoints": {
    "total": 1,
    "available": [
      {"model": "openai/gpt-4.1-mini", "provider": "openai", "route_index": 0, "selected": true}
    ]
  },
  "filtered_routes": [],
  "is_byok": false,
  "summary": "available=1, selected=openai",
  "routing_policy": {
    "allow_fallbacks": true,
    "data_collection": null,
    "ignore": [],
    "max_price": null,
    "only": ["openai"],
    "order": [],
    "quantizations": [],
    "require_parameters": false,
    "sort": "latency",
    "zdr": false
  }
}

# Correlate the response header or metadata generation_id after the call:
curl "http://localhost:3000/api/v1/generation?id=usage_123" \
  -H "Authorization: Bearer sk-agw_..."

# Contract boundaries:
# - Reliable today for opted-in, successful, non-streaming JSON Chat responses.
# - Streaming SSE and errors before provider routing may omit openrouter_metadata.
# - Cache hits may omit metadata; do not reuse historical route facts as this request's route.
# - is_byok reports the selected credential path, not an SLA or billing guarantee.
# - Parse unknown fields permissively so future metadata additions do not break clients.`}</code>
          </pre>
        </article>

        <article className="docs-wide">
          <h2>{t('docs.routingSimulation')}</h2>
          <p className="muted">{t('docs.routingSimulationBody')}</p>
          <pre className="code-sample">
            <code>{`POST /api/routing/simulate
Cookie: better-auth.session_token=...

{
  "model": "openai/gpt-4.1-mini",
  "provider": {
    "only": ["openai"],
    "allow_fallbacks": false,
    "data_collection": "deny",
    "zdr": true
  }
}

{
  "object": "router.simulation",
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
  "support_diagnostic": {
    "candidate_routes": [
      {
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
        </article>

        <article>
          <h2>{t('docs.python')}</h2>
          <pre className="code-sample">
            <code>{`from openai import OpenAI

client = OpenAI(
    api_key="sk-agw_...",
    base_url="http://localhost:3000/v1",
)

response = client.chat.completions.create(
    model="openai/gpt-4.1-mini",
    messages=[{"role": "user", "content": "Say hi"}],
)

print(response.choices[0].message.content)`}</code>
          </pre>
        </article>

        <article>
          <h2>{t('docs.javascript')}</h2>
          <pre className="code-sample">
            <code>{`import OpenAI from "openai";

const client = new OpenAI({
  apiKey: "sk-agw_...",
  baseURL: "http://localhost:3000/v1",
  defaultHeaders: {
    "HTTP-Referer": "https://your-app.example",
    "X-OpenRouter-Title": "Your App",
    "X-OpenRouter-Categories": "productivity,research",
  },
});

const response = await client.chat.completions.create({
  model: "openai/gpt-4.1-mini",
  messages: [{ role: "user", content: "Say hi" }],
});

console.log(response.choices[0]?.message?.content);`}</code>
          </pre>
        </article>

        <article>
          <h2>{t('docs.streaming')}</h2>
          <pre className="code-sample">
            <code>{`stream = client.chat.completions.create(
    model="openai/gpt-4.1-mini",
    messages=[{"role": "user", "content": "Write one sentence"}],
    stream=True,
)

for chunk in stream:
    print(chunk.choices[0].delta.content or "", end="")`}</code>
          </pre>
        </article>

        <article>
          <h2>{t('common.models')}</h2>
          <pre className="code-sample">
            <code>{`curl http://localhost:3000/api/v1/models \\
  -H "Authorization: Bearer sk-agw_..." # optional; narrows child-key catalogs

curl "http://localhost:3000/models?use_rss=true&use_rss_chat_links=true&q=gpt" # RSS feed

curl "http://localhost:3000/api/v1/models/count?input_modalities=image&output_modalities=text&category=coding&supported_parameters=max_completion_tokens,tools&max_input_price=3&max_output_price=15&min_context=200000" \\
  -H "Authorization: Bearer sk-agw_..." # optional

curl "http://localhost:3000/api/v1/models/openai/gpt-4.1-mini/endpoints?provider=openai&shared_credits=true&data_policy=configurable" \\
  -H "Authorization: Bearer sk-agw_..." # optional`}</code>
          </pre>
        </article>

        <article
          className="docs-wide docs-capability"
          data-docs-zdr-guide="true"
          id="zdr"
        >
          <h2>{t('docs.zdr')}</h2>
          <p className="muted">{t('docs.zdrBody')}</p>
          <pre className="code-sample">
            <code>{`# Discover provider endpoints that advertise zero-data-retention support.
curl http://localhost:3000/api/v1/endpoints/zdr \\
  -H "Authorization: Bearer sk-agw_..."

# Require ZDR on a request by combining data_collection denial with provider.zdr.
curl -X POST http://localhost:3000/v1/chat/completions \\
  -H "Authorization: Bearer sk-agw_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "openai/gpt-4.1-mini",
    "messages": [{"role": "user", "content": "Summarize this private note."}],
    "provider": {
      "data_collection": "deny",
      "zdr": true,
      "allow_fallbacks": false
    }
  }'

# Preview the same filter in /api/routing/simulate before sending production traffic.
# Dashboard/Workspaces privacy controls are available at /dashboard#privacy.`}</code>
          </pre>
        </article>

        <article
          className="docs-wide docs-capability"
          data-docs-service-tiers-guide="true"
          id="service-tiers"
        >
          <h2>{t('docs.serviceTiers')}</h2>
          <p className="muted">{t('docs.serviceTiersBody')}</p>
          <pre className="code-sample">
            <code>{`curl -X POST http://localhost:3000/v1/chat/completions \\
  -H "Authorization: Bearer sk-agw_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "openai/gpt-4.1-mini",
    "messages": [{"role": "user", "content": "Say hi"}],
    "service_tier": "priority",
    "provider": {
      "sort": "latency",
      "allow_fallbacks": true
    }
  }'

# Accepted values: auto, default, flex, priority, scale.
# Today the gateway preserves service_tier as routing intent and schema evidence.
# It does not claim an upstream dedicated SLA unless the selected provider exposes one.
# Use X-OpenRouter-Metadata: enabled or /api/routing/simulate to inspect routing behavior.`}</code>
          </pre>
        </article>

        <article
          className="docs-wide docs-capability"
          data-docs-logging-broadcast-guide="true"
          id="logging-broadcast"
        >
          <h2>{t('docs.loggingBroadcast')}</h2>
          <p className="muted">{t('docs.loggingBroadcastBody')}</p>
          <pre className="code-sample">
            <code>{`# 1. Enable Broadcast on the workspace from /dashboard#observability.
# 2. Create an enabled webhook destination with a management key:
curl http://localhost:3000/observability/destinations \
  -X POST \
  -H "Authorization: Bearer sk-agw_..." \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Production traces",
    "type": "webhook",
    "enabled": true,
    "privacy_mode": true,
    "sampling_rate": 1,
    "config": { "url": "https://example.com/traces" }
  }'

# 3. Send Chat requests with session_id and trace metadata.
# Runtime boundary today:
# - webhook delivery is metadata-only, best-effort, and fail-open
# - workspace Broadcast, destination enabled, sampling, and API-key filters apply
# - the payload is the Gateway gateway.usage envelope, not OpenRouter OTLP JSON
# - Datadog, Langfuse, S3, OTLP, and other adapters remain control-plane-only
# - Input & Output content retention uses GENERATION_CONTENT_RETENTION_ENABLED
# - workspace I/O logging toggle, sampling, and API-key scope must also match
# - only successful non-streaming Chat/Chat-backed Messages are retained today
# - only generations created after both deployment and workspace gates are on
# - managed key responses expose Gateway extension io_logging_id for key scopes
# - Data-discount logging is an independent privacy/discount policy
# Secrets are encrypted at rest and masked in destination API responses.`}</code>
          </pre>
        </article>

        <article>
          <h2>{t('dashboard.credits')}</h2>
          <pre className="code-sample">
            <code>{`curl http://localhost:3000/v1/credits \\
  -H "Authorization: Bearer sk-agw_..."`}</code>
          </pre>
        </article>

        <article>
          <h2>{t('common.activity')}</h2>
          <pre className="code-sample">
            <code>{`curl http://localhost:3000/v1/key \\
  -H "Authorization: Bearer sk-agw_..."

curl "http://localhost:3000/v1/activity?limit=25&page=1" \\
  -H "Authorization: Bearer sk-agw_..."`}</code>
          </pre>
        </article>

        <article
          className="docs-wide docs-capability"
          data-docs-key-limit-recovery="true"
          id="key-limit-recovery"
        >
          <h2>{t('docs.keyLimitRecovery')}</h2>
          <p className="muted">{t('docs.keyLimitRecoveryBody')}</p>
          <pre className="code-sample">
            <code>{`# OpenRouter-style limit checks: call before a request starts failing.
curl http://localhost:3000/api/v1/key \\
  -H "Authorization: Bearer sk-agw_..."

# Response fields to persist with support evidence:
# - limit, limit_remaining, limit_reset
# - usage, usage_daily, usage_weekly, usage_monthly
# - byok_usage, byok_usage_daily, byok_usage_weekly, byok_usage_monthly
# - include_byok_in_limit and include_byok_usage_in_limits
#
# 402 recovery:
# - open /dashboard#billing to add credits or review account balance
# - open /dashboard#api-keys to raise or reset a per-key cap
#
# 429 recovery:
# - honor Retry-After when present
# - inspect X-RateLimit-Limit, X-RateLimit-Remaining, and X-RateLimit-Reset
# - relax provider routing or add fallback models when upstream providers rate-limit`}</code>
          </pre>
        </article>

        <article>
          <h2>{t('docs.publicDatasets')}</h2>
          <p className="muted">{t('docs.publicDatasetsBody')}</p>
          <pre className="code-sample">
            <code>{`curl "http://localhost:3000/datasets/rankings-daily?start_date=2026-05-01&end_date=2026-05-27&limit=10" \\
  -H "Authorization: Bearer sk-agw_..."

curl "http://localhost:3000/datasets/providers-daily?start_date=2026-05-01&end_date=2026-05-27&limit=20&format=csv" \\
  -H "Authorization: Bearer sk-agw_..."

curl "http://localhost:3000/datasets/app-rankings?category=productivity&limit=20&format=jsonl" \\
  -H "Authorization: Bearer sk-agw_..."
# Returns top_model, top_model_tokens, top_provider, and top_provider_tokens
# selected by token-weighted public app route attribution.

curl "http://localhost:3000/datasets/apps-daily?start_date=2026-05-01&end_date=2026-05-27&limit=50&format=jsonl" \\
  -H "Authorization: Bearer sk-agw_..."`}</code>
          </pre>
        </article>

        <article>
          <h2>{t('docs.incidentOps')}</h2>
          <p className="muted">{t('docs.incidentOpsBody')}</p>
          <pre className="code-sample">
            <code>{`curl -X POST http://localhost:3000/api/v1/status/incidents \\
  -H "Authorization: Bearer sk-agw_management..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "provider": "openai",
    "severity": "degraded",
    "title": "OpenAI elevated errors",
    "body": "OpenAI routes are returning elevated 5xx errors.",
    "started_at": "2026-05-27T19:00:00.000Z"
  }'

curl -X POST http://localhost:3000/api/v1/status/incidents/{id}/resolve \\
  -H "Authorization: Bearer sk-agw_management..."

curl "http://localhost:3000/api/v1/status/incidents?provider=openai&status=active&limit=25&offset=0" \\
  -H "Authorization: Bearer sk-agw_management..."

curl http://localhost:3000/api/v1/status/incidents/{id} \\
  -H "Authorization: Bearer sk-agw_management..."

curl -X PATCH http://localhost:3000/api/v1/status/incidents/{id} \\
  -H "Authorization: Bearer sk-agw_management..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "severity": "slow",
    "body": "Latency remains elevated after upstream errors recovered."
  }'

curl -X DELETE http://localhost:3000/api/v1/status/incidents/{id} \\
  -H "Authorization: Bearer sk-agw_management..."`}</code>
          </pre>
        </article>

        <article>
          <h2>{t('docs.statusJson')}</h2>
          <p className="muted">{t('docs.statusJsonBody')}</p>
          <pre className="code-sample">
            <code>{`curl http://localhost:3000/api/status`}</code>
          </pre>
          <pre className="code-sample">
            <code>{`curl http://localhost:3000/api/status/rss`}</code>
          </pre>
          <ul>
            <li>`generated_at` and `version` identify response freshness and schema version</li>
            <li>`links.self`, `links.rss`, and `links.status_page` make related status surfaces discoverable</li>
            <li>`cache-control: no-store` prevents monitors from reading stale outage state</li>
            <li>`link` response headers advertise alternate JSON/RSS formats and the human status page</li>
            <li>`/api/status/rss` exposes the same incident feed for RSS readers and status monitors</li>
          </ul>
        </article>

        <article>
          <h2>{t('common.apiKeys')}</h2>
          <pre className="code-sample">
            <code>{`curl http://localhost:3000/v1/keys \\
  -H "Authorization: Bearer sk-agw_..."

curl -X POST http://localhost:3000/v1/keys \\
  -H "Authorization: Bearer sk-agw_..." \\
  -H "Content-Type: application/json" \\
  -d '{"name":"Customer key","requestsPerMinute":30,"monthlyBudgetUsd":10}'`}</code>
          </pre>
        </article>

        <article
          className="docs-wide docs-capability"
          data-docs-api-key-lifecycle="true"
          id="api-key-lifecycle"
        >
          <h2>API key lifecycle and recovery</h2>
          <p className="muted">
            Treat the plaintext key as a secret: it is returned only when the
            key is created. Never log or persist the plaintext or Authorization
            header; retain only the key identifier, prefix, and last four
            characters needed for support and rotation.
          </p>
          <ul>
            <li><strong>active</strong>: the key is enabled and its <code>expires_at</code> time has not passed.</li>
            <li><strong>disabled</strong>: temporary and reversible. A management key can send <code>{'{"disabled":false}'}</code> to <code>PATCH /v1/keys/{'{keyId}'}</code>.</li>
            <li><strong>expired</strong>: <code>expires_at</code> has passed. Re-enabling only clears the disabled state and does not restore an expired credential; create a replacement key, update clients, then revoke the old key.</li>
            <li><strong>revoked</strong>: permanent and not returned by key list or item APIs. The revoked bearer token is rejected as <code>invalid_api_key</code>; create a new key instead.</li>
          </ul>
          <pre className="code-sample">
            <code>{`# Re-enable a temporarily disabled key.
curl -X PATCH "\${AI_GATEWAY_BASE_URL:-http://localhost:3000/v1}/keys/{keyId}" \\
  -H "Authorization: Bearer $AI_GATEWAY_MANAGEMENT_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"disabled":false}'

# Replace an expired or compromised key. Capture the returned plaintext once,
# move clients to it without logging it, then permanently revoke the old key.
curl -X POST "\${AI_GATEWAY_BASE_URL:-http://localhost:3000/v1}/keys" \\
  -H "Authorization: Bearer $AI_GATEWAY_MANAGEMENT_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"name":"Rotated client key"}'

curl -X DELETE "\${AI_GATEWAY_BASE_URL:-http://localhost:3000/v1}/keys/{keyId}" \\
  -H "Authorization: Bearer $AI_GATEWAY_MANAGEMENT_API_KEY"

# Stable authentication and lifecycle errors:
# 401 missing_api_key   - add a Bearer credential
# 401 invalid_api_key   - replace an invalid or revoked credential
# 401 expired_api_key   - create and deploy a replacement key
# 403 disabled_api_key  - re-enable the key, or rotate it if compromise is possible
# 403 management_permission_required - use a key with key-management permission
#
# Management recovery errors:
# 404 key_not_found - the target is absent, out of scope, or already revoked
# 400 cannot_revoke_current_key - use another management key for the rotation
# Never put plaintext keys or Authorization headers in logs, URLs, or tickets.`}</code>
          </pre>
        </article>

        <article>
          <h2>{t('docs.chat')}</h2>
          <pre className="code-sample">
            <code>{`curl -X POST http://localhost:3000/api/v1/chat/completions \\
  -H "Authorization: Bearer sk-agw_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "openai/gpt-4.1-mini:nitro",
    "messages": [
      {"role": "user", "content": "Say hi"}
    ],
    "response_format": {
      "type": "json_schema",
      "json_schema": {
        "name": "short_answer",
        "schema": {
          "type": "object",
          "properties": {
            "answer": { "type": "string" }
          },
          "required": ["answer"],
          "additionalProperties": false
        },
        "strict": true
      }
    },
    "max_completion_tokens": 80
  }'`}</code>
          </pre>
        </article>

        <article>
          <h2>{t('docs.headers')}</h2>
          <ul>
            <li>`x-ratelimit-limit` and `x-ratelimit-remaining`</li>
            <li>`x-dataset-ratelimit-limit` and `x-dataset-ratelimit-remaining` for dataset exports</li>
            <li>`x-dataset-daily-limit` and `x-dataset-daily-remaining` for dataset exports</li>
            <li>`x-dataset-as-of`, `x-dataset-source`, `x-dataset-citation`, and `x-dataset-version` for dataset attribution</li>
            <li>`cache-control: no-store` on authenticated dataset exports</li>
            <li>`x-quota-daily-limit` and `x-quota-daily-remaining`</li>
            <li>`x-quota-monthly-cost-remaining-micro-usd`</li>
            <li>`x-credits-balance-micro-usd` after successful paid calls</li>
            <li>`x-key-monthly-budget-remaining-micro-usd` for per-key budgets</li>
            <li>`usage.cost` and `usage.cost_micro_usd` on successful non-streaming JSON responses</li>
            <li>`x-gateway-fallback-used` when provider fallback is evaluated</li>
            <li>`x-gateway-upstream-model` for the final upstream model</li>
            <li>`x-gateway-streaming` and `x-accel-buffering` for unbuffered SSE responses</li>
            <li>`x-generation-id` and chat response `id` for `/api/v1/generation?id=...` or `/v1/generation?id=...` metadata lookup</li>
            <li>Provider status uses the latest completed UTC day; `degraded` means 20%+ 5xx errors, `slow` means 15s+ average latency</li>
            <li>`X-OpenRouter-Metadata: enabled` to opt into conservative router metadata on JSON chat responses</li>
            <li>`x-upstream-provider` and `x-upstream-status` on normalized provider errors</li>
          </ul>
        </article>

        <article id="errors">
          <h2>{t('docs.errors')}</h2>
          <ul>
            <li>`invalid_api_key` for invalid bearer tokens</li>
            <li>`disabled_api_key` for temporarily disabled keys</li>
            <li>`management_permission_required` for key management APIs</li>
            <li>`model_not_found` for unsupported models</li>
            <li>`rate_limit_exceeded` for per-key rate limits</li>
            <li>`key_monthly_budget_exceeded` for per-key monthly budgets</li>
            <li>`insufficient_credits` when wallet balance is too low</li>
            <li>`unsupported_openrouter_parameter` for OpenRouter-only controls not certified here yet</li>
            <li>`upstream_error` or the provider error code for normalized upstream failures</li>
          </ul>
        </article>

        <article>
          <h2>{t('docs.usageExport')}</h2>
          <pre className="code-sample">
            <code>{`curl http://localhost:3000/api/usage/export \\
  -H "Cookie: better-auth session cookie" \\
  -o usage.csv`}</code>
          </pre>
        </article>

        <article className="docs-wide">
          <h2>{t('docs.appAttribution')}</h2>
          <p className="muted">
            {t('docs.appAttributionBody')}
          </p>
          <div className="home-actions hero-compact-actions">
            <Link className="button-link secondary" to="/dashboard">
              {t('docs.appAttributionRegister')}
            </Link>
            <Link className="button-link secondary" to="/apps" search={{ ...emptyAppsSearch }}>
              {t('docs.appAttributionApps')}
            </Link>
            <Link className="button-link secondary" hash="app-rankings" to="/datasets">
              {t('docs.appAttributionDataset')}
            </Link>
          </div>
          <pre className="code-sample">
            <code>{`curl http://localhost:3000/api/v1/chat/completions \\
  -H "Authorization: Bearer sk-agw_..." \\
  -H "HTTP-Referer: https://your-app.example" \\
  -H "X-OpenRouter-Title: Your App" \\
  -H "X-OpenRouter-Categories: productivity,research" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"openai/gpt-4.1-mini","messages":[{"role":"user","content":"Hi"}]}'

# Register and verify ownership in Dashboard/Workspaces:
#   /dashboard -> Apps / Workspaces controls
#
# Public surfaces fed by these headers:
#   /apps
#   /apps/$appId
#   /datasets/app-rankings?limit=20&format=jsonl
#
# App ranking exports include token-weighted top_model/top_provider evidence.
# Missing or private attribution stays out of public rankings.`}</code>
          </pre>
        </article>

        <article>
          <h2>{t('docs.stripeWebhook')}</h2>
          <pre className="code-sample">
            <code>{`stripe listen --forward-to localhost:3000/api/stripe/webhook

# Copy the whsec_... value into STRIPE_WEBHOOK_SECRET.
stripe trigger checkout.session.completed`}</code>
          </pre>
        </article>

        <article>
          <h2>{t('docs.fallbackRouting')}</h2>
          <pre className="code-sample">
            <code>{`AI_GATEWAY_FALLBACKS_JSON='{
  "openai/gpt-4.1-mini": [
    {"provider":"gemini","upstreamModel":"gemini-2.5-flash"},
    {"provider":"groq","upstreamModel":"openai/gpt-oss-120b"},
    {"provider":"openai","upstreamModel":"gpt-4o-mini"}
  ]
}'`}</code>
          </pre>
        </article>

        <article className="docs-wide">
          <h2>{t('docs.providerSelection')}</h2>
          <pre className="code-sample">
            <code>{`response = client.chat.completions.create(
    model="auto",
    models=["gemini/latest", "groq/latest", "openai/nitro"],
    provider={
        "only": ["gemini", "groq", "openai"],
        "order": ["groq", "gemini", "openai"],
        "allow_fallbacks": True,
        "require_parameters": True,
        "data_collection": "allow",
        "sort": {"by": "latency", "partition": "none"},
        "preferred_min_throughput": {"p50": 80, "p90": 40},
        "preferred_max_latency": {"p50": 0.6, "p90": 1.2},
        "enforce_distillable_text": False,
        "quantizations": ["fp16", "unknown"],
        "max_price": {
            "prompt": "1",
            "completion": "5",
        },
    },
    transforms=["middle-out"],
    messages=[{"role": "user", "content": "Say hi"}],
)`}</code>
          </pre>
          <p className="muted">
            {t('docs.providerSelectionBody')}
          </p>
        </article>

        <article>
          <h2>{t('docs.providerKeys')}</h2>
          <ul>
            <li>`GEMINI_API_KEY` for `gemini/*` models</li>
            <li>`MISTRAL_API_KEY` for `mistral/*` models</li>
            <li>`DEEPSEEK_API_KEY` for `deepseek/*` models</li>
            <li>`MOONSHOT_API_KEY` for `moonshotai/*` Kimi models</li>
            <li>`XAI_API_KEY` for `xai/*` models</li>
            <li>`GROQ_API_KEY` for `groq/*` models</li>
            <li>`TOGETHER_API_KEY` for `together/*` models</li>
          </ul>
        </article>
      </section>
        </div>

        <aside className="docs-toc" aria-label={nav.onThisPage}>
          <p className="docs-toc-heading">{nav.onThisPage}</p>
          <nav>
            {nav.groups.flatMap((group) =>
              group.items.map((item) => (
                <a className="docs-toc-link" href={`#${item.id}`} key={item.id}>
                  {item.label}
                </a>
              )),
            )}
          </nav>
        </aside>
      </div>
    </main>
  )
}

type DeveloperJourneyStep = ReturnType<typeof developerJourney>[number]
type FirstSuccessChecklistItem = ReturnType<typeof firstSuccessChecklist>[number]
type ProductionChecklistItem = ReturnType<typeof productionChecklist>[number]

function renderDeveloperJourneyLink(step: DeveloperJourneyStep) {
  if (step.to === '/playground') {
    return (
      <Link className="button-link secondary" search={emptyPlaygroundSearch} to="/playground">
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

function renderFirstSuccessChecklistLink(step: FirstSuccessChecklistItem) {
  if ('href' in step) {
    return (
      <a className="button-link secondary" href={step.href}>
        {step.action}
      </a>
    )
  }

  if (step.to === '/models') {
    return (
      <Link className="button-link secondary" search={emptyModelSearch} to="/models">
        {step.action}
      </Link>
    )
  }

  if (step.to === '/playground') {
    return (
      <Link className="button-link secondary" search={emptyPlaygroundSearch} to="/playground">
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

function docsDashboardHandoffLinks(t: (key: string) => string) {
  return [
    {
      action: t('docs.firstSuccessWorkspaceAction'),
      body: t('docs.workspacesBody'),
      href: '/dashboard#workspaces',
      key: 'workspaces',
      title: t('docs.workspaces'),
    },
    {
      action: t('docs.firstSuccessApiKeyAction'),
      body: t('docs.firstSuccessApiKeyBody'),
      href: '/dashboard#api-keys',
      key: 'api-keys',
      title: t('docs.firstSuccessApiKey'),
    },
    {
      action: t('docs.firstSuccessCreditsAction'),
      body: t('docs.firstSuccessCreditsBody'),
      href: '/dashboard#billing',
      key: 'billing',
      title: t('dashboard.billing'),
    },
    {
      action: t('dashboard.usage'),
      body: t('docs.firstSuccessVerifyBody'),
      href: '/dashboard#usage',
      key: 'usage',
      title: t('dashboard.usage'),
    },
    {
      action: t('dashboard.byok'),
      body: t('docs.byokBody'),
      href: '/dashboard#byok',
      key: 'byok',
      title: t('docs.byok'),
    },
    {
      action: t('dashboard.guardrails'),
      body: t('docs.guardrailsBody'),
      href: '/dashboard#guardrails',
      key: 'guardrails',
      title: t('docs.guardrails'),
    },
    {
      action: t('dashboard.presets'),
      body: t('docs.routingPresetsBody'),
      href: '/dashboard#presets',
      key: 'presets',
      title: t('docs.routingPresets'),
    },
    {
      action: t('dashboard.plugins'),
      body: t('docs.pluginsBody'),
      href: '/dashboard#plugins',
      key: 'plugins',
      title: t('docs.plugins'),
    },
    {
      action: t('dashboard.privacy'),
      body: t('docs.zdrBody'),
      href: '/dashboard#privacy',
      key: 'privacy',
      title: t('docs.zdr'),
    },
    {
      action: t('common.models'),
      body: t('docs.firstSuccessModelsBody'),
      href: '/models',
      key: 'models',
      title: t('common.models'),
    },
    {
      action: t('common.chat'),
      body: t('docs.dashboardHandoffChatBody'),
      href: '/chat',
      key: 'chat',
      title: t('common.chat'),
    },
    {
      action: t('common.playground'),
      body: t('docs.journeyPlaygroundBody'),
      href: '/playground',
      key: 'playground',
      title: t('common.playground'),
    },
  ] as const
}

function firstSuccessChecklist(t: (key: string) => string) {
  // Canonical first-success path: Dashboard/Workspaces is the signed-in home;
  // /workbench remains a legacy redirect and should not be linked as the target.
  return [
    {
      action: t('docs.firstSuccessSignupAction'),
      body: t('docs.firstSuccessSignupBody'),
      key: 'signup',
      title: t('docs.firstSuccessSignup'),
      to: '/login',
    },
    {
      action: t('docs.firstSuccessWorkspaceAction'),
      body: t('docs.firstSuccessWorkspaceBody'),
      key: 'workspaces',
      title: t('docs.firstSuccessWorkspace'),
      href: '/dashboard#workspaces',
    },
    {
      action: t('docs.firstSuccessApiKeyAction'),
      body: t('docs.firstSuccessApiKeyBody'),
      key: 'api-keys',
      title: t('docs.firstSuccessApiKey'),
      href: '/dashboard#api-keys',
    },
    {
      action: t('docs.firstSuccessCreditsAction'),
      body: t('docs.firstSuccessCreditsBody'),
      key: 'billing',
      title: t('docs.firstSuccessCredits'),
      href: '/dashboard#billing',
    },
    {
      action: t('docs.firstSuccessModelsAction'),
      body: t('docs.firstSuccessModelsBody'),
      key: 'models',
      title: t('docs.firstSuccessModels'),
      to: '/models',
    },
    {
      action: t('docs.firstSuccessVerifyAction'),
      body: t('docs.firstSuccessVerifyBody'),
      key: 'verify',
      title: t('docs.firstSuccessVerify'),
      to: '/playground',
    },
    {
      action: t('docs.firstSuccessRecoveryAction'),
      body: t('docs.firstSuccessRecoveryBody'),
      key: 'recovery-handoff',
      nextFixSources: [
        {
          body: t('docs.firstSuccessRecoveryChatBody'),
          href: '/chat',
          key: 'chat',
          label: t('docs.firstSuccessRecoveryChat'),
          object: 'chat_failure_recovery',
        },
        {
          body: t('docs.firstSuccessRecoveryPlaygroundBody'),
          href: '/playground',
          key: 'playground',
          label: t('docs.firstSuccessRecoveryPlayground'),
          object: 'playground_failure_recovery',
        },
        {
          body: t('docs.firstSuccessRecoveryFusionBody'),
          href: '/fusion',
          key: 'fusion',
          label: t('docs.firstSuccessRecoveryFusion'),
          object: 'fusion_failure_route_handoff',
        },
      ],
      title: t('docs.firstSuccessRecovery'),
      href: '/dashboard#workspaces',
    },
  ] as const
}

function developerJourney(t: (key: string) => string) {
  // This mirrors the OpenRouter-style first-run path: discover a model, try it
  // interactively, then move into API reference and operational monitoring.
  return [
    {
      action: t('common.models'),
      body: t('docs.journeyModelsBody'),
      title: t('docs.journeyModels'),
      to: '/models',
    },
    {
      action: t('common.playground'),
      body: t('docs.journeyPlaygroundBody'),
      title: t('docs.journeyPlayground'),
      to: '/playground',
    },
    {
      action: t('common.apiReference'),
      body: t('docs.journeyApiBody'),
      title: t('docs.journeyApi'),
      to: '/api-reference',
    },
    {
      action: t('common.status'),
      body: t('docs.journeyOpsBody'),
      title: t('docs.journeyOps'),
      to: '/status',
    },
  ] as const
}

function renderProductionChecklistLink(item: ProductionChecklistItem) {
  if (item.to === '/models') {
    return (
      <Link className="model-detail-link" search={emptyModelSearch} to="/models">
        {item.action}
      </Link>
    )
  }

  if (item.to === '/playground') {
    return (
      <Link className="model-detail-link" search={emptyPlaygroundSearch} to="/playground">
        {item.action}
      </Link>
    )
  }

  return (
    <Link className="model-detail-link" to={item.to}>
      {item.action}
    </Link>
  )
}

function productionChecklist(t: (key: string) => string) {
  // OpenRouter-style gateways are easy to call, but production users still need
  // model, spend, health, and attribution controls verified before real traffic.
  return [
    {
      action: t('common.models'),
      body: t('docs.productionModelBody'),
      title: t('docs.productionModel'),
      to: '/models',
    },
    {
      action: t('common.playground'),
      body: t('docs.productionPlaygroundBody'),
      title: t('docs.productionPlayground'),
      to: '/playground',
    },
    {
      action: t('common.status'),
      body: t('docs.productionStatusBody'),
      title: t('docs.productionStatus'),
      to: '/status',
    },
    {
      action: t('common.pricing'),
      body: t('docs.productionBillingBody'),
      title: t('docs.productionBilling'),
      to: '/pricing',
    },
  ] as const
}

function requestBuilderFields(t: (key: string) => string) {
  // Keep the OpenRouter-compatible request surface visible in one place so new
  // gateway features update docs, API reference, and playground consistently.
  return [
    { name: 'model', description: t('docs.builderModel') },
    { name: 'models', description: t('docs.builderModels') },
    { name: 'provider.order', description: t('docs.builderProviderOrder') },
    { name: 'provider.only / ignore', description: t('docs.builderProviderFilters') },
    { name: 'provider.sort', description: t('docs.builderProviderSort') },
    { name: 'provider.max_price', description: t('docs.builderMaxPrice') },
    { name: 'provider.require_parameters', description: t('docs.builderRequireParameters') },
    { name: 'provider.data_collection / zdr', description: t('docs.builderDataPolicy') },
    { name: 'provider.preferred_min_throughput / preferred_max_latency', description: t('docs.builderProviderHealth') },
    { name: 'provider.enforce_distillable_text', description: t('docs.builderDistillableText') },
    { name: 'HTTP-Referer', description: t('docs.builderReferer') },
    { name: 'X-OpenRouter-Title', description: t('docs.builderTitle') },
  ]
}

// Integration tiers + recently shipped capabilities. This copy is kept inline
// and bilingual (en + zh-CN) rather than in the shared i18n dictionary so the
// docs route stays self-contained; it mirrors OpenRouter's four integration
// tiers and documents the just-shipped tool-calling, structured-output, and
// latest-alias features so they are discoverable from the docs page.
const integrationCopy = {
  en: {
    tiersLabel: 'Integration tiers',
    tiersEyebrow: 'Four ways to integrate',
    tiersTitle: 'Pick your integration tier',
    tiersBody:
      'Every tier hits the same OpenAI-compatible gateway at base_url + /v1 with an sk-agw_ key. Start with raw HTTP, graduate to a typed SDK, wire up agents and tools, or drop the gateway into an existing OpenAI codebase by changing two lines.',
    tiers: [
      {
        title: '1 · Raw HTTP API',
        body: 'Any language, any HTTP client. POST OpenAI-shaped JSON to /v1/chat/completions with a Bearer key.',
        code: `curl -X POST http://localhost:3000/v1/chat/completions \\
  -H "Authorization: Bearer sk-agw_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "openai/gpt-4.1-mini",
    "messages": [{"role": "user", "content": "Say hi"}]
  }'`,
      },
      {
        title: '2 · Client SDK',
        body: 'Use the official OpenAI client. Point base_url at the gateway and keep the rest of your code.',
        code: `from openai import OpenAI

client = OpenAI(
    api_key="sk-agw_...",
    base_url="http://localhost:3000/v1",
)

response = client.chat.completions.create(
    model="openai/gpt-4.1-mini",
    messages=[{"role": "user", "content": "Say hi"}],
)`,
      },
      {
        title: '3 · Agents & tools',
        body: 'Declare tools[] and tool_choice; the provider runs the loop and returns tool_calls[] for you to execute.',
        code: `client.chat.completions.create(
    model="anthropic/claude-sonnet-4",
    messages=[{"role": "user", "content": "Weather in Paris?"}],
    tools=[{
        "type": "function",
        "function": {
            "name": "get_weather",
            "parameters": {"type": "object",
                "properties": {"city": {"type": "string"}}},
        },
    }],
    tool_choice="auto",
)`,
      },
      {
        title: '4 · OpenAI drop-in',
        body: 'Already on OpenAI? Change base_url and the api_key. Same request and response shapes, plus gateway routing.',
        code: `# before
client = OpenAI(api_key="sk-...")

# after — gateway drop-in
client = OpenAI(
    api_key="sk-agw_...",
    base_url="http://localhost:3000/v1",
)`,
      },
    ],
    toolsTitle: 'Tool calling',
    toolsBody:
      'OpenAI-compatible tools[] and tool_choice are passed through per provider, so the upstream provider runs the tool loop. Anthropic is now supported alongside OpenAI-compatible providers.',
    toolsPoints: [
      'Send OpenAI-shaped tools[] (type:"function") and tool_choice ("auto", "none", "required", or a named function).',
      'Responses carry choices[].message.tool_calls[] with finish_reason "tool_calls" when the model wants a tool.',
      'Round-trip results with a role:"tool" follow-up message keyed by tool_call_id; the conversation continues normally.',
      'Pass-through model: the gateway normalizes shapes but the provider owns the tool-calling loop.',
    ],
    structuredTitle: 'Structured outputs',
    structuredBody:
      'Request response_format {type:"json_object"} or {type:"json_schema", json_schema:{schema}}. The gateway enforces conformance on the response, not just the request shape.',
    structuredPoints: [
      'Conformant responses are flagged with the header x-gateway-structured-output: verified.',
      'Non-conformant responses return a 502 OpenAI-style error (x-gateway-structured-output: rejected).',
      'Error codes: structured_output_not_json (unparseable) and structured_output_schema_mismatch (schema violation).',
      'Known limits: streaming responses are not enforced; the JSON-Schema check is a focused subset.',
    ],
    aliasTitle: 'Latest-model aliases',
    aliasBody:
      'Target the newest concrete model for a vendor or family without hard-coding a version. Resolution runs in the catalog layer before routing.',
    aliasPoints: [
      '~vendor/family-latest (OpenRouter tilde syntax) and the plain vendor/family-latest both resolve to the newest model.',
      'Examples: ~anthropic/claude-opus-latest, anthropic/claude-latest, and anthropic/latest.',
      'Every OpenAI-compatible surface (chat, responses, embeddings, text) inherits it.',
      'Unknown vendors or families fall through to the normal model_not_found behavior.',
    ],
    agentEyebrow: 'Agent SDK',
    agentTitle: 'Build agent loops on the gateway contract',
    agentBody:
      'Use the OpenAI-compatible SDK today as the runtime foundation for agents. The gateway owns routing, billing, BYOK, aliases, activity, and structured-output enforcement; your agent layer owns tool execution, state, retries, and user-facing recovery.',
    agentCards: [
      {
        title: 'Tool loop',
        body: 'Send tools[] and tool_choice with a chat request, execute returned tool_calls[] in your process, then append role:"tool" results and continue.',
      },
      {
        title: 'State',
        body: 'Persist messages, tool results, trace ids, and generation ids in your application. Use Activity and Billing evidence links for support handoff.',
      },
      {
        title: 'Routing controls',
        body: 'Apply provider.only, provider.ignore, max_price, data policy, BYOK credentials, and latest-model aliases per agent run.',
      },
      {
        title: 'Honest boundary',
        body: 'A standalone gateway-owned Agent SDK package is still planned; this guide documents the supported agent contract you can build on now.',
      },
    ],
    agentCode: `import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.AI_GATEWAY_API_KEY,
  baseURL: "http://localhost:3000/v1",
});

const tools = [{
  type: "function",
  function: {
    name: "lookup_order",
    description: "Find an order by id.",
    parameters: {
      type: "object",
      properties: { order_id: { type: "string" } },
      required: ["order_id"]
    }
  }
}];

const messages = [
  { role: "user", content: "Where is order A100?" }
];

const first = await client.chat.completions.create({
  model: "~openai/gpt-latest",
  messages,
  tools,
  tool_choice: "auto",
  provider: {
    allow_fallbacks: true,
    max_price: { prompt: "2", completion: "8" }
  }
});

const calls = first.choices[0]?.message?.tool_calls ?? [];
for (const call of calls) {
  const args = JSON.parse(call.function.arguments);
  const result = await lookupOrder(args.order_id);
  messages.push(first.choices[0].message);
  messages.push({
    role: "tool",
    tool_call_id: call.id,
    content: JSON.stringify(result)
  });
}

const final = await client.chat.completions.create({
  model: "~openai/gpt-latest",
  messages,
  response_format: { type: "json_object" }
});`,
    capabilityIndexEyebrow: 'Docs map',
    capabilityIndexTitle: 'OpenRouter-style capability index',
    capabilityIndexBody:
      'Jump from the first request into the advanced gateway surfaces. Planned or gated items are documented as contracts and entry points, not hidden claims of full runtime execution.',
    capabilityIndex: [
      { title: 'Quickstart', body: 'Create a key, set base_url to /v1, send app attribution headers, and make the first OpenAI-compatible request.', path: ['Create a workspace key', 'Add credits or payment coverage', 'Verify in Chat or Playground'], cta: 'Start quickstart', href: '#quickstart' },
      { title: 'Client SDK', body: 'Use the OpenAI Python or JavaScript clients with the gateway key and base URL.', path: ['Open SDK examples', 'Set baseURL to this gateway', 'Reuse OpenAI client calls'], cta: 'Open SDKs', href: '/sdk' },
      { title: 'Agent SDK', body: 'Current contract for tool loops, state, retries, routing controls, and support recovery while the standalone package remains planned.', path: ['Read the current contract', 'Use OpenAI-compatible transport', 'Keep tool state in your app'], cta: 'Read agent contract', href: '#agent-sdk' },
      { title: 'MCP', body: 'Expose gateway models and API keys to external tools through workspace flows; production connector packaging remains a follow-up.', path: ['Open Workspaces', 'Copy a scoped key', 'Configure the local tool'], cta: 'Read MCP guide', href: '#mcp' },
      { title: 'API Keys & Limits', body: 'OpenRouter-style key inspection shows per-key credit caps, usage windows, BYOK usage, and recovery paths for 402 or 429 errors.', path: ['Call /api/v1/key', 'Inspect limit_remaining', 'Open Billing or API Keys'], cta: 'Read key recovery', href: '#key-limit-recovery' },
      { title: 'Workspaces', body: 'Workspace membership, settings, preferences, and per-workspace API key scopes.', path: ['Create or select workspace', 'Invite members', 'Scope keys and budgets'], cta: 'Read Workspaces guide', href: '#workspaces' },
      { title: 'Presets', body: 'Reusable prompt and routing snapshots with append-only versions, rollback, lifecycle states, and audit events.', path: ['Create preset', 'Version changes', 'Designate release'], cta: 'Read presets guide', href: '#presets' },
      { title: 'Plugins', body: 'OpenRouter-compatible plugin schema for web search, web fetch, file parser, response healing, context compression, routing, and Fusion.', path: ['Pick plugin schema', 'Attach request tool config', 'Inspect response metadata'], cta: 'Read plugin schema guide', href: '#plugins' },
      { title: 'Structured Outputs', body: 'JSON object and JSON schema response_format enforcement with verified/rejected response headers.', path: ['Send response_format', 'Validate gateway headers', 'Handle rejected output'], cta: 'Read structured outputs', href: '#structured-outputs' },
      { title: 'Tool Calling', body: 'OpenAI-compatible tools[] and tool_choice pass-through with provider-owned tool loops and role:"tool" round trips.', path: ['Send tools[]', 'Execute returned tool call', 'Return role:"tool" result'], cta: 'Read tool calling', href: '#tool-calling' },
      { title: 'Message Transforms', body: 'Messages and Responses requests route through the shared chat runtime so auth, billing, BYOK, and usage evidence stay consistent.', path: ['Choose Messages or Responses', 'Reuse chat runtime auth', 'Inspect usage evidence'], cta: 'Read transform guide', href: '#message-transforms' },
      { title: 'ZDR', body: 'Zero-data-retention endpoint discovery and provider routing controls for privacy-sensitive requests.', path: ['Review provider ZDR support', 'Set data policy controls', 'Verify routed provider'], cta: 'Read ZDR', href: '#zdr' },
      { title: 'BYOK', body: 'Encrypted provider credential CRUD, BYOK usage split, provider filters, and transparent platform fee policy.', path: ['Check BYOK pricing policy', 'Choose provider filter', 'Monitor shared-credit fallback'], cta: 'Read BYOK guide', href: '#byok' },
      { title: 'Guardrails', body: 'OpenRouter-compatible guardrail APIs plus billing guardrail evidence for spend, key limits, and support review.', path: ['Set budgets and limits', 'Review guardrail APIs', 'Watch support evidence'], cta: 'Read guardrails guide', href: '#guardrails' },
      { title: 'Router Metadata', body: 'Expose selected route, routing policy, filtered routes, and support diagnostics for production debugging.', path: ['Send routing policy', 'Inspect selected provider', 'Save diagnostics'], cta: 'Read metadata', href: '#router-metadata' },
      { title: 'Logging/Broadcast', body: 'Workspace observability settings cover I/O logging, sampling, broadcast destinations, and data-discount logging controls.', path: ['Open settings', 'Choose sampling controls', 'Configure destinations'], cta: 'Read observability guide', href: '#logging-broadcast' },
      { title: 'Service Tiers', body: 'OpenRouter/OpenAI-compatible service_tier hints are accepted in the schema and preserved as routing intent.', path: ['Set service_tier', 'Treat as routing hint', 'Inspect response metadata'], cta: 'Read service tiers', href: '#service-tiers' },
    ],
    advancedGuidesEyebrow: 'Advanced guides',
    advancedGuidesTitle: 'Contracts behind the capability index',
    advancedGuidesBody:
      'These entries collect the advanced docs surfaces that OpenRouter developers expect. Each item names the request field, route, or setting to look for when moving from prototype to production.',
    advancedGuides: [
      { title: 'MCP', status: 'Planned connector', body: 'Use Workspaces as the current MCP handoff point for gateway keys, model discovery, and local tool setup. A packaged connector is tracked separately.', contract: '/dashboard · model catalog · API keys', cta: 'Read MCP guide', href: '#mcp' },
      { title: 'Message Transforms', status: 'Supported today', body: 'Messages and Responses APIs are transformed through the shared chat runtime so auth, routing, BYOK, billing, and usage evidence remain consistent.', contract: '/messages · /responses · /v1/chat/completions', cta: 'Read transform guide', href: '#message-transforms' },
      { title: 'Service Tiers', status: 'Schema hint', body: 'service_tier accepts OpenRouter/OpenAI-compatible hints such as auto, default, flex, priority, and scale. Unsupported provider behavior stays a routing hint.', contract: 'service_tier: auto | default | flex | priority | scale', cta: 'Read service tiers', href: '#service-tiers' },
	      { title: 'Logging/Broadcast', status: 'Partial controls', body: 'Workspace observability settings document I/O logging, sampling rates, broadcast destinations, and data-discount logging without exposing plaintext secrets.', contract: 'workspace observability settings · sampling · destinations', cta: 'Read observability guide', href: '#logging-broadcast' },
	      { title: 'Guardrails', status: 'Supported APIs', body: 'Guardrail APIs and billing guardrail evidence cover spend controls, key risk, and support-review queues before production launch.', contract: '/guardrails · /api/billing/guardrails', cta: 'Read guardrails guide', href: '#guardrails' },
	      { title: 'BYOK', status: 'Supported policy', body: 'BYOK docs cover encrypted provider credentials, provider filters, usage split, shared-credit fallback, and the transparent platform fee boundary.', contract: '/byok · provider.only · provider.ignore · BYOK fee policy', cta: 'Read BYOK guide', href: '#byok' },
	      { title: 'Presets', status: 'Supported APIs', body: 'Preset docs name the management API, append-only versions, lifecycle states, rollback path, and audit trail without claiming that one-off user prompts are stored.', contract: '/presets/{slug} · /api/presets · preset audit events', cta: 'Read presets guide', href: '#presets' },
	      { title: 'Plugins', status: 'Schema contract', body: 'Plugin docs expose the OpenRouter-compatible request schema ids and metadata boundary while packaged third-party connector distribution remains planned.', contract: 'plugins[] · web-search · response-healing · fusion', cta: 'Read plugin schema guide', href: '#plugins' },
	      { title: 'Fusion', status: 'Provider-aware runtime', body: 'The Fusion playground fans out across existing model routes, synthesizes successful answers, and records generation, measured cost, usage, and debit evidence. The openrouter:fusion server tool, structured judge JSON, and recursion-depth contract remain planned.', contract: 'npm run smoke:fusion-runtime · /fusion · generation/usage/debit evidence', cta: 'Read plugin schema guide', href: '#plugins' },
	    ],
  },
  'zh-CN': {
    tiersLabel: '集成层级',
    tiersEyebrow: '四种集成方式',
    tiersTitle: '选择你的集成层级',
    tiersBody:
      '每一层都指向同一个 OpenAI 兼容网关 base_url + /v1, 使用 sk-agw_ 密钥。可以从原始 HTTP 起步, 升级到类型化 SDK, 接入 agent 与工具调用, 或只改两行就把网关接入现有 OpenAI 代码。',
    tiers: [
      {
        title: '1 · 原始 HTTP API',
        body: '任意语言、任意 HTTP 客户端。用 Bearer 密钥向 /v1/chat/completions 发送 OpenAI 格式的 JSON。',
        code: `curl -X POST http://localhost:3000/v1/chat/completions \\
  -H "Authorization: Bearer sk-agw_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "openai/gpt-4.1-mini",
    "messages": [{"role": "user", "content": "Say hi"}]
  }'`,
      },
      {
        title: '2 · 客户端 SDK',
        body: '使用官方 OpenAI 客户端。把 base_url 指向网关, 其余代码保持不变。',
        code: `from openai import OpenAI

client = OpenAI(
    api_key="sk-agw_...",
    base_url="http://localhost:3000/v1",
)

response = client.chat.completions.create(
    model="openai/gpt-4.1-mini",
    messages=[{"role": "user", "content": "Say hi"}],
)`,
      },
      {
        title: '3 · Agent 与工具',
        body: '声明 tools[] 和 tool_choice; 由 provider 运行工具循环并返回 tool_calls[] 供你执行。',
        code: `client.chat.completions.create(
    model="anthropic/claude-sonnet-4",
    messages=[{"role": "user", "content": "Weather in Paris?"}],
    tools=[{
        "type": "function",
        "function": {
            "name": "get_weather",
            "parameters": {"type": "object",
                "properties": {"city": {"type": "string"}}},
        },
    }],
    tool_choice="auto",
)`,
      },
      {
        title: '4 · OpenAI 直接替换',
        body: '已经在用 OpenAI? 改 base_url 和 api_key 即可。请求与响应结构一致, 还附带网关路由能力。',
        code: `# 改造前
client = OpenAI(api_key="sk-...")

# 改造后 —— 网关直接替换
client = OpenAI(
    api_key="sk-agw_...",
    base_url="http://localhost:3000/v1",
)`,
      },
    ],
    toolsTitle: '工具调用 (Tool calling)',
    toolsBody:
      'OpenAI 兼容的 tools[] 与 tool_choice 按 provider 透传, 由上游 provider 运行工具循环。现已支持 Anthropic, 与其他 OpenAI 兼容 provider 并列。',
    toolsPoints: [
      '发送 OpenAI 格式的 tools[] (type:"function") 和 tool_choice ("auto"、"none"、"required" 或指定函数)。',
      '当模型需要调用工具时, 响应携带 choices[].message.tool_calls[], finish_reason 为 "tool_calls"。',
      '用 role:"tool" 的后续消息 (以 tool_call_id 关联) 回传结果, 对话照常继续。',
      '透传模型: 网关负责结构归一化, 工具循环由 provider 负责。',
    ],
    structuredTitle: '结构化输出 (Structured outputs)',
    structuredBody:
      '请求 response_format {type:"json_object"} 或 {type:"json_schema", json_schema:{schema}}。网关不仅校验请求结构, 还对响应强制执行一致性检查。',
    structuredPoints: [
      '一致的响应会带上响应头 x-gateway-structured-output: verified。',
      '不一致的响应返回 502 OpenAI 风格错误 (x-gateway-structured-output: rejected)。',
      '错误码: structured_output_not_json (无法解析) 与 structured_output_schema_mismatch (不满足 schema)。',
      '已知限制: 流式响应不做强制校验; JSON-Schema 检查为聚焦子集。',
    ],
    aliasTitle: '最新模型别名 (Latest-model aliases)',
    aliasBody:
      '无需写死版本即可指向某个 vendor 或 family 的最新具体模型。解析在路由之前于目录层完成。',
    aliasPoints: [
      '~vendor/family-latest (OpenRouter 波浪号语法) 与不带波浪号的 vendor/family-latest 都解析为最新模型。',
      '示例: ~anthropic/claude-opus-latest、anthropic/claude-latest 和 anthropic/latest。',
      '所有 OpenAI 兼容入口 (chat、responses、embeddings、text) 都继承该能力。',
      '未知 vendor 或 family 会回退到正常的 model_not_found 行为。',
    ],
    agentEyebrow: 'Agent SDK',
    agentTitle: '基于网关契约构建 Agent 循环',
    agentBody:
      '今天可以用 OpenAI 兼容 SDK 作为 agent 运行时基础。网关负责路由、计费、BYOK、别名、活动日志与结构化输出强制校验; 你的 agent 层负责工具执行、状态、重试和面向用户的恢复。',
    agentCards: [
      {
        title: '工具循环',
        body: '在 chat 请求中发送 tools[] 与 tool_choice, 在你的进程里执行返回的 tool_calls[], 再追加 role:"tool" 结果继续对话。',
      },
      {
        title: '状态',
        body: '在应用中持久化 messages、工具结果、trace id 与 generation id。支持交接时可使用 Activity 和 Billing 证据链接。',
      },
      {
        title: '路由控制',
        body: '每次 agent 运行都可应用 provider.only、provider.ignore、max_price、数据策略、BYOK 凭据和最新模型别名。',
      },
      {
        title: '诚实边界',
        body: '独立的网关自有 Agent SDK 包仍在计划中; 本指南记录的是现在可依赖的 agent 契约。',
      },
    ],
    agentCode: `import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.AI_GATEWAY_API_KEY,
  baseURL: "http://localhost:3000/v1",
});

const tools = [{
  type: "function",
  function: {
    name: "lookup_order",
    description: "Find an order by id.",
    parameters: {
      type: "object",
      properties: { order_id: { type: "string" } },
      required: ["order_id"]
    }
  }
}];

const messages = [
  { role: "user", content: "Where is order A100?" }
];

const first = await client.chat.completions.create({
  model: "~openai/gpt-latest",
  messages,
  tools,
  tool_choice: "auto",
  provider: {
    allow_fallbacks: true,
    max_price: { prompt: "2", completion: "8" }
  }
});

const calls = first.choices[0]?.message?.tool_calls ?? [];
for (const call of calls) {
  const args = JSON.parse(call.function.arguments);
  const result = await lookupOrder(args.order_id);
  messages.push(first.choices[0].message);
  messages.push({
    role: "tool",
    tool_call_id: call.id,
    content: JSON.stringify(result)
  });
}

const final = await client.chat.completions.create({
  model: "~openai/gpt-latest",
  messages,
  response_format: { type: "json_object" }
});`,
    capabilityIndexEyebrow: '文档地图',
    capabilityIndexTitle: 'OpenRouter 风格能力目录',
    capabilityIndexBody:
      '从首次请求跳到高级网关能力。计划中或受控的项目只表示契约和入口，不暗示完整运行时已经上线。',
    capabilityIndex: [
      { title: 'Quickstart', body: '创建密钥，把 base_url 指向 /v1，发送应用归因头，并完成首次 OpenAI 兼容请求。', path: ['创建工作区 Key', '补足余额或付款覆盖', '在 Chat 或 Playground 验证'], cta: '开始快速接入', href: '#quickstart' },
      { title: 'Client SDK', body: '使用 OpenAI Python 或 JavaScript 客户端，替换网关密钥和 base URL。', path: ['打开 SDK 示例', '把 baseURL 指到网关', '复用 OpenAI client 调用'], cta: '打开 SDK', href: '/sdk' },
      { title: 'Agent SDK', body: '当前支持工具循环、状态、重试、路由控制和支持恢复契约；独立 SDK 包仍是后续计划。', path: ['阅读当前契约', '使用 OpenAI 兼容传输', '在你的应用保存工具状态'], cta: '查看 Agent 契约', href: '#agent-sdk' },
      { title: 'MCP', body: '通过 Workspaces 流程把网关模型和 API key 暴露给外部工具；生产连接器打包仍是后续事项。', path: ['打开 Workspaces', '复制 scoped key', '配置本地工具'], cta: '查看 MCP 指南', href: '#mcp' },
      { title: 'API Keys & Limits', body: 'OpenRouter 风格 key 检查会展示单 key credit cap、用量窗口、BYOK 用量，以及 402 或 429 的恢复路径。', path: ['调用 /api/v1/key', '检查 limit_remaining', '打开 Billing 或 API Keys'], cta: '查看 Key 恢复', href: '#key-limit-recovery' },
      { title: 'Workspaces', body: '工作区成员、设置、偏好和按工作区划分的 API key 范围。', path: ['创建或选择工作区', '邀请成员', '限制 Key 与预算范围'], cta: '查看 Workspaces 指南', href: '#workspaces' },
      { title: 'Presets', body: '可复用 prompt 与路由快照，支持追加版本、回滚、生命周期状态和审计事件。', path: ['创建 preset', '追加版本', '指定发布版本'], cta: '查看预设指南', href: '#presets' },
      { title: 'Plugins', body: 'OpenRouter 兼容插件 schema，覆盖 web search、web fetch、file parser、response healing、context compression、routing 和 Fusion。', path: ['选择插件 schema', '挂到请求工具配置', '检查响应元数据'], cta: '查看插件 schema 指南', href: '#plugins' },
      { title: 'Structured Outputs', body: 'JSON object 和 JSON schema response_format 强制校验，并返回 verified/rejected 响应头。', path: ['发送 response_format', '验证网关响应头', '处理被拒输出'], cta: '查看结构化输出', href: '#structured-outputs' },
      { title: 'Tool Calling', body: 'OpenAI 兼容 tools[] 与 tool_choice 透传，由 provider 执行工具循环，并用 role:"tool" 回传结果。', path: ['发送 tools[]', '执行返回的 tool call', '用 role:"tool" 回传结果'], cta: '查看工具调用', href: '#tool-calling' },
      { title: 'Message Transforms', body: 'Messages 与 Responses 请求会经过共享 chat runtime，保证 auth、billing、BYOK 和 usage evidence 一致。', path: ['选择 Messages 或 Responses', '复用 chat runtime auth', '检查 usage evidence'], cta: '查看转换指南', href: '#message-transforms' },
      { title: 'ZDR', body: '零数据保留端点发现，以及面向隐私敏感请求的 provider 路由控制。', path: ['检查 Provider ZDR 支持', '设置数据策略控制', '验证实际路由 Provider'], cta: '查看 ZDR', href: '#zdr' },
      { title: 'BYOK', body: '加密 provider credential CRUD、BYOK 用量拆分、provider 过滤和透明平台费政策。', path: ['检查 BYOK 价格政策', '选择 provider filter', '观察 shared-credit fallback'], cta: '查看 BYOK 指南', href: '#byok' },
      { title: 'Guardrails', body: 'OpenRouter 兼容 guardrail API，以及 spend、key limit 和 support review 的 billing guardrail evidence。', path: ['设置预算和限制', '查看 guardrail API', '跟踪 support evidence'], cta: '查看 Guardrails 指南', href: '#guardrails' },
      { title: 'Router Metadata', body: '暴露 selected route、routing policy、filtered routes 和 support diagnostics，便于生产调试。', path: ['发送 routing policy', '检查选中 Provider', '保存诊断信息'], cta: '查看路由元数据', href: '#router-metadata' },
      { title: 'Logging/Broadcast', body: '工作区观测设置覆盖 I/O logging、sampling、broadcast destinations 和 data-discount logging 控制。', path: ['打开设置', '选择 sampling 控制', '配置 destinations'], cta: '查看观测指南', href: '#logging-broadcast' },
      { title: 'Service Tiers', body: 'OpenRouter/OpenAI 兼容 service_tier hint 已被 schema 接受，并作为路由意图保留。', path: ['设置 service_tier', '作为 routing hint 处理', '检查响应元数据'], cta: '查看服务层级', href: '#service-tiers' },
    ],
    advancedGuidesEyebrow: '高级指南',
    advancedGuidesTitle: '能力目录背后的契约',
    advancedGuidesBody:
      '这些条目整理 OpenRouter 开发者预期的高级文档入口。每项都标出从原型进入生产时需要查看的请求字段、路由或设置。',
    advancedGuides: [
      { title: 'MCP', status: '连接器计划中', body: '当前用 Workspaces 作为 MCP 交接点，用于网关密钥、模型发现和本地工具设置。打包连接器单独跟踪。', contract: '/dashboard · model catalog · API keys', cta: '查看 MCP 指南', href: '#mcp' },
      { title: 'Message Transforms', status: '当前支持', body: 'Messages 和 Responses API 会经过共享 chat runtime，保证 auth、routing、BYOK、billing 和 usage evidence 一致。', contract: '/messages · /responses · /v1/chat/completions', cta: '查看转换指南', href: '#message-transforms' },
      { title: 'Service Tiers', status: 'Schema hint', body: 'service_tier 接受 OpenRouter/OpenAI 兼容 hint，例如 auto、default、flex、priority、scale。未认证 provider 行为仍只是路由意图。', contract: 'service_tier: auto | default | flex | priority | scale', cta: '查看服务层级', href: '#service-tiers' },
	      { title: 'Logging/Broadcast', status: '部分控制', body: '工作区观测设置文档化 I/O logging、sampling rates、broadcast destinations 和 data-discount logging，不暴露明文密钥。', contract: 'workspace observability settings · sampling · destinations', cta: '查看观测指南', href: '#logging-broadcast' },
	      { title: 'Guardrails', status: 'API 已支持', body: 'Guardrail API 和 billing guardrail evidence 覆盖花费控制、key risk 和上线前 support-review queue。', contract: '/guardrails · /api/billing/guardrails', cta: '查看 Guardrails 指南', href: '#guardrails' },
	      { title: 'BYOK', status: '策略已支持', body: 'BYOK 文档覆盖加密 provider credential、provider filters、usage split、shared-credit fallback 和透明平台费边界。', contract: '/byok · provider.only · provider.ignore · BYOK fee policy', cta: '查看 BYOK 指南', href: '#byok' },
	      { title: 'Presets', status: 'API 已支持', body: 'Preset 文档标出管理 API、追加版本、生命周期状态、回滚路径和审计轨迹，同时不宣称会保存一次性用户 prompt。', contract: '/presets/{slug} · /api/presets · preset audit events', cta: '查看预设指南', href: '#presets' },
	      { title: 'Plugins', status: 'Schema 契约', body: '插件文档暴露 OpenRouter 兼容请求 schema id 和 metadata 边界；第三方连接器打包分发仍是计划中。', contract: 'plugins[] · web-search · response-healing · fusion', cta: '查看插件 schema 指南', href: '#plugins' },
	      { title: 'Fusion', status: 'Provider-aware runtime', body: 'Fusion playground 会并行调用现有模型路由、合成成功答案，并记录 generation、实测成本、usage 和 debit evidence。openrouter:fusion server tool、结构化 judge JSON 和 recursion-depth 契约仍在计划中。', contract: 'npm run smoke:fusion-runtime · /fusion · generation/usage/debit evidence', cta: '查看插件 schema 指南', href: '#plugins' },
	    ],
  },
} as const

// Navigation/scaffolding copy for the three-pane docs shell. Kept inline and
// bilingual (en + zh-CN) so the docs route stays self-contained and does not
// touch the large shared i18n dictionary. The section ids referenced here are
// the stable anchor targets rendered on the content sections above.
const docsNav = {
  en: {
    subnavLabel: 'Documentation sections',
    sidebarLabel: 'On this page sections',
    onThisPage: 'On this page',
    subnav: {
      docs: 'Docs',
      api: 'API Reference',
      clientSdk: 'Client SDKs',
      agentSdk: 'Agent SDK',
      cookbook: 'Cookbook',
    },
    integrateTitle: 'There are 4 ways to integrate',
    integrateCols: { method: 'Method', bestFor: 'Best for' },
    integrateRows: [
      {
        id: 'api',
        label: 'API',
        desc: 'Full control, any language, no dependencies.',
        to: '/api-reference' as const,
      },
      {
        id: 'sdk',
        label: 'Client SDKs',
        desc: 'Type-safe calls with minimal overhead.',
        to: '/sdk' as const,
      },
      {
        id: 'agent',
        label: 'Agent SDK',
        desc: 'Build agents with tool use, loops, and state.',
        hash: 'agent-sdk',
        to: '/docs' as const,
      },
      {
        id: 'drop-in',
        label: 'OpenAI drop-in',
        desc: 'Existing OpenAI apps can switch the base URL and API key.',
        hash: 'tiers',
        to: '/docs' as const,
      },
    ],
    groups: [
      {
        heading: 'Overview',
        items: [
          { id: 'overview', label: 'Overview' },
          { id: 'quickstart', label: 'Quickstart' },
          { id: 'tiers', label: 'Integration tiers' },
          { id: 'agent-sdk', label: 'Agent SDK' },
          { id: 'docs-capability-index', label: 'Capability index' },
          { id: 'advanced-guides', label: 'Advanced guides' },
        ],
      },
      {
        heading: 'Guides',
        items: [
          { id: 'journey', label: 'Developer journey' },
          { id: 'checklist', label: 'Production checklist' },
          { id: 'workspaces', label: 'Workspaces' },
          { id: 'mcp', label: 'MCP' },
          { id: 'byok', label: 'BYOK' },
        ],
      },
      {
        heading: 'Models & Routing',
        items: [
          { id: 'tool-calling', label: 'Tool calling' },
          { id: 'structured-outputs', label: 'Structured outputs' },
          { id: 'aliases', label: 'Latest-model aliases' },
          { id: 'message-transforms', label: 'Message transforms' },
          { id: 'router-metadata', label: 'Router metadata' },
          { id: 'zdr', label: 'Zero data retention' },
          { id: 'service-tiers', label: 'Service tiers' },
          { id: 'logging-broadcast', label: 'Logging/Broadcast' },
          { id: 'plugins', label: 'Plugins' },
          { id: 'guardrails', label: 'Guardrails' },
          { id: 'presets', label: 'Presets' },
          { id: 'request-builder', label: 'Request builder' },
          { id: 'routing', label: 'Routing presets' },
          { id: 'errors', label: 'Errors & headers' },
        ],
      },
    ],
  },
  'zh-CN': {
    subnavLabel: '文档分区',
    sidebarLabel: '本页分区',
    onThisPage: '本页目录',
    subnav: {
      docs: '文档',
      api: 'API 参考',
      clientSdk: '客户端 SDK',
      agentSdk: 'Agent SDK',
      cookbook: '示例手册',
    },
    integrateTitle: '有 4 种集成方式',
    integrateCols: { method: '方式', bestFor: '适用场景' },
    integrateRows: [
      {
        id: 'api',
        label: 'API',
        desc: '完全控制, 任意语言, 无需依赖。',
        to: '/api-reference' as const,
      },
      {
        id: 'sdk',
        label: '客户端 SDK',
        desc: '类型安全调用, 开销极小。',
        to: '/sdk' as const,
      },
      {
        id: 'agent',
        label: 'Agent SDK',
        desc: '构建带工具调用、循环与状态的 agent。',
        hash: 'agent-sdk',
        to: '/docs' as const,
      },
      {
        id: 'drop-in',
        label: 'OpenAI 直接替换',
        desc: '现有 OpenAI 应用只需替换 base URL 和 API key。',
        hash: 'tiers',
        to: '/docs' as const,
      },
    ],
    groups: [
      {
        heading: '概览',
        items: [
          { id: 'overview', label: '概览' },
          { id: 'quickstart', label: '快速开始' },
          { id: 'tiers', label: '集成层级' },
          { id: 'agent-sdk', label: 'Agent SDK' },
          { id: 'docs-capability-index', label: '能力目录' },
          { id: 'advanced-guides', label: '高级指南' },
        ],
      },
      {
        heading: '指南',
        items: [
          { id: 'journey', label: '开发者路径' },
          { id: 'checklist', label: '上线清单' },
          { id: 'workspaces', label: '工作空间' },
          { id: 'mcp', label: 'MCP' },
          { id: 'byok', label: 'BYOK' },
        ],
      },
      {
        heading: '模型与路由',
        items: [
          { id: 'tool-calling', label: '工具调用' },
          { id: 'structured-outputs', label: '结构化输出' },
          { id: 'aliases', label: '最新模型别名' },
          { id: 'message-transforms', label: '消息转换' },
          { id: 'router-metadata', label: '路由元数据' },
          { id: 'zdr', label: '零数据保留' },
          { id: 'service-tiers', label: '服务层级' },
          { id: 'logging-broadcast', label: '日志/广播' },
          { id: 'plugins', label: '插件' },
          { id: 'guardrails', label: '访问规则' },
          { id: 'presets', label: '预设' },
          { id: 'request-builder', label: '请求构建器' },
          { id: 'routing', label: '路由预设' },
          { id: 'errors', label: '错误与响应头' },
        ],
      },
    ],
  },
} as const

import { createFileRoute, Link } from '@tanstack/react-router'
import { useMemo, useState } from 'react'

import type { ProviderId } from '#/lib/ai/models'
import { useI18n } from '#/lib/i18n'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'
import {
  createPlaygroundSearch,
  emptyModelSearch,
  emptyPlaygroundSearch,
} from '#/lib/public-route-search'
import { getRoutingPreset, type RoutingPresetId } from '#/lib/routing-presets'

export const Route = createFileRoute('/examples')({
  head: () => ({
    links: [
      {
        href: '/examples',
        rel: 'canonical',
      },
      ...createLocaleAlternateLinks('/examples'),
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
      {
        title: 'WheelRouter Examples',
      },
      {
        name: 'description',
        content:
          'OpenAI-compatible examples for Python, JavaScript, curl, streaming, routing, privacy controls, model discovery, and app attribution.',
      },
      {
        property: 'og:title',
        content: 'WheelRouter Examples',
      },
      {
        property: 'og:description',
        content:
          'Drop-in examples for SDK migration, model routing, attribution headers, streaming, and production gateway checks.',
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
          about: ['OpenAI-compatible API', 'provider routing', 'app attribution'],
          description:
            'Developer examples for integrating WheelRouter through OpenAI-compatible SDKs, routing controls, streaming, and attribution headers.',
          isPartOf: {
            '@type': 'WebSite',
            name: 'WheelRouter',
          },
          name: 'WheelRouter Examples',
          url: '/examples',
        }),
      },
    ],
  }),
  validateSearch: (search: Record<string, unknown>) => ({
    category: parseExampleCategorySearch(search.category),
  }),
  component: ExamplesPage,
})

const baseUrl = 'http://localhost:3000/v1'

const exampleGroups = [
  {
    bodyKey: 'examples.groupSdkBody',
    titleKey: 'examples.groupSdk',
  },
  {
    bodyKey: 'examples.groupRoutingBody',
    titleKey: 'examples.groupRouting',
  },
  {
    bodyKey: 'examples.groupAttributionBody',
    titleKey: 'examples.groupAttribution',
  },
]

type ExampleProviderSort = 'price' | 'latency' | 'throughput'

type CodeExample = {
  allowFallbacks?: boolean
  bodyKey: string
  category: 'sdk' | 'routing' | 'attribution' | 'discovery'
  code: string
  dataCollection?: 'allow' | 'deny'
  model?: string
  providerOnly?: ProviderId
  providerSort?: ExampleProviderSort
  routingPreset?: RoutingPresetId
  stream?: boolean
  titleKey: string
  zeroDataRetention?: boolean
}

const codeExamples: Array<CodeExample> = [
  // Examples are intentionally data-driven so new compatibility scenarios can
  // be added without duplicating page markup or drifting from the API docs.
  {
    bodyKey: 'examples.pythonBody',
    category: 'sdk',
    code: `import os
from openai import OpenAI

client = OpenAI(
    api_key=os.environ["AI_GATEWAY_API_KEY"],
    base_url=os.getenv("AI_GATEWAY_BASE_URL", "${baseUrl}"),
)

response = client.chat.completions.create(
    model="openai/gpt-4.1-mini",
    messages=[
        {"role": "user", "content": "Explain AI gateways in one sentence."}
    ],
    max_tokens=80,
)

print(response.choices[0].message.content)`,
    model: 'openai/gpt-4.1-mini',
    providerOnly: 'openai',
    titleKey: 'examples.python',
  },
  {
    bodyKey: 'examples.javascriptBody',
    category: 'attribution',
    code: `import OpenAI from "openai"

const client = new OpenAI({
  apiKey: process.env.AI_GATEWAY_API_KEY,
  baseURL: process.env.AI_GATEWAY_BASE_URL ?? "${baseUrl}",
  defaultHeaders: {
    "HTTP-Referer": "https://your-app.example",
    "X-OpenRouter-Title": "Your App"
  }
})

const response = await client.chat.completions.create({
  model: "openai/gpt-4.1-mini",
  messages: [
    { role: "user", content: "Write a compact product tagline." },
  ],
  max_tokens: 80,
})

console.log(response.choices[0].message.content)`,
    model: 'openai/gpt-4.1-mini',
    providerOnly: 'openai',
    titleKey: 'examples.javascript',
  },
  {
    bodyKey: 'examples.curlBody',
    category: 'attribution',
    code: `curl --fail-with-body -X POST "\${AI_GATEWAY_BASE_URL:-${baseUrl}}/chat/completions" \\
  -H "Authorization: Bearer $AI_GATEWAY_API_KEY" \\
  -H "HTTP-Referer: https://your-app.example" \\
  -H "X-OpenRouter-Title: Your App" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "openai/gpt-4.1-mini",
    "messages": [
      {"role": "user", "content": "Say hi in one short sentence."}
    ],
    "max_tokens": 80
  }'`,
    model: 'openai/gpt-4.1-mini',
    providerOnly: 'openai',
    titleKey: 'examples.curl',
  },
  {
    bodyKey: 'examples.modelsBody',
    category: 'discovery',
    code: `curl --fail-with-body "\${AI_GATEWAY_BASE_URL:-${baseUrl}}/models" \\
  -H "Authorization: Bearer $AI_GATEWAY_API_KEY"`,
    titleKey: 'examples.models',
  },
  {
    bodyKey: 'examples.streamingBody',
    category: 'sdk',
    code: `stream = client.chat.completions.create(
    model="openai/gpt-4.1-mini",
    messages=[{"role": "user", "content": "Count to three."}],
    stream=True,
)

for chunk in stream:
    print(chunk.choices[0].delta.content or "", end="")`,
    model: 'openai/gpt-4.1-mini',
    providerOnly: 'openai',
    stream: true,
    titleKey: 'examples.streaming',
  },
  {
    bodyKey: 'examples.anthropicBody',
    category: 'routing',
    code: `response = client.chat.completions.create(
    model="anthropic/claude-sonnet-4",
    messages=[{"role": "user", "content": "Summarize this gateway."}],
    max_tokens=120,
)`,
    model: 'anthropic/claude-sonnet-4',
    providerOnly: 'anthropic',
    titleKey: 'examples.anthropic',
  },
  {
    bodyKey: 'examples.geminiBody',
    category: 'routing',
    code: `response = client.chat.completions.create(
    model="gemini/gemini-2.5-flash",
    messages=[{"role": "user", "content": "Write one product insight."}],
    max_tokens=120,
)`,
    model: 'gemini/gemini-2.5-flash',
    providerOnly: 'gemini',
    titleKey: 'examples.gemini',
  },
  {
    bodyKey: 'examples.fallbackBody',
    category: 'routing',
    code: `response = client.chat.completions.create(
    model="auto",
    models=["groq/latest", "gemini/latest", "openai/nitro"],
    provider={
        "sort": "price",
        "allow_fallbacks": True,
        "ignore": ["anthropic"],
    },
    messages=[{"role": "user", "content": "Say hi"}],
)`,
    allowFallbacks: true,
    model: 'auto',
    providerSort: 'price',
    routingPreset: 'cheapest',
    titleKey: 'examples.fallback',
  },
  {
    bodyKey: 'examples.privacyBody',
    category: 'routing',
    code: `response = client.chat.completions.create(
    model="auto",
    provider={
        "only": ["openai", "gemini"],
        "data_collection": "deny",
        "zdr": True,
        "require_parameters": True,
    },
    messages=[{"role": "user", "content": "Analyze this private note."}],
)`,
    dataCollection: 'deny',
    model: 'auto',
    providerOnly: 'openai',
    routingPreset: 'privacy',
    titleKey: 'examples.privacy',
    zeroDataRetention: true,
  },
  {
    bodyKey: 'examples.maxPriceBody',
    category: 'routing',
    code: `response = client.chat.completions.create(
    model="auto",
    provider={
        "sort": "price",
        "max_price": {
            "prompt": "1",
            "completion": "5",
        },
    },
    messages=[{"role": "user", "content": "Draft a short support reply."}],
)`,
    model: 'auto',
    providerSort: 'price',
    routingPreset: 'cheapest',
    titleKey: 'examples.maxPrice',
  },
  {
    bodyKey: 'examples.presetBody',
    category: 'routing',
    code: `curl --fail-with-body -X POST "\${AI_GATEWAY_APP_URL:-http://localhost:3000}/presets/support-agent/responses" \\
  -H "Authorization: Bearer $AI_GATEWAY_MANAGEMENT_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "openai/gpt-4.1-mini",
    "instructions": "You are a concise support assistant.",
    "temperature": 0.2,
    "provider": {
      "only": ["openai"],
      "allow_fallbacks": false
    },
    "input": "This one-off input is accepted for compatibility but is not stored."
  }'`,
    model: 'openai/gpt-4.1-mini',
    providerOnly: 'openai',
    titleKey: 'examples.preset',
  },
]

function ExamplesPage() {
  const { t } = useI18n()
  const search = Route.useSearch()
  const [category, setCategory] = useState<ExampleCategory>(search.category ?? 'all')
  const visibleExamples = useMemo(
    () =>
      codeExamples.filter((example) => {
        return category === 'all' || example.category === category
      }),
    [category],
  )
  const hasActiveFilters = category !== 'all'

  function updateCategory(nextCategory: ExampleCategory) {
    setCategory(nextCategory)
    syncExampleSearch(nextCategory)
  }

  function clearExampleFilters() {
    setCategory('all')
    syncExampleSearch('all')
  }

  return (
    <main className="docs-page">
      <section className="docs-hero">
        <p className="eyebrow">{t('examples.eyebrow')}</p>
        <h1>{t('examples.title')}</h1>
        <p className="muted">{t('examples.subtitle')}</p>
        <div className="home-actions">
          <Link className="button-link" to="/dashboard">
            {t('common.dashboard')}
          </Link>
          <Link className="button-link secondary" search={emptyModelSearch} to="/models">
            {t('common.models')}
          </Link>
          <Link className="button-link secondary" to="/docs">
            {t('common.docs')}
          </Link>
          <Link className="button-link secondary" search={emptyPlaygroundSearch} to="/playground">
            {t('common.playground')}
          </Link>
          <Link className="button-link secondary" to="/api-reference">
            {t('common.apiReference')}
          </Link>
        </div>
      </section>

      <section className="examples-overview">
        {exampleGroups.map((group) => (
          <article key={group.titleKey}>
            <span>{t(group.titleKey)}</span>
            <p>{t(group.bodyKey)}</p>
          </article>
        ))}
      </section>

      <section className="examples-recipes" aria-label={t('examples.recipeLabel')}>
        <div>
          <p className="eyebrow">{t('examples.recipeEyebrow')}</p>
          <h2>{t('examples.recipeTitle')}</h2>
          <p className="muted">{t('examples.recipeBody')}</p>
        </div>
        <div>
          {exampleRecipes(t).map((recipe) => (
            <article key={recipe.title}>
              <strong>{recipe.title}</strong>
              <p>{recipe.body}</p>
              {renderRecipeAction(recipe)}
            </article>
          ))}
        </div>
      </section>

      <section className="catalog-toolbar" aria-label="Example filters">
        <label>
          {t('apps.categoryFilter')}
          <select
            onChange={(event) => updateCategory(event.currentTarget.value as ExampleCategory)}
            value={category}
          >
            {exampleCategories.map((item) => (
              <option key={item} value={item}>
                {getExampleCategoryLabel(item, t)}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section className="catalog-filter-summary" aria-live="polite">
        <p>
          {t('examples.filterSummary')
            .replace('{visible}', visibleExamples.length.toString())
            .replace('{total}', codeExamples.length.toString())}
        </p>
        {hasActiveFilters ? (
          <button onClick={clearExampleFilters} type="button">
            {t('examples.clearFilters')}
          </button>
        ) : null}
      </section>

      <section className="docs-grid">
        {visibleExamples.map((example) => (
          <article className="example-card" key={example.titleKey}>
            <div>
              <h2>{t(example.titleKey)}</h2>
              <p className="muted">{t(example.bodyKey)}</p>
            </div>
            <pre className="code-sample">
              <code>{example.code}</code>
            </pre>
            {example.model ? (
              <div className="example-actions">
                <Link
                  className="button-link secondary"
                  search={playgroundSearchForExample(example)}
                  to="/playground"
                >
                  {t('examples.tryInPlayground')}
                </Link>
                <a className="button-link secondary" href={endpointExampleHref(example.model)}>
                  {t('examples.endpointJson')}
                </a>
              </div>
            ) : null}
          </article>
        ))}

        <article className="docs-wide">
          <h2>{t('examples.productionChecklist')}</h2>
          <p className="muted">{t('examples.productionChecklistBody')}</p>
          <div className="examples-checklist">
            {[
              'examples.checkKey',
              'examples.checkAttribution',
              'examples.checkCredits',
              'examples.checkFallback',
              'examples.checkUsage',
            ].map((item) => (
              <span key={item}>{t(item)}</span>
            ))}
          </div>
          <pre className="code-sample">
            <code>{`# 1. Create a WheelRouter key in Dashboard
# 2. Set AI_GATEWAY_API_KEY in your server environment
# 3. Send attribution headers for public app rankings
# 4. Start with model="auto" and provider fallbacks
# 5. Monitor credits, usage exports, and provider status`}</code>
          </pre>
        </article>
      </section>
    </main>
  )
}

const exampleCategories = ['all', 'sdk', 'routing', 'attribution', 'discovery'] as const
type ExampleCategory = (typeof exampleCategories)[number]
type ExampleRecipe = ReturnType<typeof exampleRecipes>[number]

function renderRecipeAction(recipe: ExampleRecipe) {
  if (recipe.to === '/examples') {
    return (
      <Link className="model-detail-link" search={{ category: recipe.category }} to="/examples">
        {recipe.action}
      </Link>
    )
  }

  if (recipe.to === '/playground') {
    return (
      <Link className="model-detail-link" search={recipe.search} to="/playground">
        {recipe.action}
      </Link>
    )
  }

  return null
}

function exampleRecipes(t: (key: string) => string) {
  // Cookbook recipes connect code snippets to jobs-to-be-done. This mirrors the
  // OpenRouter habit of giving developers a fast path from "what I need" to a
  // runnable request shape.
  return [
    {
      action: t('examples.recipeSdkAction'),
      body: t('examples.recipeSdkBody'),
      category: 'sdk',
      title: t('examples.recipeSdk'),
      to: '/examples',
    },
    {
      action: t('examples.recipeRoutingAction'),
      body: t('examples.recipeRoutingBody'),
      category: 'routing',
      title: t('examples.recipeRouting'),
      to: '/examples',
    },
    {
      action: t('examples.recipeLiveAction'),
      body: t('examples.recipeLiveBody'),
      search: createPlaygroundSearch({
        model: 'auto',
        providerSort: 'price',
        allowFallbacks: true,
      }),
      title: t('examples.recipeLive'),
      to: '/playground',
    },
  ] as const
}

function playgroundSearchForExample(example: CodeExample) {
  // Keep example handoff safe and shareable: pass only non-sensitive execution
  // settings. API keys, prompts, attribution headers, and copied code stay out
  // of the URL.
  const preset = getRoutingPreset(example.routingPreset)

  return createPlaygroundSearch({
    ...preset?.search,
    allowFallbacks: example.allowFallbacks,
    dataCollection: example.dataCollection,
    model: example.model,
    providerOnly: example.providerOnly,
    providerSort: example.providerSort,
    stream: example.stream,
    zeroDataRetention: example.zeroDataRetention,
  })
}

function endpointExampleHref(model: string) {
  // Runnable examples already name a model. Expose endpoint preflight metadata
  // alongside Playground handoff without putting prompts or API keys in URLs.
  return `/api/v1/models/${model}/endpoints`
}

function parseExampleCategorySearch(value: unknown): ExampleCategory | undefined {
  return exampleCategories.includes(value as ExampleCategory)
    ? (value as ExampleCategory)
    : undefined
}

function syncExampleSearch(category: ExampleCategory) {
  if (typeof window === 'undefined') {
    return
  }

  const url = new URL(window.location.href)
  if (category === 'all') {
    url.searchParams.delete('category')
  } else {
    url.searchParams.set('category', category)
  }

  // Examples are copy-paste surfaces. Keep filtered SDK/routing/attribution
  // views shareable without remounting the route while developers explore.
  window.history.replaceState(window.history.state, '', url)
}

function getExampleCategoryLabel(category: ExampleCategory, t: (key: string) => string) {
  switch (category) {
    case 'sdk':
      return t('examples.groupSdk')
    case 'routing':
      return t('examples.groupRouting')
    case 'attribution':
      return t('examples.groupAttribution')
    case 'discovery':
      return t('common.models')
    case 'all':
    default:
      return t('apps.allCategories')
  }
}

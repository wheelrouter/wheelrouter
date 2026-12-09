import { createFileRoute, Link } from '@tanstack/react-router'
import { Copy, Play, RotateCcw, Square } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import type { GatewayModel } from '#/lib/ai/models'
import { useCallableModels } from '#/lib/chat/use-callable-models'
import { ModelSelectionStatus } from '#/components/chat/ModelSelectionStatus'
import { gatewayProviders } from '#/lib/ai/providers'
import { useI18n } from '#/lib/i18n'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'
import { parseWorkspaceSearchId } from '#/lib/workspace-navigation'
import {
  emptyModelSearch,
  type PlaygroundProviderSort,
} from '#/lib/public-route-search'
import {
  buildFirstCallRecoveryItems,
  classifyFirstCallFailure,
  classifyProviderFailureRecovery,
  type FirstCallRecoveryItem,
  type ProviderFailureKind,
} from '#/lib/first-call-recovery'
import { routingPresets, type RoutingPreset } from '#/lib/routing-presets'
import { getGenerationPlaygroundRecovery } from '#/lib/usage'
import { createRoutingPresetProviderPayload } from '#/lib/routing-preset-request'
import {
  readChatCompletionStream,
  validateChatCompletionStream,
} from '#/lib/chat/use-chat-completion'
import {
  normalizeChatToolCalls,
  type ChatToolCall,
} from '#/lib/chat/tool-calls'
import {
  buildPlaygroundFailureRouteDiagnostics,
  buildPlaygroundFailureUsageHref,
  normalizePlaygroundFailureIdentifier,
  normalizePlaygroundRetryAfter,
  type PlaygroundFailureRouteDiagnostics,
  type PlaygroundRoutingDebug,
} from '#/lib/playground-failure-evidence'

type ChatMessage = {
  content: string
  role: 'assistant' | 'user'
  toolCalls?: Array<ChatToolCall>
}

type GatewayChatResponse = {
  choices?: Array<{
    message?: {
      content?: string | null
      tool_calls?: unknown
    }
  }>
  error?: {
    code?: string
    message?: string
    metadata?: {
      error_type?: string
    }
    param?: string | null
    type?: string
  }
  openrouter_metadata?: unknown
  usage?: {
    completion_tokens?: number
    prompt_tokens?: number
    total_tokens?: number
  }
}

type PlaygroundFailureRecovery = {
  object: 'playground_failure_recovery'
  dashboard_hrefs: {
    api_keys: '/dashboard#api-keys'
    create_scoped_key: '/dashboard#api-key-create'
    repair_key_scope: string
    usage: string
  }
  endpoint: '/v1/chat/completions'
  error_code: string
  error_type: string
  generation_id: string | null
  model: string
  next_fix: string
  next_actions: Array<
    | 'add_credits'
    | 'check_auto_top_up'
    | 'check_budget'
    | 'wait_then_retry'
    | 'select_allowed_model'
    | 'edit_key_scope'
    | 'create_new_scoped_key'
  >
  redaction: {
    api_key_included: false
    prompt_included: false
  }
  provider_failure_kind: ProviderFailureKind | null
  request_body_summary: {
    max_tokens: number
    model: string
    stream: boolean
    temperature: number
  }
  route_diagnostics: PlaygroundFailureRouteDiagnostics
  recovery_kind:
    | 'auth'
    | 'credits'
    | 'quota'
    | 'model_scope'
    | 'unknown'
  status: number
  retry_after: string | null
  retryable: boolean
}

type PlaygroundBillingRecoveryItem = {
  body: string
  code: string
  href: string
  key: FirstCallRecoveryItem['key']
  ready: boolean
  status: string
  title: string
}

type PlaygroundFirstSuccessEvidence = {
  object: 'playground_first_success_evidence'
  dashboard_hrefs: {
    api_keys: string
    billing: string
    usage: string
  }
  endpoint: '/v1/chat/completions'
  estimated_cost_usd: number | null
  generation_id: string | null
  model: string
  provider: string | null
  route_summary: string | null
  source: {
    fusion_recovery_retry: boolean
    scope_repair_retry: boolean
    scope_repair_status: 'saved' | null
    second_model_handoff: boolean
  }
  status: 'passed'
  upstream_model: string | null
  usage: GatewayChatResponse['usage'] | null
}

type PlaygroundFirstSuccessSupportHandoff = {
  object: 'playground_first_success_support_handoff'
  dashboard_hrefs: {
    api_keys: string
    billing_ledger: string
    usage_activity: string
  }
  evidence: PlaygroundFirstSuccessEvidence
  operator_checks: Array<string>
  redaction: {
    api_key_included: false
    prompt_included: false
  }
  request_body: ReturnType<typeof createPlaygroundRequestBody>
  request_headers: {
    authorization: 'Bearer sk-agw_...redacted'
    content_type: 'application/json'
    http_referer: string
    x_openrouter_title: string
  }
}

const playgroundFirstSuccessSupportHandoffStorageKey =
  'ai-gateway-playground-first-success-support-handoff'

const routingDebugHeaderNames = [
  'x-generation-id',
  'x-gateway-provider',
  'x-gateway-route-summary',
  'x-gateway-route-trace',
  'x-gateway-upstream-model',
  'x-gateway-route-attempts',
  'x-gateway-filtered-routes',
  'x-gateway-byok',
  'x-gateway-fallback-used',
  'x-upstream-status',
  'x-provider-attempts',
] as const

export const Route = createFileRoute('/playground')({
  head: () => {
    const description =
      'Interactive WheelRouter playground for testing OpenAI-compatible chat completions, streaming, routing controls, attribution headers, and copyable SDK snippets.'

    return {
      links: [
        {
          href: '/playground',
          rel: 'canonical',
        },
        ...createLocaleAlternateLinks('/playground'),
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
      ],
      meta: [
        {
          title: 'WheelRouter Playground',
        },
        {
          name: 'description',
          content: description,
        },
        {
          property: 'og:title',
          content: 'WheelRouter Playground',
        },
        {
          property: 'og:description',
          content: description,
        },
        {
          property: 'og:type',
          content: 'website',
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
            '@type': 'WebApplication',
            applicationCategory: 'DeveloperApplication',
            description,
            isPartOf: {
              '@type': 'WebSite',
              name: 'WheelRouter',
            },
            name: 'WheelRouter Playground',
            url: '/playground',
          }),
        },
      ],
    }
  },
  validateSearch: (search: Record<string, unknown>) => {
    const generation = parsePlaygroundGeneration(search.generation)
    const source = parsePlaygroundSource(search.source)

    return {
      max_input_price: parsePlaygroundNumber(search.max_input_price, {
        max: 100,
        min: 0,
        precision: 2,
      }),
      max_output_price: parsePlaygroundNumber(search.max_output_price, {
        max: 100,
        min: 0,
        precision: 2,
      }),
      allow_fallbacks: parsePlaygroundBoolean(search.allow_fallbacks),
      data_collection: parseDataCollection(search.data_collection),
      max_tokens: parsePlaygroundNumber(search.max_tokens, {
        max: 2048,
        min: 1,
      }),
      fusion_recovery: parseFusionRecovery(search.fusion_recovery),
      ...(generation ? { generation } : {}),
      model: parsePlaygroundModel(search.model),
      provider_only: parseProviderOnly(search.provider_only),
      provider_sort: parseProviderSort(search.provider_sort),
      scope_repair_status: parseScopeRepairStatus(search.scope_repair_status),
      ...(source ? { source } : {}),
      stream: parsePlaygroundBoolean(search.stream),
      temperature: parsePlaygroundNumber(search.temperature, {
        max: 2,
        min: 0,
        precision: 2,
      }),
      workspace_id: parseWorkspaceSearchId(search.workspace_id),
      zdr: parsePlaygroundBoolean(search.zdr),
    }
  },
  loaderDeps: ({ search }) => ({
    generation: search.generation ?? '',
    model: search.model ?? '',
    source: search.source ?? '',
  }),
  loader: ({ deps }) =>
    deps.source === 'activity' && deps.generation && deps.model
      ? getGenerationPlaygroundRecovery({
          data: { generationId: deps.generation, model: deps.model },
        })
      : Promise.resolve(null),
  component: PlaygroundPage,
})

function PlaygroundPage() {
  const activityRecovery = Route.useLoaderData()
  const { locale, t } = useI18n()
  const search = Route.useSearch()
  const workspaceId = search.workspace_id
  const catalog = useCallableModels(workspaceId)
  const [modelId, setModelId] = useState(search.model ?? defaultPlaygroundState.model)
  const [maxTokens, setMaxTokens] = useState(
    search.max_tokens ?? defaultPlaygroundState.maxTokens,
  )
  const [prompt, setPrompt] = useState('Say hi in one short sentence.')
  // Displayed gateway base URL. Seeded to the SSR value ('/v1' — window is
  // undefined on the server) and promoted to the absolute origin-based URL after
  // hydration, so the first client render matches the server HTML instead of
  // tripping a hydration mismatch. Event handlers still call readGatewayBaseUrl()
  // directly since they only run client-side (window is always present).
  const [displayBaseUrl, setDisplayBaseUrl] = useState('/v1')
  useEffect(() => {
    setDisplayBaseUrl(readGatewayBaseUrl())
  }, [])
  const [messages, setMessages] = useState<Array<ChatMessage>>([])
  const [appTitle, setAppTitle] = useState('WheelRouter Playground')
  const [appUrl, setAppUrl] = useState('http://localhost:3000')
  const [providerSort, setProviderSort] = useState(
    search.provider_sort ?? defaultPlaygroundState.providerSort,
  )
  const [providerOnly, setProviderOnly] = useState(
    search.provider_only ?? defaultPlaygroundState.providerOnly,
  )
  const [maxInputPrice, setMaxInputPrice] = useState(
    search.max_input_price ?? defaultPlaygroundState.maxInputPrice,
  )
  const [maxOutputPrice, setMaxOutputPrice] = useState(
    search.max_output_price ?? defaultPlaygroundState.maxOutputPrice,
  )
  const [allowFallbacks, setAllowFallbacks] = useState(
    search.allow_fallbacks ?? defaultPlaygroundState.allowFallbacks,
  )
  const [dataCollection, setDataCollection] = useState(
    search.data_collection ?? defaultPlaygroundState.dataCollection,
  )
  const [zeroDataRetention, setZeroDataRetention] = useState(
    search.zdr ?? defaultPlaygroundState.zeroDataRetention,
  )
  const [streaming, setStreaming] = useState(
    search.stream ?? defaultPlaygroundState.streaming,
  )
  const [temperature, setTemperature] = useState(
    search.temperature ?? defaultPlaygroundState.temperature,
  )
  const [isRunning, setIsRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null)
  const [lastUsage, setLastUsage] = useState<
    GatewayChatResponse['usage'] | null
  >(null)
  const [lastRoutingDebug, setLastRoutingDebug] =
    useState<PlaygroundRoutingDebug | null>(null)
  const [lastFirstSuccessEvidence, setLastFirstSuccessEvidence] =
    useState<PlaygroundFirstSuccessEvidence | null>(null)
  const [lastFailureRecovery, setLastFailureRecovery] =
    useState<PlaygroundFailureRecovery | null>(null)
  const [balanceMicroUsd, setBalanceMicroUsd] = useState<number | null>(null)
  const abortControllerRef = useRef<AbortController | null>(null)
  const copiedNoticeTimeoutRef = useRef<number | null>(null)
  const messagesEndRef = useRef<HTMLDivElement | null>(null)
  const selectedModel = useMemo(
    () => catalog.models.find((model) => model.id === modelId),
    [modelId, catalog.models],
  )
  const modelSelectionReady = catalog.status === 'ready' && Boolean(selectedModel)
  const activityRecoveryReady = Boolean(activityRecovery)
  const scopeRepairReturnReady = search.scope_repair_status === 'saved'
  const fusionRecoveryReady = search.fusion_recovery === '1'
  const dashboardKeyHandoffReady =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).has('handoff')
  const secondModelHandoffReady =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('handoff') ===
      'second_model'
  useEffect(
    () => () => {
      abortControllerRef.current?.abort()
    },
    [workspaceId],
  )
  const estimatedMaxCost = useMemo(() => {
    if (!selectedModel || selectedModel.provider === 'gateway') {
      return t('playground.billingRecoveryUnknown')
    }

    const inputCost = selectedModel.pricing.inputPerMillionUsd * 128
    const outputCost = selectedModel.pricing.outputPerMillionUsd * maxTokens

    return `$${((inputCost + outputCost) / 1_000_000).toFixed(6)}`
  }, [maxTokens, selectedModel, t])
  const estimatedLastRunCost = useMemo(() => {
    const costUsd = calculateUsageCostUsd(lastUsage, selectedModel)
    if (costUsd === null) {
      return null
    }

    return `$${costUsd.toFixed(6)}`
  }, [lastUsage, selectedModel])
  const playgroundBillingRecoveryItems = useMemo(
    () =>
      lastFailureRecovery
        ? buildPlaygroundBillingRecoveryItems({
            balanceMicroUsd,
            estimatedMaxCost,
            failure: lastFailureRecovery,
            t,
          })
        : [],
    [balanceMicroUsd, estimatedMaxCost, lastFailureRecovery, t],
  )

  useEffect(() => {
    window.localStorage.removeItem('ai-gateway-playground-key')
    window.sessionStorage.removeItem('ai-gateway-playground-key')

    return () => {
      if (copiedNoticeTimeoutRef.current) {
        window.clearTimeout(copiedNoticeTimeoutRef.current)
      }
    }
  }, [])

  useEffect(() => {
    void fetchPlaygroundBalance()
  }, [])

  async function fetchPlaygroundBalance() {
    try {
      const response = await fetch('/api/chat/balance')
      if (!response.ok) {
        return
      }

      const json = (await response.json()) as { balance_micro_usd?: number }
      if (typeof json.balance_micro_usd === 'number') {
        setBalanceMicroUsd(json.balance_micro_usd)
      }
    } catch {
      // Advisory only. Playground still works without a balance read.
    }
  }

  useEffect(() => {
    // Scroll after React paints so streaming chunks keep the latest assistant text in view.
    const animationFrame = window.requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({
        behavior: isRunning ? 'auto' : 'smooth',
        block: 'end',
      })
    })

    return () => window.cancelAnimationFrame(animationFrame)
  }, [isRunning, messages])

  async function runPrompt() {
    if (!modelSelectionReady) {
      setError(t('modelSelection.unavailable'))
      return
    }
    const trimmedPrompt = prompt.trim()

    if (!trimmedPrompt) {
      setError(t('playground.promptRequired'))
      return
    }

    setIsRunning(true)
    setError(null)
    setStatus(t('playground.running'))
    setLastUsage(null)
    setLastRoutingDebug(null)
    setLastFirstSuccessEvidence(null)
    setLastFailureRecovery(null)
    const abortController = new AbortController()
    abortControllerRef.current = abortController
    const assistantIndex = messages.length + 1
    setMessages((current) => [
      ...current,
      { role: 'user', content: trimmedPrompt },
      { role: 'assistant', content: streaming ? '' : t('playground.running') },
    ])
    void fetchPlaygroundBalance()

    try {
      const response = await fetch(
        workspaceId
          ? `/api/chat/completions?workspace_id=${encodeURIComponent(workspaceId)}`
          : '/api/chat/completions',
        {
          body: JSON.stringify(createRequestBody(trimmedPrompt)),
          credentials: 'same-origin',
          headers: {
            'content-type': 'application/json',
            'http-referer': appUrl,
            'x-openrouter-title': appTitle,
          },
          method: 'POST',
          signal: abortController.signal,
        },
      )

      if (!response.ok || !streaming) {
        const json = (await response.json()) as GatewayChatResponse
        const routingDebug = readPlaygroundRoutingDebug(response, json)
        setLastRoutingDebug(routingDebug)

        if (!response.ok) {
          setLastFailureRecovery(
            buildFailureRecovery({
              payload: json,
              retryAfter: response.headers.get('retry-after'),
              routingDebug,
              status: response.status,
            }),
          )
          throw new Error(json.error?.message ?? t('playground.requestFailed'))
        }

        const responseMessage = json.choices?.[0]?.message
        const toolCalls = normalizeChatToolCalls(responseMessage?.tool_calls)
        const content =
          responseMessage?.content ??
          (toolCalls.length > 0 ? '' : t('playground.emptyResponse'))
        replaceAssistantMessage(assistantIndex, content, toolCalls)
        setStatus(t('playground.completed'))
        const firstSuccessEvidence = buildFirstSuccessEvidence({
          routingDebug,
          usage: json.usage ?? null,
        })
        setLastUsage(json.usage ?? null)
        setLastFirstSuccessEvidence(firstSuccessEvidence)
        persistFirstSuccessSupportHandoff(firstSuccessEvidence)
        setPrompt('')
        return
      }

      if (!response.body) {
        throw new Error(t('playground.emptyResponse'))
      }

      const routingDebug = readPlaygroundRoutingDebug(response)
      setLastRoutingDebug(routingDebug)
      const streamResult = await readChatCompletionStream(response, {
        onContent: (content) => {
          replaceAssistantMessage(assistantIndex, content)
        },
        onToolCalls: (toolCalls) => {
          replaceAssistantToolCalls(assistantIndex, toolCalls)
        },
      })
      const streamValidation = validateChatCompletionStream(streamResult)

      if (!streamValidation.ok) {
        throw new Error(streamValidation.message)
      }

      if (!streamValidation.generation_id) {
        throw new Error('The completed stream did not include a generation ID.')
      }

      const usage = readPlaygroundUsage(streamResult.usage)
      setStatus(t('playground.completed'))
      const firstSuccessEvidence = buildFirstSuccessEvidence({
        routingDebug,
        usage,
      })
      setLastUsage(usage)
      setLastFirstSuccessEvidence(firstSuccessEvidence)
      persistFirstSuccessSupportHandoff(firstSuccessEvidence)
      setLastFailureRecovery(null)
      setPrompt('')
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === 'AbortError') {
        setStatus(t('playground.stopped'))
        appendAssistantMessage(assistantIndex, `\n\n${t('playground.stopped')}`)
        return
      }

      const message =
        caught instanceof Error ? caught.message : t('playground.requestFailed')
      setError(message)
      replaceAssistantMessage(
        assistantIndex,
        `${t('playground.requestFailed')}: ${message}`,
      )
    } finally {
      abortControllerRef.current = null
      setIsRunning(false)
      void fetchPlaygroundBalance()
    }
  }

  function stopGeneration() {
    abortControllerRef.current?.abort()
  }

  function appendAssistantMessage(index: number, chunk: string) {
    setMessages((current) =>
      current.map((message, messageIndex) =>
        messageIndex === index
          ? { ...message, content: `${message.content}${chunk}` }
          : message,
      ),
    )
  }

  function replaceAssistantMessage(
    index: number,
    content: string,
    toolCalls?: Array<ChatToolCall>,
  ) {
    setMessages((current) =>
      current.map((message, messageIndex) =>
        messageIndex === index
          ? {
              ...message,
              content,
              toolCalls: toolCalls ?? message.toolCalls,
            }
          : message,
      ),
    )
  }

  function replaceAssistantToolCalls(
    index: number,
    toolCalls: Array<ChatToolCall>,
  ) {
    setMessages((current) =>
      current.map((message, messageIndex) =>
        messageIndex === index ? { ...message, toolCalls } : message,
      ),
    )
  }

  function resetChat() {
    abortControllerRef.current?.abort()
    setMessages([])
    setError(null)
    setStatus(null)
    setLastUsage(null)
    setLastFirstSuccessEvidence(null)
    setPrompt('Say hi in one short sentence.')
  }

  function resetRequestSettings() {
    setModelId(defaultPlaygroundState.model)
    setMaxTokens(defaultPlaygroundState.maxTokens)
    setProviderSort(defaultPlaygroundState.providerSort)
    setProviderOnly(defaultPlaygroundState.providerOnly)
    setMaxInputPrice(defaultPlaygroundState.maxInputPrice)
    setMaxOutputPrice(defaultPlaygroundState.maxOutputPrice)
    setAllowFallbacks(defaultPlaygroundState.allowFallbacks)
    setDataCollection(defaultPlaygroundState.dataCollection)
    setZeroDataRetention(defaultPlaygroundState.zeroDataRetention)
    setStreaming(defaultPlaygroundState.streaming)
    setTemperature(defaultPlaygroundState.temperature)
    syncPlaygroundSearch(defaultPlaygroundState)
  }

  function readBoundedNumber(
    input: string,
    options: {
      fallback: number
      max: number
      min: number
      precision?: number
    },
  ) {
    const value = Number(input)

    if (!Number.isFinite(value)) {
      return options.fallback
    }

    const bounded = Math.min(options.max, Math.max(options.min, value))

    if (typeof options.precision === 'number') {
      return Number(bounded.toFixed(options.precision))
    }

    return Math.floor(bounded)
  }

  function syncCurrentPlaygroundSearch(
    overrides: Partial<typeof defaultPlaygroundState>,
  ) {
    syncPlaygroundSearch({
      maxInputPrice,
      maxOutputPrice,
      maxTokens,
      model: modelId,
      allowFallbacks,
      dataCollection,
      providerOnly,
      providerSort,
      streaming,
      temperature,
      zeroDataRetention,
      ...overrides,
    })
  }

  function createRequestBody(promptOverride = prompt) {
    // Keep this request shape aligned with Docs, Examples, and API Reference.
    // The playground is often the first copied integration path for users.
    return createPlaygroundRequestBody({
      allowFallbacks,
      dataCollection,
      maxTokens,
      maxInputPrice,
      maxOutputPrice,
      modelId,
      prompt: promptOverride || 'Say hi',
      providerOnly: providerOnly || undefined,
      providerSort,
      streaming,
      temperature,
      zeroDataRetention,
    })
  }

  function createRequestHeadersPreview() {
    // Keep the executable request transparent while never rendering the API key.
    return {
      authorization: 'Bearer <api-key>',
      'content-type': 'application/json',
      'http-referer': appUrl,
      'x-openrouter-title': appTitle,
    }
  }

  function applyRoutingPreset(preset: RoutingPreset) {
    const nextAllowFallbacks = preset.search.allowFallbacks ?? allowFallbacks
    const nextDataCollection = preset.search.dataCollection ?? dataCollection
    const nextMaxInputPrice = preset.search.maxInputPrice ?? maxInputPrice
    const nextMaxOutputPrice = preset.search.maxOutputPrice ?? maxOutputPrice
    const nextProviderSort =
      resolvePlaygroundProviderSortForUi(preset.search.providerSort) ?? providerSort
    const nextZeroDataRetention =
      preset.search.zeroDataRetention ?? zeroDataRetention

    setAllowFallbacks(nextAllowFallbacks)
    setDataCollection(nextDataCollection)
    setMaxInputPrice(nextMaxInputPrice)
    setMaxOutputPrice(nextMaxOutputPrice)
    setProviderSort(nextProviderSort)
    setZeroDataRetention(nextZeroDataRetention)
    syncCurrentPlaygroundSearch({
      allowFallbacks: nextAllowFallbacks,
      dataCollection: nextDataCollection,
      maxInputPrice: nextMaxInputPrice,
      maxOutputPrice: nextMaxOutputPrice,
      providerSort: nextProviderSort,
      zeroDataRetention: nextZeroDataRetention,
    })
  }

  function copySnippet(kind: 'curl' | 'fetch' | 'javascript' | 'python') {
    const body = createRequestBody()
    const origin = window.location.origin
    const bodyJson = JSON.stringify(body, null, 2)
    const fetchHeadersJson = JSON.stringify(
      {
        authorization: 'Bearer sk-agw_...',
        'content-type': 'application/json',
        'http-referer': appUrl,
        'x-openrouter-title': appTitle,
      },
      null,
      2,
    )
    const providerJson = JSON.stringify({ provider: body.provider }, null, 4).replaceAll(
      '\n',
      '\n    ',
    )
    const baseUrlJson = JSON.stringify(`${origin}/v1`)
    const appUrlJson = JSON.stringify(appUrl)
    const appTitleJson = JSON.stringify(appTitle)

    const curlCommand = streaming ? 'curl -N -X POST' : 'curl -X POST'
    const snippets = {
      curl: `${curlCommand} ${origin}/v1/chat/completions \\
  -H ${quoteShellSingle('Authorization: Bearer sk-agw_...')} \\
  -H ${quoteShellSingle(`HTTP-Referer: ${appUrl}`)} \\
  -H ${quoteShellSingle(`X-OpenRouter-Title: ${appTitle}`)} \\
  -H ${quoteShellSingle('Content-Type: application/json')} \\
  -d ${quoteShellSingle(bodyJson)}`,
      fetch: streaming
        ? `const response = await fetch(${JSON.stringify(`${origin}/v1/chat/completions`)}, {
  method: "POST",
  headers: ${fetchHeadersJson},
  body: JSON.stringify(${bodyJson})
})

if (!response.ok) {
  throw new Error(await response.text())
}

const reader = response.body?.getReader()
const decoder = new TextDecoder()
const write =
  typeof process !== "undefined" && process.stdout?.write
    ? (chunk) => process.stdout.write(chunk)
    : (chunk) => console.log(chunk)

while (reader) {
  const { done, value } = await reader.read()
  if (done) break
  write(decoder.decode(value, { stream: true }))
}

write(decoder.decode())`
        : `const response = await fetch(${JSON.stringify(`${origin}/v1/chat/completions`)}, {
  method: "POST",
  headers: ${fetchHeadersJson},
  body: JSON.stringify(${bodyJson})
})

if (!response.ok) {
  throw new Error(await response.text())
}

console.log(await response.json())`,
      javascript: streaming
        ? `import OpenAI from "openai"

const client = new OpenAI({
  apiKey: "sk-agw_...",
  baseURL: ${baseUrlJson},
  defaultHeaders: {
    "HTTP-Referer": ${appUrlJson},
    "X-OpenRouter-Title": ${appTitleJson}
  }
})

const stream = await client.chat.completions.create(${bodyJson})

for await (const chunk of stream) {
  process.stdout.write(chunk.choices[0]?.delta?.content ?? "")
}`
        : `import OpenAI from "openai"

const client = new OpenAI({
  apiKey: "sk-agw_...",
  baseURL: ${baseUrlJson},
  defaultHeaders: {
    "HTTP-Referer": ${appUrlJson},
    "X-OpenRouter-Title": ${appTitleJson}
  }
})

const response = await client.chat.completions.create(${bodyJson})

console.log(response.choices[0].message.content)`,
      python: streaming
        ? `from openai import OpenAI

client = OpenAI(
    api_key="sk-agw_...",
    base_url=${baseUrlJson},
    default_headers={
        "HTTP-Referer": ${appUrlJson},
        "X-OpenRouter-Title": ${appTitleJson},
    },
)

stream = client.chat.completions.create(
    model="${modelId}",
    messages=[{"role": "user", "content": ${JSON.stringify(prompt || 'Say hi')}}],
    max_tokens=${maxTokens},
    extra_body=${providerJson},
    stream=True,
    temperature=${temperature},
)

for chunk in stream:
    print(chunk.choices[0].delta.content or "", end="")`
        : `from openai import OpenAI

client = OpenAI(
    api_key="sk-agw_...",
    base_url=${baseUrlJson},
    default_headers={
        "HTTP-Referer": ${appUrlJson},
        "X-OpenRouter-Title": ${appTitleJson},
    },
)

response = client.chat.completions.create(
    model="${modelId}",
    messages=[{"role": "user", "content": ${JSON.stringify(prompt || 'Say hi')}}],
    max_tokens=${maxTokens},
    extra_body=${providerJson},
    temperature=${temperature},
)

print(response.choices[0].message.content)`,
    }

    copyToClipboard(snippets[kind])
  }

  function copyShareLink() {
    // The URL only carries non-sensitive playground settings. API keys,
    // prompts, and attribution headers remain in local component state.
    copyToClipboard(window.location.href)
  }

  function copyRequestJson() {
    // Copy the exact OpenAI-compatible body that Playground will send.
    // Headers and API keys are intentionally excluded from this JSON artifact.
    copyToClipboard(JSON.stringify(createRequestBody(), null, 2))
  }

  function copyProviderJson() {
    const { provider } = createRequestBody()
    copyToClipboard(JSON.stringify({ provider }, null, 2))
  }

  function copyRequestHeaders() {
    copyToClipboard(JSON.stringify(createRequestHeadersPreview(), null, 2))
  }

  function copyEnvSnippet() {
    // Keep environment snippets safe to paste into docs and tickets.
    // Users should replace the redacted key locally.
    copyToClipboard(`OPENAI_API_KEY=sk-agw_...\nOPENAI_BASE_URL=${readGatewayBaseUrl()}`)
  }

  function copySdkConfigJson() {
    copyToClipboard(
      JSON.stringify(
        {
          api_key: 'sk-agw_...',
          base_url: readGatewayBaseUrl(),
          default_headers: {
            'HTTP-Referer': appUrl,
            'X-OpenRouter-Title': appTitle,
          },
        },
        null,
        2,
      ),
    )
  }

  function copyUsageJson() {
    if (!lastUsage) {
      return
    }

    copyToClipboard(
      JSON.stringify(
        {
          model: modelId,
          usage: lastUsage,
          estimated_cost_usd: calculateUsageCostUsd(lastUsage, selectedModel),
          pricing_per_million_usd: selectedModel
            ? {
                input: selectedModel.pricing.inputPerMillionUsd,
                output: selectedModel.pricing.outputPerMillionUsd,
              }
            : null,
        },
        null,
        2,
      ),
    )
  }

  function buildFirstSuccessEvidence(input: {
    routingDebug: PlaygroundRoutingDebug
    usage: GatewayChatResponse['usage'] | null
  }): PlaygroundFirstSuccessEvidence {
    const headers = input.routingDebug.response_headers

    const evidence: PlaygroundFirstSuccessEvidence = {
      object: 'playground_first_success_evidence',
      dashboard_hrefs: {
        api_keys: '',
        billing: '',
        usage: '',
      },
      endpoint: '/v1/chat/completions',
      estimated_cost_usd: calculateUsageCostUsd(input.usage, selectedModel),
      generation_id: headers['x-generation-id'] ?? null,
      model: modelId,
      provider: headers['x-gateway-provider'] ?? selectedModel?.provider ?? null,
      route_summary: headers['x-gateway-route-summary'] ?? null,
      source: {
        fusion_recovery_retry: fusionRecoveryReady,
        scope_repair_retry: scopeRepairReturnReady,
        scope_repair_status: scopeRepairReturnReady ? 'saved' : null,
        second_model_handoff: secondModelHandoffReady,
      },
      status: 'passed',
      upstream_model: headers['x-gateway-upstream-model'] ?? null,
      usage: input.usage,
    }

    evidence.dashboard_hrefs = {
      api_keys: buildFirstSuccessDashboardHref(evidence, 'api-keys'),
      billing: buildFirstSuccessDashboardHref(evidence, 'billing'),
      usage: buildFirstSuccessDashboardHref(evidence, 'usage'),
    }

    return evidence
  }

  function buildFailureRecovery(input: {
    payload: GatewayChatResponse
    retryAfter: string | null
    routingDebug: PlaygroundRoutingDebug
    status: number
  }): PlaygroundFailureRecovery | null {
    const errorCode = input.payload.error?.code ?? ''
    const errorType =
      input.payload.error?.metadata?.error_type ?? input.payload.error?.type ?? ''
    const message = input.payload.error?.message ?? t('playground.requestFailed')
    const recoveryKind = classifyPlaygroundFailure({
      errorCode,
      errorType,
      message,
      status: input.status,
    })
    const retryAfter = normalizePlaygroundRetryAfter(input.retryAfter)
    const providerFailure = classifyProviderFailureRecovery({
      errorCode,
      errorType,
      httpStatus: input.status,
      providerRequestId: null,
      retryAfter,
    })
    const generationId =
      input.routingDebug.response_headers['x-generation-id'] ?? null

    return {
      object: 'playground_failure_recovery',
      dashboard_hrefs: {
        api_keys: '/dashboard#api-keys',
        create_scoped_key: '/dashboard#api-key-create',
        repair_key_scope: buildDashboardScopeRepairHref(modelId),
        usage: buildPlaygroundFailureUsageHref(generationId),
      },
      endpoint: '/v1/chat/completions',
      error_code: normalizePlaygroundFailureIdentifier(errorCode),
      error_type: normalizePlaygroundFailureIdentifier(errorType),
      generation_id: generationId,
      model: modelId,
      next_fix: buildPlaygroundFailureNextFix(
        recoveryKind,
        providerFailure.provider_failure_kind,
        providerFailure.retry_after,
        t,
      ),
      next_actions: buildPlaygroundFailureNextActions(
        recoveryKind,
        providerFailure.provider_failure_kind,
      ),
      provider_failure_kind: providerFailure.provider_failure_kind,
      redaction: {
        api_key_included: false,
        prompt_included: false,
      },
      request_body_summary: {
        max_tokens: maxTokens,
        model: modelId,
        stream: streaming,
        temperature,
      },
      route_diagnostics: buildPlaygroundFailureRouteDiagnostics(
        input.routingDebug,
      ),
      recovery_kind: recoveryKind,
      status: input.status,
      retry_after: providerFailure.retry_after,
      retryable: providerFailure.retryable,
    }
  }

  function copyFirstSuccessEvidenceJson() {
    if (!lastFirstSuccessEvidence) {
      return
    }

    copyToClipboard(
      JSON.stringify(
        {
          ...lastFirstSuccessEvidence,
          copied_at: new Date().toISOString(),
          page_url: window.location.href,
        },
        null,
        2,
      ),
    )
  }

  function classifyPlaygroundFailure(input: {
    errorCode: string
    errorType: string
    message: string
    status: number
  }): PlaygroundFailureRecovery['recovery_kind'] {
    const kind = classifyFirstCallFailure({
      errorCode: input.errorCode,
      errorType: input.errorType,
      httpStatus: input.status,
      message: input.message,
    })

    return kind === 'model' ? 'model_scope' : kind
  }

  function buildPlaygroundFailureNextActions(
    kind: PlaygroundFailureRecovery['recovery_kind'],
    providerKind: ProviderFailureKind | null,
  ): PlaygroundFailureRecovery['next_actions'] {
    if (providerKind === 'rate_limit') {
      return ['wait_then_retry', 'check_budget']
    }

    if (kind === 'credits') {
      return ['add_credits', 'check_auto_top_up', 'check_budget']
    }

    if (kind === 'quota') {
      return ['check_budget', 'edit_key_scope', 'create_new_scoped_key']
    }

    if (kind === 'model_scope') {
      return ['select_allowed_model', 'edit_key_scope', 'create_new_scoped_key']
    }

    return ['select_allowed_model', 'add_credits', 'check_budget']
  }

  function buildPlaygroundFailureNextFix(
    kind: PlaygroundFailureRecovery['recovery_kind'],
    providerKind: ProviderFailureKind | null,
    retryAfter: string | null,
    translate: typeof t,
  ) {
    if (providerKind) {
      return translate(`playground.providerFailureNextFix.${providerKind}`).replace(
        '{retry_after}',
        retryAfter ?? 'n/a',
      )
    }

    return translate(`playground.failureNextFix.${kind}`)
  }

  function buildPlaygroundBillingRecoveryItems(input: {
    balanceMicroUsd: number | null
    estimatedMaxCost: string
    failure: PlaygroundFailureRecovery
    t: (key: string) => string
  }): Array<PlaygroundBillingRecoveryItem> {
    return buildFirstCallRecoveryItems({
      balanceMicroUsd: input.balanceMicroUsd,
      copy: {
        actionNeeded: input.t('playground.billingRecoveryNeedsAction'),
        autoTopUpNeedsAction: input.t('playground.billingRecoveryAutoTopUpBody'),
        autoTopUpReady: input.t('playground.billingRecoveryAutoTopUpBody'),
        autoTopUpTitle: input.t('playground.billingRecoveryAutoTopUpTitle'),
        budgetNeedsAction: input.t('playground.billingRecoveryBudgetNeedsAction'),
        budgetReady: input.t('playground.billingRecoveryBudgetReady'),
        budgetTitle: input.t('playground.billingRecoveryBudgetTitle'),
        byokNeedsAction: input.t('playground.billingRecoveryByokNeedsAction'),
        byokReady: input.t('playground.billingRecoveryByokReady'),
        byokTitle: input.t('playground.billingRecoveryByokTitle'),
        creditsNeedsAction: input.t('playground.billingRecoveryCreditsNeedsAction'),
        creditsReady: input.t('playground.billingRecoveryCreditsReady'),
        creditsTitle: input.t('playground.billingRecoveryCreditsTitle'),
        modelNeedsAction: input.t('playground.billingRecoveryModelNeedsAction'),
        modelReady: input.t('playground.billingRecoveryModelReady'),
        modelTitle: input.t('playground.billingRecoveryModelTitle'),
        ready: input.t('playground.billingRecoveryReady'),
        review: input.t('playground.billingRecoveryReview'),
        usageNeedsAction: input.t('playground.billingRecoveryUsageNeedsAction'),
        usageReady: input.t('playground.billingRecoveryUsageReady'),
        usageTitle: input.t('playground.billingRecoveryUsageTitle'),
        unknown: input.t('playground.billingRecoveryUnknown'),
      },
      costEstimateMicroUsd: readUsdDisplayAsMicroUsd(input.estimatedMaxCost),
      recoveryKind:
        input.failure.provider_failure_kind === 'rate_limit'
          ? 'unknown'
          : input.failure.recovery_kind === 'model_scope'
          ? 'model'
          : input.failure.recovery_kind,
    })
  }

  function readUsdDisplayAsMicroUsd(value: string) {
    const parsed = Number(value.replace(/[^0-9.]/g, ''))
    return Number.isFinite(parsed) ? Math.round(parsed * 1_000_000) : null
  }

  function copyFailureRecoveryJson() {
    if (!lastFailureRecovery) {
      return
    }

    copyToClipboard(
      JSON.stringify(
        {
          ...lastFailureRecovery,
          copied_at: new Date().toISOString(),
          page_path: '/playground',
        },
        null,
        2,
      ),
    )
  }

  function buildFirstSuccessSupportHandoff(
    evidence = lastFirstSuccessEvidence,
  ): PlaygroundFirstSuccessSupportHandoff | null {
    if (!evidence) {
      return null
    }

    return {
      object: 'playground_first_success_support_handoff',
      dashboard_hrefs: {
        api_keys: evidence.dashboard_hrefs.api_keys,
        billing_ledger: evidence.dashboard_hrefs.billing,
        usage_activity: evidence.dashboard_hrefs.usage,
      },
      evidence,
      operator_checks: [
        'Confirm /api/onboarding/readiness returned status=ready before this run.',
        'Confirm /v1/chat/completions returned object=chat.completion for the copied request_body.',
        'Confirm Dashboard receipt links show the generation_id, usage, billing, and API key evidence.',
        'Confirm the API key and raw prompt are not present in this handoff payload.',
      ],
      redaction: {
        api_key_included: false,
        prompt_included: false,
      },
      request_body: createRequestBody('Say hi in one short sentence.'),
      request_headers: {
        authorization: 'Bearer sk-agw_...redacted',
        content_type: 'application/json',
        http_referer: appUrl,
        x_openrouter_title: appTitle,
      },
    }
  }

  function persistFirstSuccessSupportHandoff(
    evidence: PlaygroundFirstSuccessEvidence,
  ) {
    const handoff = buildFirstSuccessSupportHandoff(evidence)
    if (!handoff || typeof window === 'undefined') {
      return
    }

    try {
      window.localStorage.setItem(
        playgroundFirstSuccessSupportHandoffStorageKey,
        JSON.stringify({
          ...handoff,
          copied_at: new Date().toISOString(),
          page_url: window.location.href,
        }),
      )
    } catch {
      // Browser storage can be disabled; the visible evidence panel still works.
    }
  }

  function copyFirstSuccessSupportHandoffJson() {
    const handoff = buildFirstSuccessSupportHandoff()
    if (!handoff) {
      return
    }

    copyToClipboard(
      JSON.stringify(
        {
          ...handoff,
          copied_at: new Date().toISOString(),
          page_url: window.location.href,
        },
        null,
        2,
      ),
    )
  }

  function copyDebugReport() {
    copyToClipboard(
      JSON.stringify(
        {
          generated_at: new Date().toISOString(),
          locale,
          page_url: window.location.href,
          endpoint: `${readGatewayBaseUrl()}/chat/completions`,
          model: modelId,
          headers: createRequestHeadersPreview(),
          request: createRequestBody(),
          settings: {
            max_input_price: maxInputPrice,
            max_output_price: maxOutputPrice,
            provider_only: providerOnly || null,
            provider_sort: providerSort,
            allow_fallbacks: allowFallbacks,
            data_collection: dataCollection,
            stream: streaming,
            temperature,
            zdr: zeroDataRetention,
          },
          last_response: lastUsage
            ? {
                usage: lastUsage,
                estimated_cost_usd: calculateUsageCostUsd(
                  lastUsage,
                  selectedModel,
                ),
              }
            : null,
          route_diagnostics: lastRoutingDebug,
        },
        null,
        2,
      ),
    )
  }

  function copyGatewayBaseUrl() {
    copyToClipboard(readGatewayBaseUrl())
  }

  function copyChatEndpoint() {
    copyToClipboard(`${readGatewayBaseUrl()}/chat/completions`)
  }

  function copySelectedModelId() {
    copyToClipboard(modelId)
  }

  function copyToClipboard(value: string) {
    void navigator.clipboard
      .writeText(value)
      .then(() => {
        setCopiedNotice(t('playground.copied'))
        if (copiedNoticeTimeoutRef.current) {
          window.clearTimeout(copiedNoticeTimeoutRef.current)
        }
        copiedNoticeTimeoutRef.current = window.setTimeout(() => {
          setCopiedNotice(null)
          copiedNoticeTimeoutRef.current = null
        }, 1800)
      })
      .catch(() => setCopiedNotice(t('playground.copyFailed')))
  }

  return (
    <main className="playground-page">
      <section className="docs-hero playground-hero">
        <p className="eyebrow">{t('playground.eyebrow')}</p>
        <h1>{t('playground.title')}</h1>
        <p className="muted">{t('playground.subtitle')}</p>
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
          <Link className="button-link secondary" to="/api-reference">
            {t('common.apiReference')}
          </Link>
          <a className="button-link secondary" href="/openapi.json">
            OpenAPI JSON
          </a>
          <a className="button-link secondary" href="/openapi.yaml">
            OpenAPI YAML
          </a>
        </div>
      </section>

      {activityRecoveryReady ? (
        <section
          className="playground-first-success-support"
          data-playground-activity-generation-recovery="server-fact"
        >
          <p className="eyebrow">{t('playground.activityRecoveryEyebrow')}</p>
          <h2>{t('playground.activityRecoveryTitle')}</h2>
          <p className="muted">{t('playground.activityRecoveryBody')}</p>
          <dl>
            <div>
              <dt>{t('playground.activityRecoveryGeneration')}</dt>
              <dd>{activityRecovery?.generation_id}</dd>
            </div>
            <div>
              <dt>{t('playground.activityRecoveryModel')}</dt>
              <dd>{activityRecovery?.model}</dd>
            </div>
          </dl>
          <a
            className="button-link secondary"
            href={`/activity?generation=${encodeURIComponent(
              activityRecovery?.generation_id ?? '',
            )}`}
          >
            {t('playground.activityRecoveryBack')}
          </a>
        </section>
      ) : null}

      <section className="playground-shell">
        <aside className="playground-controls">
          {dashboardKeyHandoffReady && !secondModelHandoffReady ? (
            <div
              className="playground-dashboard-first-run"
              data-playground-dashboard-first-run="ready"
            >
              <span>{t('playground.dashboardFirstRunEyebrow')}</span>
              <strong>{t('playground.dashboardFirstRunTitle')}</strong>
              <p>{t('playground.dashboardFirstRunBody')}</p>
              <dl>
                <div>
                  <dt>{t('playground.dashboardFirstRunModel')}</dt>
                  <dd>{modelId}</dd>
                </div>
                <div>
                  <dt>{t('playground.dashboardFirstRunEndpoint')}</dt>
                  <dd>/v1/chat/completions</dd>
                </div>
              </dl>
              <div>
                <button
                  className="button-link"
                  disabled={isRunning || !modelSelectionReady}
                  onClick={() => void runPrompt()}
                  type="button"
                >
                  <Play size={16} />
                  {isRunning
                    ? t('playground.running')
                    : t('playground.dashboardFirstRunRun')}
                </button>
                <button
                  className="button-link secondary"
                  onClick={copyRequestJson}
                  type="button"
                >
                  <Copy size={16} />
                  {t('playground.dashboardFirstRunCopyRequest')}
                </button>
              </div>
            </div>
          ) : null}

          {dashboardKeyHandoffReady && secondModelHandoffReady ? (
            <div
              className="playground-dashboard-second-model"
              data-playground-dashboard-second-model="ready"
            >
              <span>{t('playground.dashboardSecondModelEyebrow')}</span>
              <strong>{t('playground.dashboardSecondModelTitle')}</strong>
              <p>{t('playground.dashboardSecondModelBody')}</p>
              <dl>
                <div>
                  <dt>{t('playground.dashboardSecondModelModel')}</dt>
                  <dd>{modelId}</dd>
                </div>
                <div>
                  <dt>{t('playground.dashboardSecondModelEndpoint')}</dt>
                  <dd>/v1/chat/completions</dd>
                </div>
              </dl>
              <div>
                <button
                  className="button-link"
                  disabled={isRunning || !modelSelectionReady}
                  onClick={() => void runPrompt()}
                  type="button"
                >
                  <Play size={16} />
                  {isRunning
                    ? t('playground.running')
                    : t('playground.dashboardSecondModelRun')}
                </button>
                <button
                  className="button-link secondary"
                  onClick={copyRequestJson}
                  type="button"
                >
                  <Copy size={16} />
                  {t('playground.dashboardSecondModelCopyRequest')}
                </button>
              </div>
            </div>
          ) : null}

          {scopeRepairReturnReady ? (
            <div
              className="playground-scope-repair-return"
              data-playground-scope-repair-return="saved"
            >
              <span>{t('playground.scopeRepairReturnEyebrow')}</span>
              <strong>{t('playground.scopeRepairReturnTitle')}</strong>
              <p>{t('playground.scopeRepairReturnBody')}</p>
              <dl>
                <div>
                  <dt>{t('playground.scopeRepairReturnModel')}</dt>
                  <dd>{modelId}</dd>
                </div>
                <div>
                  <dt>{t('playground.scopeRepairReturnEndpoint')}</dt>
                  <dd>/v1/chat/completions</dd>
                </div>
              </dl>
              <div>
                <button
                  className="button-link"
                  disabled={isRunning || !modelSelectionReady}
                  onClick={() => void runPrompt()}
                  type="button"
                >
                  <Play size={16} />
                  {isRunning
                    ? t('playground.running')
                    : t('playground.scopeRepairReturnRun')}
                </button>
                <button
                  className="button-link secondary"
                  onClick={copyRequestJson}
                  type="button"
                >
                  <Copy size={16} />
                  {t('playground.scopeRepairReturnCopyRequest')}
                </button>
              </div>
            </div>
          ) : null}

          {fusionRecoveryReady ? (
            <div
              className="playground-fusion-recovery-return"
              data-playground-fusion-recovery-return="ready"
            >
              <span>{t('playground.fusionRecoveryEyebrow')}</span>
              <strong>{t('playground.fusionRecoveryTitle')}</strong>
              <p>{t('playground.fusionRecoveryBody')}</p>
              <dl>
                <div>
                  <dt>{t('playground.fusionRecoveryModel')}</dt>
                  <dd>{modelId}</dd>
                </div>
                <div>
                  <dt>{t('playground.fusionRecoveryProvider')}</dt>
                  <dd>{providerOnly || t('playground.providerAny')}</dd>
                </div>
              </dl>
              <div>
                <button
                  className="button-link"
                  disabled={isRunning || !modelSelectionReady}
                  onClick={() => void runPrompt()}
                  type="button"
                >
                  <Play size={16} />
                  {isRunning
                    ? t('playground.running')
                    : t('playground.fusionRecoveryRun')}
                </button>
                <button
                  className="button-link secondary"
                  onClick={copyDebugReport}
                  type="button"
                >
                  <Copy size={16} />
                  {t('playground.fusionRecoveryCopyDebug')}
                </button>
              </div>
            </div>
          ) : null}

          <label htmlFor="playground-model">
            {t('playground.model')}
            <select
              disabled={catalog.status !== 'ready'}
              id="playground-model"
              onChange={(event) => {
                const nextModel = event.currentTarget.value
                setModelId(nextModel)
                syncCurrentPlaygroundSearch({ model: nextModel })
              }}
              value={modelId}
            >
              {!selectedModel && modelId ? (
                <option disabled value={modelId}>{modelId}</option>
              ) : null}
              {catalog.models.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.id}
                </option>
              ))}
            </select>
          </label>

          <ModelSelectionStatus catalog={catalog} unavailableIds={!selectedModel && modelId ? [modelId] : []} />

          {selectedModel ? (
            <dl className="playground-model-meta">
              <div><dt>{t('playground.model')}</dt><dd>{selectedModel.name}</dd></div>
              <div>
                <dt>{t('models.provider')}</dt>
                <dd>{selectedModel.provider}</dd>
              </div>
              <div>
                <dt>{t('models.context')}</dt>
                <dd>{selectedModel.capabilities.contextWindow.toLocaleString()}</dd>
              </div>
              <div>
                <dt>{t('models.input')}</dt>
                <dd>{selectedModel.provider === 'gateway' ? t('playground.billingRecoveryUnknown') : `$${selectedModel.pricing.inputPerMillionUsd}/M`}</dd>
              </div>
              <div>
                <dt>{t('models.output')}</dt>
                <dd>{selectedModel.provider === 'gateway' ? t('playground.billingRecoveryUnknown') : `$${selectedModel.pricing.outputPerMillionUsd}/M`}</dd>
              </div>
            </dl>
          ) : null}

          <section className="playground-request-summary">
            <p className="eyebrow">{t('playground.requestSummary')}</p>
            <dl>
              <div>
                <dt>{t('playground.baseUrl')}</dt>
                <dd className="playground-copyable-value">
                  <code>{displayBaseUrl}</code>
                  <button
                    aria-label={t('playground.copyBaseUrl')}
                    onClick={copyGatewayBaseUrl}
                    type="button"
                  >
                    <Copy size={14} />
                    {t('common.copy')}
                  </button>
                </dd>
              </div>
              <div>
                <dt>{t('playground.chatEndpoint')}</dt>
                <dd className="playground-copyable-value">
                  <code>/chat/completions</code>
                  <button
                    aria-label={t('playground.copyChatEndpoint')}
                    onClick={copyChatEndpoint}
                    type="button"
                  >
                    <Copy size={14} />
                    {t('common.copy')}
                  </button>
                </dd>
              </div>
              <div>
                <dt>{t('playground.model')}</dt>
                <dd className="playground-copyable-value">
                  <code>{modelId}</code>
                  <button
                    aria-label={t('playground.copyModelId')}
                    onClick={copySelectedModelId}
                    type="button"
                  >
                    <Copy size={14} />
                    {t('common.copy')}
                  </button>
                </dd>
              </div>
              <div>
                <dt>{t('playground.estimatedMaxCost')}</dt>
                <dd>{estimatedMaxCost}</dd>
              </div>
              <div>
                <dt>{t('playground.maxTokens')}</dt>
                <dd>{maxTokens}</dd>
              </div>
              <div>
                <dt>{t('playground.temperature')}</dt>
                <dd>{temperature}</dd>
              </div>
              <div>
                <dt>{t('playground.streaming')}</dt>
                <dd>
                  {streaming ? t('playground.fallbacksOn') : t('playground.fallbacksOff')}
                </dd>
              </div>
              <div>
                <dt>{t('playground.providerSort')}</dt>
                <dd>{providerSort}</dd>
              </div>
              <div>
                <dt>{t('playground.maxInputPrice')}</dt>
                <dd>${maxInputPrice}/M</dd>
              </div>
              <div>
                <dt>{t('playground.maxOutputPrice')}</dt>
                <dd>${maxOutputPrice}/M</dd>
              </div>
              <div>
                <dt>{t('playground.providerOnly')}</dt>
                <dd>{providerOnly || t('playground.providerAny')}</dd>
              </div>
              <div>
                <dt>{t('playground.fallbacks')}</dt>
                <dd>
                  {allowFallbacks
                    ? t('playground.fallbacksOn')
                    : t('playground.fallbacksOff')}
                </dd>
              </div>
              <div>
                <dt>{t('playground.dataPolicy')}</dt>
                <dd>
                  {dataCollection === 'deny'
                    ? t('playground.dataDeny')
                    : t('playground.dataAllow')}
                </dd>
              </div>
              <div>
                <dt>{t('playground.zdr')}</dt>
                <dd>
                  {zeroDataRetention ? t('playground.zdrOn') : t('playground.zdrOff')}
                </dd>
              </div>
            </dl>
          </section>

          <details className="playground-request-preview">
            <summary>{t('playground.requestPreview')}</summary>
            <p>{t('playground.headersPreview')}</p>
            <pre>{JSON.stringify(createRequestHeadersPreview(), null, 2)}</pre>
            <p>{t('playground.bodyPreview')}</p>
            <pre>{JSON.stringify(createRequestBody(), null, 2)}</pre>
          </details>

          <div className="playground-params">
            <label htmlFor="playground-max-tokens">
              {t('playground.maxTokens')}
              <input
                id="playground-max-tokens"
                inputMode="numeric"
                max={2048}
                min={1}
                onChange={(event) => {
                  const nextMaxTokens = readBoundedNumber(event.currentTarget.value, {
                    fallback: 160,
                    max: 2048,
                    min: 1,
                  })
                  setMaxTokens(nextMaxTokens)
                  syncCurrentPlaygroundSearch({ maxTokens: nextMaxTokens })
                }}
                type="number"
                value={maxTokens}
              />
            </label>

            <label htmlFor="playground-temperature">
              {t('playground.temperature')}
              <input
                id="playground-temperature"
                max={2}
                min={0}
                onChange={(event) => {
                  const nextTemperature = readBoundedNumber(event.currentTarget.value, {
                    fallback: 0.7,
                    max: 2,
                    min: 0,
                    precision: 2,
                  })
                  setTemperature(nextTemperature)
                  syncCurrentPlaygroundSearch({ temperature: nextTemperature })
                }}
                step={0.1}
                type="number"
                value={temperature}
              />
            </label>
          </div>

          <label htmlFor="playground-routing-preset">
            {t('playground.routingPreset')}
            <select
              id="playground-routing-preset"
              onChange={(event) => {
                const preset = routingPresets.find(
                  (item) => item.id === event.currentTarget.value,
                )
                if (preset) {
                  applyRoutingPreset(preset)
                }
                event.currentTarget.value = ''
              }}
              value=""
            >
              <option value="">{t('playground.routingPresetCustom')}</option>
              {routingPresets.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {t(preset.labelKey)}
                </option>
              ))}
            </select>
          </label>

          <label htmlFor="playground-provider-sort">
            {t('playground.providerSort')}
            <select
              id="playground-provider-sort"
              onChange={(event) => {
                const nextProviderSort = event.currentTarget
                  .value as PlaygroundProviderSort
                setProviderSort(nextProviderSort)
                syncCurrentPlaygroundSearch({ providerSort: nextProviderSort })
              }}
              value={providerSort}
            >
              <option value="price">{t('playground.sortPrice')}</option>
              <option value="latency">{t('playground.sortLatency')}</option>
              <option value="throughput">{t('playground.sortThroughput')}</option>
            </select>
          </label>

          <label htmlFor="playground-provider-only">
            {t('playground.providerOnly')}
            <select
              id="playground-provider-only"
              onChange={(event) => {
                const nextProviderOnly = event.currentTarget.value
                setProviderOnly(nextProviderOnly)
                syncCurrentPlaygroundSearch({ providerOnly: nextProviderOnly })
              }}
              value={providerOnly}
            >
              <option value="">{t('playground.providerAny')}</option>
              {gatewayProviders.map((provider) => (
                <option key={provider.id} value={provider.id}>
                  {provider.name}
                </option>
              ))}
            </select>
          </label>

          <label htmlFor="playground-data-collection">
            {t('playground.dataPolicy')}
            <select
              id="playground-data-collection"
              onChange={(event) => {
                const nextDataCollection = event.currentTarget.value as DataCollection
                setDataCollection(nextDataCollection)
                syncCurrentPlaygroundSearch({ dataCollection: nextDataCollection })
              }}
              value={dataCollection}
            >
              <option value="allow">{t('playground.dataAllow')}</option>
              <option value="deny">{t('playground.dataDeny')}</option>
            </select>
          </label>

          <div className="playground-policy-toggles">
            <label className="playground-toggle">
              <input
                checked={allowFallbacks}
                onChange={(event) => {
                  const nextAllowFallbacks = event.currentTarget.checked
                  setAllowFallbacks(nextAllowFallbacks)
                  syncCurrentPlaygroundSearch({ allowFallbacks: nextAllowFallbacks })
                }}
                type="checkbox"
              />
              <span>{t('playground.fallbacks')}</span>
            </label>

            <label className="playground-toggle">
              <input
                checked={zeroDataRetention}
                onChange={(event) => {
                  const nextZeroDataRetention = event.currentTarget.checked
                  setZeroDataRetention(nextZeroDataRetention)
                  syncCurrentPlaygroundSearch({
                    zeroDataRetention: nextZeroDataRetention,
                  })
                }}
                type="checkbox"
              />
              <span>{t('playground.zdr')}</span>
            </label>
          </div>

          <div className="playground-params">
            <label htmlFor="playground-max-input-price">
              {t('playground.maxInputPrice')}
              <input
                id="playground-max-input-price"
                min={0}
                onChange={(event) => {
                  const nextMaxInputPrice = readBoundedNumber(event.currentTarget.value, {
                    fallback: 1,
                    max: 100,
                    min: 0,
                    precision: 2,
                  })
                  setMaxInputPrice(nextMaxInputPrice)
                  syncCurrentPlaygroundSearch({ maxInputPrice: nextMaxInputPrice })
                }}
                step={0.1}
                type="number"
                value={maxInputPrice}
              />
            </label>

            <label htmlFor="playground-max-output-price">
              {t('playground.maxOutputPrice')}
              <input
                id="playground-max-output-price"
                min={0}
                onChange={(event) => {
                  const nextMaxOutputPrice = readBoundedNumber(event.currentTarget.value, {
                    fallback: 5,
                    max: 100,
                    min: 0,
                    precision: 2,
                  })
                  setMaxOutputPrice(nextMaxOutputPrice)
                  syncCurrentPlaygroundSearch({ maxOutputPrice: nextMaxOutputPrice })
                }}
                step={0.1}
                type="number"
                value={maxOutputPrice}
              />
            </label>
          </div>

          <div className="playground-attribution">
            <label htmlFor="playground-app-url">
              {t('playground.appUrl')}
              <input
                id="playground-app-url"
                onChange={(event) => setAppUrl(event.currentTarget.value)}
                type="url"
                value={appUrl}
              />
            </label>
            <label htmlFor="playground-app-title">
              {t('playground.appTitle')}
              <input
                id="playground-app-title"
                onChange={(event) => setAppTitle(event.currentTarget.value)}
                type="text"
                value={appTitle}
              />
            </label>
          </div>

          <label className="playground-toggle">
            <input
              checked={streaming}
              onChange={(event) => {
                const nextStreaming = event.currentTarget.checked
                setStreaming(nextStreaming)
                syncCurrentPlaygroundSearch({ streaming: nextStreaming })
              }}
              type="checkbox"
            />
            <span>{t('playground.streaming')}</span>
          </label>

          <div className="playground-reset-actions">
            <button onClick={resetChat} type="button">
              <RotateCcw size={16} />
              {t('playground.reset')}
            </button>
            <button onClick={resetRequestSettings} type="button">
              <RotateCcw size={16} />
              {t('playground.resetSettings')}
            </button>
          </div>
        </aside>

        <section className="playground-chat" aria-label="Chat playground">
          <div
            aria-busy={isRunning}
            aria-live="polite"
            aria-relevant="additions text"
            className="playground-messages"
            data-playground-transcript="true"
            role="log"
          >
            {messages.length === 0 ? (
              <div className="playground-empty">
                <h2>{t('playground.emptyTitle')}</h2>
                <p>{t('playground.emptyBody')}</p>
              </div>
            ) : (
              messages.map((message, index) => (
                <article
                  className={`playground-message ${message.role}`}
                  key={`${message.role}-${index}`}
                >
                  <span>{message.role}</span>
                  {message.content ? <p>{message.content}</p> : null}
                  {message.toolCalls?.length ? (
                    <div
                      aria-label="Requested tool calls"
                      className="playground-tool-calls"
                    >
                      {message.toolCalls.map((toolCall) => (
                        <section
                          aria-labelledby={`playground-tool-${index}-${toolCall.index}`}
                          data-playground-tool-call={toolCall.id}
                          data-tool-status="requested"
                          key={`${toolCall.id}-${toolCall.index}`}
                        >
                          <strong
                            id={`playground-tool-${index}-${toolCall.index}`}
                          >
                            {toolCall.function.name}
                          </strong>
                          <span role="status">Requested</span>
                          <details>
                            <summary>Arguments</summary>
                            <pre
                              aria-label={`${toolCall.function.name} tool arguments`}
                              tabIndex={0}
                            >
                              {formatToolArguments(
                                toolCall.function.arguments,
                              )}
                            </pre>
                          </details>
                        </section>
                      ))}
                    </div>
                  ) : null}
                  {!message.content && !message.toolCalls?.length ? (
                    <p>{t('playground.waitingForStream')}</p>
                  ) : null}
                </article>
              ))
            )}
            <div aria-hidden="true" ref={messagesEndRef} />
          </div>

          {error ? <p className="playground-error">{error}</p> : null}

          {lastFailureRecovery ? (
            <section
              className="playground-failure-recovery"
              data-playground-failure-recovery={
                lastFailureRecovery.object
              }
              data-playground-failure-recovery-kind={
                lastFailureRecovery.recovery_kind
              }
              data-playground-provider-failure-kind={
                lastFailureRecovery.provider_failure_kind ?? 'none'
              }
              data-playground-model-scope-failure-recovery={
                lastFailureRecovery.recovery_kind === 'model_scope'
                  ? 'model_not_allowed'
                  : undefined
              }
            >
              <div>
                <span>{t('playground.failureRecoveryEyebrow')}</span>
                <strong>{t('playground.failureRecoveryTitle')}</strong>
                <p>{t('playground.failureRecoveryBody')}</p>
                <p
                  className="playground-failure-next-fix"
                  data-playground-failure-next-fix="true"
                >
                  <span>{t('playground.failureNextFixLabel')}</span>
                  {lastFailureRecovery.next_fix}
                </p>
              </div>
              <dl>
                <div>
                  <dt>{t('playground.modelScopeFailureModel')}</dt>
                  <dd>
                    <code>{lastFailureRecovery.model}</code>
                  </dd>
                </div>
                <div>
                  <dt>{t('playground.modelScopeFailureStatus')}</dt>
                  <dd>{lastFailureRecovery.status}</dd>
                </div>
                <div>
                  <dt>{t('playground.modelScopeFailureEndpoint')}</dt>
                  <dd>{lastFailureRecovery.endpoint}</dd>
                </div>
                <div>
                  <dt>{t('playground.failureRecoveryCode')}</dt>
                  <dd>
                    {lastFailureRecovery.recovery_kind === 'model_scope'
                      ? lastFailureRecovery.error_code || 'model_not_allowed'
                      : lastFailureRecovery.error_code || 'unknown'}
                  </dd>
                </div>
                <div>
                  <dt>{t('playground.failureRecoveryGenerationId')}</dt>
                  <dd>{lastFailureRecovery.generation_id ?? 'n/a'}</dd>
                </div>
                <div>
                  <dt>{t('playground.failureRecoveryRouteAttempts')}</dt>
                  <dd>
                    {lastFailureRecovery.route_diagnostics.attempts?.length ??
                      'n/a'}
                  </dd>
                </div>
                <div>
                  <dt>{t('playground.failureRecoveryRetryAfter')}</dt>
                  <dd>{lastFailureRecovery.retry_after ?? 'n/a'}</dd>
                </div>
                <div>
                  <dt>{t('playground.failureRecoveryRetryable')}</dt>
                  <dd>{lastFailureRecovery.retryable ? 'true' : 'false'}</dd>
                </div>
              </dl>
              <div
                className="playground-billing-recovery"
                data-playground-billing-recovery="true"
              >
                <div>
                  <strong>{t('playground.billingRecoveryTitle')}</strong>
                  <p>{t('playground.billingRecoveryBody')}</p>
                </div>
                <div className="playground-billing-recovery-items">
                  {playgroundBillingRecoveryItems.map((item) => (
                    <a
                      className={`playground-billing-recovery-item ${
                        item.ready ? 'is-ready' : 'needs-action'
                      }`}
                      data-playground-billing-recovery-item={item.key}
                      href={item.href}
                      key={item.key}
                    >
                      <span>{item.status}</span>
                      <strong>{item.title}</strong>
                      <code>{item.code}</code>
                      <p>{item.body}</p>
                    </a>
                  ))}
                </div>
              </div>
              <ul>
                <li>{t('playground.modelScopeFailureActionSelect')}</li>
                <li>{t('playground.modelScopeFailureActionEdit')}</li>
                <li>{t('playground.modelScopeFailureActionCreate')}</li>
              </ul>
              <div>
                <a
                  data-playground-failure-usage-evidence="true"
                  href={lastFailureRecovery.dashboard_hrefs.usage}
                >
                  {t('playground.failureRecoveryUsageEvidence')}
                </a>
                <a href={lastFailureRecovery.dashboard_hrefs.repair_key_scope}>
                  {t('playground.modelScopeFailureRepairKey')}
                </a>
                <Link to="/dashboard" hash="api-key-create">
                  {t('playground.modelScopeFailureCreateKey')}
                </Link>
                <button onClick={copyFailureRecoveryJson} type="button">
                  <Copy size={14} />
                  {t('playground.modelScopeFailureCopy')}
                </button>
              </div>
            </section>
          ) : null}

          {status ? <p className="playground-status">{status}</p> : null}

          {lastUsage ? (
            <p
              aria-atomic="true"
              aria-live="polite"
              className="playground-usage"
              data-playground-streaming-usage="ready"
              role="status"
            >
              <span>
                {t('playground.usage')}: {t('playground.promptTokens')}{' '}
                {formatUsageTokenCount(lastUsage.prompt_tokens)} /{' '}
                {t('playground.completionTokens')}{' '}
                {formatUsageTokenCount(lastUsage.completion_tokens)} /{' '}
                {t('playground.totalTokens')}{' '}
                {formatUsageTokenCount(lastUsage.total_tokens)}
                {estimatedLastRunCost
                  ? ` / ${t('playground.estimatedRunCost')} ${estimatedLastRunCost}`
                  : ''}
              </span>
              <button onClick={copyUsageJson} type="button">
                <Copy size={14} />
                {t('playground.copyUsage')}
              </button>
            </p>
          ) : null}

          {lastFirstSuccessEvidence ? (
            <section
              className="playground-first-success-evidence"
              data-playground-first-success-evidence="ready"
            >
              <div>
                <span>{t('playground.firstSuccessEvidenceEyebrow')}</span>
                <strong>{t('playground.firstSuccessEvidenceTitle')}</strong>
                <p>{t('playground.firstSuccessEvidenceBody')}</p>
              </div>
              <dl>
                <div>
                  <dt>{t('playground.firstSuccessGeneration')}</dt>
                  <dd>{lastFirstSuccessEvidence.generation_id ?? 'n/a'}</dd>
                </div>
                <div>
                  <dt>{t('playground.firstSuccessProvider')}</dt>
                  <dd>{lastFirstSuccessEvidence.provider ?? 'n/a'}</dd>
                </div>
                <div>
                  <dt>{t('playground.firstSuccessRoute')}</dt>
                  <dd>{lastFirstSuccessEvidence.route_summary ?? 'n/a'}</dd>
                </div>
                <div>
                  <dt>{t('playground.firstSuccessCost')}</dt>
                  <dd>
                    {lastFirstSuccessEvidence.estimated_cost_usd === null
                      ? 'n/a'
                      : `$${lastFirstSuccessEvidence.estimated_cost_usd.toFixed(6)}`}
                  </dd>
                </div>
                <div>
                  <dt>{t('playground.firstSuccessSource')}</dt>
                  <dd>
                    {lastFirstSuccessEvidence.source.scope_repair_retry
                      ? t('playground.firstSuccessSourceScopeRepair')
                      : t('playground.firstSuccessSourceFirstRun')}
                  </dd>
                </div>
              </dl>
              <button onClick={copyFirstSuccessEvidenceJson} type="button">
                <Copy size={14} />
                {t('playground.copyFirstSuccessEvidence')}
              </button>
              <div
                className="playground-first-success-support-handoff"
                data-playground-first-success-support-handoff="ready"
              >
                <div>
                  <span>{t('playground.firstSuccessSupportEyebrow')}</span>
                  <strong>{t('playground.firstSuccessSupportTitle')}</strong>
                  <p>{t('playground.firstSuccessSupportBody')}</p>
                </div>
                <div>
                  <a
                    data-playground-first-success-dashboard-receipt="usage"
                    href={buildFirstSuccessActivityHref(lastFirstSuccessEvidence)}
                  >
                    {t('playground.firstSuccessSupportActivity')}
                  </a>
                  <a
                    data-playground-first-success-dashboard-receipt="billing"
                    href={buildFirstSuccessBillingHref(lastFirstSuccessEvidence)}
                  >
                    {t('playground.firstSuccessSupportCredits')}
                  </a>
                  <a
                    data-playground-first-success-dashboard-receipt="api-keys"
                    href={buildFirstSuccessDashboardHref(
                      lastFirstSuccessEvidence,
                      'api-keys',
                    )}
                  >
                    {t('playground.firstSuccessSupportKeys')}
                  </a>
                </div>
                <button onClick={copyFirstSuccessSupportHandoffJson} type="button">
                  <Copy size={14} />
                  {t('playground.copyFirstSuccessSupportHandoff')}
                </button>
              </div>
            </section>
          ) : null}

          <div className="playground-composer">
            <textarea
              onChange={(event) => setPrompt(event.currentTarget.value)}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                  void runPrompt()
                }
              }}
              placeholder={t('playground.promptPlaceholder')}
              value={prompt}
            />
            <div className="playground-actions">
              <button
                className="button-link secondary"
                onClick={() => copySnippet('curl')}
                type="button"
              >
                <Copy size={16} />
                {t('playground.copyCurl')}
              </button>
              <button
                className="button-link secondary"
                onClick={() => copySnippet('python')}
                type="button"
              >
                <Copy size={16} />
                {t('playground.copyPython')}
              </button>
              <button
                className="button-link secondary"
                onClick={() => copySnippet('javascript')}
                type="button"
              >
                <Copy size={16} />
                {t('playground.copyJavaScript')}
              </button>
              <button
                className="button-link secondary"
                onClick={() => copySnippet('fetch')}
                type="button"
              >
                <Copy size={16} />
                {t('playground.copyFetch')}
              </button>
              <button
                className="button-link secondary"
                onClick={copyShareLink}
                type="button"
              >
                <Copy size={16} />
                {t('playground.copyShareLink')}
              </button>
              <button
                className="button-link secondary"
                onClick={copyRequestJson}
                type="button"
              >
                <Copy size={16} />
                {t('playground.copyJson')}
              </button>
              <button
                className="button-link secondary"
                onClick={copyProviderJson}
                type="button"
              >
                <Copy size={16} />
                {t('playground.copyProviderJson')}
              </button>
              <button
                className="button-link secondary"
                onClick={copyRequestHeaders}
                type="button"
              >
                <Copy size={16} />
                {t('playground.copyHeaders')}
              </button>
              <button
                className="button-link secondary"
                onClick={copyEnvSnippet}
                type="button"
              >
                <Copy size={16} />
                {t('playground.copyEnv')}
              </button>
              <button
                className="button-link secondary"
                onClick={copySdkConfigJson}
                type="button"
              >
                <Copy size={16} />
                {t('playground.copySdkConfig')}
              </button>
              <button
                className="button-link secondary"
                onClick={copyDebugReport}
                type="button"
              >
                <Copy size={16} />
                {t('playground.copyDebugReport')}
              </button>
              {isRunning ? (
                <button onClick={stopGeneration} type="button">
                  <Square size={16} />
                  {t('playground.stop')}
                </button>
              ) : (
                <button disabled={!modelSelectionReady} onClick={() => void runPrompt()} type="button">
                  <Play size={16} />
                  {t('playground.run')}
                </button>
              )}
            </div>
            {copiedNotice ? (
              <p className="playground-copy-status" role="status">
                {copiedNotice}
              </p>
            ) : null}
          </div>
        </section>
      </section>
    </main>
  )
}

function createPlaygroundRequestBody(input: {
  allowFallbacks: boolean
  dataCollection: 'allow' | 'deny'
  maxInputPrice: number
  maxOutputPrice: number
  maxTokens: number
  modelId: string
  prompt: string
  providerOnly: string | undefined
  providerSort: PlaygroundProviderSort
  streaming: boolean
  temperature: number
  zeroDataRetention: boolean
}) {
  const provider = createRoutingPresetProviderPayload({
    allowFallbacks: input.allowFallbacks,
    dataCollection: input.dataCollection,
    maxInputPrice: input.maxInputPrice,
    maxOutputPrice: input.maxOutputPrice,
    providerOnly: input.providerOnly,
    providerSort: input.providerSort,
    zeroDataRetention: input.zeroDataRetention,
  })

  return {
    max_tokens: input.maxTokens,
    messages: [{ role: 'user' as const, content: input.prompt }],
    model: input.modelId,
    provider,
    stream: input.streaming,
    temperature: input.temperature,
  }
}

function readPlaygroundUsage(
  value: unknown,
): NonNullable<GatewayChatResponse['usage']> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('The completed stream did not include token usage.')
  }

  const usage = value as Record<string, unknown>
  const promptTokens = usage.prompt_tokens
  const completionTokens = usage.completion_tokens
  const totalTokens = usage.total_tokens

  if (
    typeof promptTokens !== 'number' ||
    typeof completionTokens !== 'number' ||
    typeof totalTokens !== 'number' ||
    !Number.isFinite(promptTokens) ||
    !Number.isFinite(completionTokens) ||
    !Number.isFinite(totalTokens)
  ) {
    throw new Error('The completed stream did not include token usage.')
  }

  return {
    completion_tokens: completionTokens,
    prompt_tokens: promptTokens,
    total_tokens: totalTokens,
  }
}

const playgroundProviderSorts = ['price', 'latency', 'throughput'] as const
const playgroundDataCollectionOptions = ['allow', 'deny'] as const

type DataCollection = (typeof playgroundDataCollectionOptions)[number]

function resolvePlaygroundProviderSortForUi(
  value: RoutingPreset['search']['providerSort'],
): PlaygroundProviderSort | undefined {
  if (value === undefined) return undefined
  return typeof value === 'string' ? value : value.by
}

const defaultPlaygroundState = {
  allowFallbacks: true,
  dataCollection: 'allow' as DataCollection,
  maxInputPrice: 1,
  maxOutputPrice: 5,
  maxTokens: 160,
  model: 'openai/gpt-4.1-mini',
  providerOnly: '',
  providerSort: 'price' as PlaygroundProviderSort,
  streaming: true,
  temperature: 0.7,
  zeroDataRetention: false,
}

function parsePlaygroundModel(value: unknown) {
  return readPlaygroundRecoveryValue(value)
}

function parsePlaygroundGeneration(value: unknown) {
  return readPlaygroundRecoveryValue(value)
}

function parsePlaygroundSource(value: unknown) {
  return value === 'activity' ? value : undefined
}

function readPlaygroundRecoveryValue(value: unknown) {
  if (typeof value !== 'string') return undefined
  const normalized = value.trim()
  return normalized && normalized.length <= 200 ? normalized : undefined
}

function parseProviderSort(value: unknown) {
  return playgroundProviderSorts.includes(value as (typeof playgroundProviderSorts)[number])
    ? (value as (typeof playgroundProviderSorts)[number])
    : undefined
}

function parseProviderOnly(value: unknown) {
  return typeof value === 'string' &&
    gatewayProviders.some((provider) => provider.id === value)
    ? value
    : undefined
}

function parseDataCollection(value: unknown) {
  return playgroundDataCollectionOptions.includes(
    value as (typeof playgroundDataCollectionOptions)[number],
  )
    ? (value as DataCollection)
    : undefined
}

function parseScopeRepairStatus(value: unknown) {
  return value === 'saved' ? 'saved' : undefined
}

function parseFusionRecovery(value: unknown) {
  return value === '1' ? '1' : undefined
}

function parsePlaygroundBoolean(value: unknown) {
  if (value === 'true') {
    return true
  }

  if (value === 'false') {
    return false
  }

  return undefined
}

function parsePlaygroundNumber(
  value: unknown,
  options: { max: number; min: number; precision?: number },
) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return undefined
  }

  const parsed = Number(value)
  if (!Number.isFinite(parsed)) {
    return undefined
  }

  const bounded = Math.min(options.max, Math.max(options.min, parsed))
  return typeof options.precision === 'number'
    ? Number(bounded.toFixed(options.precision))
    : Math.floor(bounded)
}

function syncPlaygroundSearch(next: typeof defaultPlaygroundState) {
  if (typeof window === 'undefined') {
    return
  }

  const url = new URL(window.location.href)
  const entries: Array<[string, string | undefined]> = [
    [
      'allow_fallbacks',
      next.allowFallbacks === defaultPlaygroundState.allowFallbacks
        ? undefined
        : String(next.allowFallbacks),
    ],
    [
      'data_collection',
      next.dataCollection === defaultPlaygroundState.dataCollection
        ? undefined
        : next.dataCollection,
    ],
    ['model', next.model === defaultPlaygroundState.model ? undefined : next.model],
    [
      'provider_only',
      next.providerOnly === defaultPlaygroundState.providerOnly
        ? undefined
        : next.providerOnly,
    ],
    [
      'max_tokens',
      next.maxTokens === defaultPlaygroundState.maxTokens
        ? undefined
        : String(next.maxTokens),
    ],
    [
      'temperature',
      next.temperature === defaultPlaygroundState.temperature
        ? undefined
        : String(next.temperature),
    ],
    [
      'provider_sort',
      next.providerSort === defaultPlaygroundState.providerSort
        ? undefined
        : next.providerSort,
    ],
    [
      'max_input_price',
      next.maxInputPrice === defaultPlaygroundState.maxInputPrice
        ? undefined
        : String(next.maxInputPrice),
    ],
    [
      'max_output_price',
      next.maxOutputPrice === defaultPlaygroundState.maxOutputPrice
        ? undefined
        : String(next.maxOutputPrice),
    ],
    [
      'stream',
      next.streaming === defaultPlaygroundState.streaming
        ? undefined
        : String(next.streaming),
    ],
    [
      'zdr',
      next.zeroDataRetention === defaultPlaygroundState.zeroDataRetention
        ? undefined
        : String(next.zeroDataRetention),
    ],
  ]

  for (const [key, value] of entries) {
    if (value) {
      url.searchParams.set(key, value)
    } else {
      url.searchParams.delete(key)
    }
  }

  // Share only non-sensitive playground state. API keys, prompts, and
  // attribution headers stay local so copied URLs are safe to send around.
  window.history.replaceState(window.history.state, '', url)
}

function readGatewayBaseUrl() {
  if (typeof window === 'undefined') {
    return '/v1'
  }

  return `${window.location.origin}/v1`
}

function buildDashboardScopeRepairHref(modelId: string) {
  const params = new URLSearchParams({
    scope_repair_model: modelId,
    scope_repair_source: 'playground_model_scope_failure_recovery',
  })

  return `/dashboard?${params.toString()}#api-keys`
}

function buildFirstSuccessActivityHref(
  evidence: PlaygroundFirstSuccessEvidence | null,
) {
  return evidence?.generation_id
    ? `/activity?generation=${encodeURIComponent(evidence.generation_id)}`
    : '/activity'
}

function buildFirstSuccessBillingHref(
  evidence: PlaygroundFirstSuccessEvidence | null,
) {
  return evidence?.generation_id
    ? `/billing?generation=${encodeURIComponent(evidence.generation_id)}#ledger`
    : '/billing#ledger'
}

function buildFirstSuccessDashboardHref(
  evidence: PlaygroundFirstSuccessEvidence | null,
  section: 'api-keys' | 'billing' | 'usage',
) {
  return evidence?.generation_id
    ? `/dashboard?generation=${encodeURIComponent(
        evidence.generation_id,
      )}&receipt_source=playground#${section}`
    : `/dashboard#${section}`
}

function quoteShellSingle(value: string) {
  // POSIX shells cannot contain a raw single quote inside single quotes.
  // Close, escape, and reopen so copied curl snippets survive prompt text like "what's new?".
  return `'${value.replaceAll("'", "'\\''")}'`
}

function calculateUsageCostUsd(
  usage: GatewayChatResponse['usage'] | null,
  model: GatewayModel | undefined,
) {
  if (!usage || !model || model.provider === 'gateway') {
    return null
  }

  const promptTokens = usage.prompt_tokens
  const completionTokens = usage.completion_tokens

  if (
    typeof promptTokens !== 'number' ||
    typeof completionTokens !== 'number' ||
    !Number.isFinite(promptTokens) ||
    !Number.isFinite(completionTokens)
  ) {
    return null
  }

  const inputCost =
    model.pricing.inputPerMillionUsd * promptTokens
  const outputCost =
    model.pricing.outputPerMillionUsd * completionTokens

  return (inputCost + outputCost) / 1_000_000
}

function formatUsageTokenCount(value: number | undefined) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 'n/a'
}

function formatToolArguments(value: string) {
  try {
    return JSON.stringify(JSON.parse(value) as unknown, null, 2)
  } catch {
    return value
  }
}

function readPlaygroundRoutingDebug(
  response: Response,
  body?: GatewayChatResponse,
): PlaygroundRoutingDebug {
  // Only copy operational routing metadata that is already safe for support
  // tickets. Prompt text, API keys, cookies, and arbitrary provider headers are
  // deliberately excluded from this report.
  return {
    openrouter_metadata: body?.openrouter_metadata ?? null,
    response_headers: Object.fromEntries(
      routingDebugHeaderNames.map((name) => [name, response.headers.get(name)]),
    ),
  }
}

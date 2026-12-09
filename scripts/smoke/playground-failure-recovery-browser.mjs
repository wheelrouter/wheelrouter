import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'

const baseUrl = (process.env.SMOKE_BASE_URL ?? 'http://127.0.0.1:3000').replace(
  /\/$/,
  '',
)
const chromePath =
  process.env.PLAYWRIGHT_CHROME_PATH ??
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const playwrightPath = resolve(
  dirname(process.execPath),
  '..',
  'node_modules',
  'playwright',
)
const runtimeRequire = createRequire(import.meta.url)
const { chromium } = runtimeRequire(playwrightPath)

const sentinels = {
  apiKey: 'sk-agw_API_KEY_SENTINEL',
  byokCredential: 'cred_BYOK_SENTINEL',
  errorCode: 'sk-agw_CODE_SENTINEL',
  errorMessage: 'MESSAGE_SENTINEL raw upstream body',
  errorType: 'sk-agw_TYPE_SENTINEL',
  hash: 'sk-agw_HASH_SENTINEL',
  prompt: 'PROMPT_SENTINEL do not copy',
  query: 'sk-agw_QUERY_SENTINEL',
  requestId: 'sk-agw_REQUEST_ID_SENTINEL',
  retryAfter: 'sk-agw_RETRY_SENTINEL',
}
const generationId = 'gen_playground_failure_502'
const assertions = []

if (!existsSync(chromePath)) {
  throw new Error(`Chrome executable not found: ${chromePath}`)
}

const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
})

try {
  const context = await browser.newContext({
    viewport: { height: 844, width: 390 },
  })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: baseUrl,
  })
  const page = await context.newPage()
  const consoleErrors = []
  const pageErrors = []
  let requestReachedMock = false
  let requestExcludedLegacyApiKey = false
  let requestIncludedPrompt = false
  let requestCount = 0

  page.on('console', (message) => {
    if (
      message.type() === 'error' &&
      !message.text().includes('the server responded with a status of 502')
    ) {
      consoleErrors.push(message.text())
    }
  })
  page.on('pageerror', (error) => pageErrors.push(error.message))

  await page.route('**/api/auth/get-session', async (route) => {
    await route.fulfill({
      body: JSON.stringify({
        session: {
          expiresAt: '2026-09-24T23:59:59.000Z',
          id: 'playground-browser-session',
          userId: 'playground-browser-user',
        },
        user: {
          email: 'playground-browser@example.test',
          emailVerified: true,
          id: 'playground-browser-user',
          name: 'Playground browser fixture',
        },
      }),
      contentType: 'application/json',
      status: 200,
    })
  })

  await page.route('**/api/models/callable', async (route) => {
    await route.fulfill({
      body: JSON.stringify({
        data: [
          {
            billingMode: 'external_byok',
            capabilities: {
              contextWindow: 128000,
              input: ['text'],
              output: ['text'],
            },
            categories: ['fast', 'text'],
            id: 'openai/gpt-4.1-mini',
            name: 'GPT-4.1 mini',
            ownedBy: 'openai',
            pricing: {
              inputPerMillionUsd: 0.15,
              outputPerMillionUsd: 0.6,
            },
            provider: 'openai',
            supportedParameters: ['max_tokens', 'stream', 'temperature'],
            upstreamModel: 'gpt-4.1-mini',
          },
        ],
        source: 'session_byok',
      }),
      contentType: 'application/json',
      status: 200,
    })
  })

  await page.route('**/api/chat/balance', async (route) => {
    await route.fulfill({
      body: JSON.stringify({ balance_micro_usd: 5_000_000 }),
      contentType: 'application/json',
      status: 200,
    })
  })

  await page.route('**/api/chat/completions*', async (route) => {
    const request = route.request()
    const body = request.postDataJSON()
    requestCount += 1
    requestReachedMock = true
    requestExcludedLegacyApiKey = request.headers().authorization === undefined
    requestIncludedPrompt =
      body?.messages?.some(
        (message) => message?.content === sentinels.prompt,
      ) === true

    if (requestCount > 1) {
      await route.fulfill({
        body: JSON.stringify({
          choices: [
            {
              finish_reason: 'stop',
              index: 0,
              message: {
                content: 'RECOVERY_SENTINEL request succeeded',
                role: 'assistant',
              },
            },
          ],
          id: 'gen_playground_recovered',
          model: 'gpt-4o-mini',
          object: 'chat.completion',
          usage: {
            completion_tokens: 4,
            prompt_tokens: 5,
            total_tokens: 9,
          },
        }),
        contentType: 'application/json',
        headers: {
          'x-gateway-provider': 'openai',
          'x-generation-id': 'gen_playground_recovered',
        },
        status: 200,
      })
      return
    }

    await route.fulfill({
      body: JSON.stringify({
        error: {
          code: sentinels.errorCode,
          message: sentinels.errorMessage,
          metadata: { error_type: sentinels.errorType },
          type: 'api_error',
        },
        openrouter_metadata: {
          byok_credential_id: sentinels.byokCredential,
          generation_id: generationId,
        },
      }),
      contentType: 'application/json',
      headers: {
        'retry-after': sentinels.retryAfter,
        'x-gateway-byok': 'true',
        'x-gateway-byok-credential-id': sentinels.byokCredential,
        'x-gateway-fallback-used': 'true',
        'x-gateway-filtered-routes': JSON.stringify([
          {
            model: 'gpt-4o-mini',
            provider: 'openai',
            reasons: ['zdr_not_supported'],
          },
        ]),
        'x-gateway-provider': 'openai',
        'x-gateway-route-attempts': JSON.stringify([
          {
            byok: true,
            model: 'gpt-4.1-mini',
            provider: 'openai',
            reason: 'upstream_error',
            status: 502,
          },
          {
            byok: false,
            model: 'gpt-4o-mini',
            provider: 'openai',
            reason: 'upstream_error',
            status: 502,
          },
        ]),
        'x-gateway-route-summary':
          'available=2, selected=openai, attempt=2, filtered=1, fallback=true',
        'x-gateway-route-trace': 'openai:gpt-4.1-mini,openai:gpt-4o-mini',
        'x-gateway-upstream-model': 'gpt-4o-mini',
        'x-generation-id': generationId,
        'x-provider-attempts': '2',
        'x-request-id': sentinels.requestId,
        'x-upstream-status': '502',
      },
      status: 502,
    })
  })

  const url = `${baseUrl}/playground?stream=false&leak=${encodeURIComponent(
    sentinels.query,
  )}#authorization=${encodeURIComponent(sentinels.hash)}`
  await page.addInitScript(
    ({ apiKey }) => {
      window.localStorage.setItem('ai-gateway-playground-key', apiKey)
      window.sessionStorage.setItem('ai-gateway-playground-key', apiKey)
    },
    { apiKey: sentinels.apiKey },
  )
  await page.goto(url, { timeout: 60_000, waitUntil: 'domcontentloaded' })
  await page.locator('#playground-model').waitFor({ state: 'visible' })
  await page.waitForFunction(() => {
    const element = document.querySelector('#playground-model')
    return element instanceof HTMLSelectElement && !element.disabled
  })
  await page.waitForFunction(
    (selector) => {
      const element = document.querySelector(selector)
      return (
        element &&
        Object.keys(element).some((key) => key.startsWith('__reactProps$'))
      )
    },
    '.playground-composer .playground-actions > button:not(.button-link)',
    { timeout: 60_000 },
  )

  record('navigation_keeps_query_and_hash_sentinels', page.url().includes('QUERY_SENTINEL') && page.url().includes('HASH_SENTINEL'))
  const legacyKeyStorage = await page.evaluate(() => ({
      local: window.localStorage.getItem('ai-gateway-playground-key'),
      session: window.sessionStorage.getItem('ai-gateway-playground-key'),
  }))
  record(
    'legacy_api_key_storage_is_cleared',
    legacyKeyStorage.local === null && legacyKeyStorage.session === null,
  )
  record(
    'mobile_viewport_has_no_page_overflow',
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  )

  const streamingToggle = page
    .locator('.playground-toggle input[type="checkbox"]')
    .last()
  await streamingToggle.uncheck()
  record('non_streaming_failure_fixture_is_selected', !(await streamingToggle.isChecked()))

  const promptInput = page.locator('.playground-composer textarea')
  await promptInput.fill(sentinels.prompt)
  await promptInput.focus()
  record('prompt_accepts_keyboard_focus', await promptInput.evaluate((element) => element === document.activeElement))
  const [chatResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/chat/completions',
      { timeout: 15_000 },
    ),
    promptInput.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter'),
  ])

  const recovery = page.locator('[data-playground-failure-recovery]')
  await recovery.waitFor({ state: 'visible', timeout: 30_000 })
  const usageHref = await recovery
    .locator('[data-playground-failure-usage-evidence="true"]')
    .getAttribute('href')

  record('request_reached_real_playground_fetch', requestReachedMock)
  record('mock_returned_expected_status', chatResponse.status() === 502)
  record('request_excluded_legacy_api_key', requestExcludedLegacyApiKey)
  record('request_used_entered_prompt', requestIncludedPrompt)
  record(
    'usage_link_is_generation_scoped',
    usageHref ===
      `/dashboard?generation=${generationId}&receipt_source=playground_failure_recovery#usage`,
  )

  await recovery.locator('button').last().click()
  const clipboardText = await page.evaluate(() => navigator.clipboard.readText())
  const packet = JSON.parse(clipboardText)

  record('clipboard_contains_failure_packet', packet.object === 'playground_failure_recovery')
  record('clipboard_keeps_generation_fact', packet.generation_id === generationId)
  record('clipboard_keeps_complete_attempt_order', packet.route_diagnostics?.attempts?.length === 2 && packet.route_diagnostics.attempts[0].model === 'gpt-4.1-mini' && packet.route_diagnostics.attempts[1].model === 'gpt-4o-mini')
  record('clipboard_keeps_safe_byok_fact', packet.route_diagnostics?.is_byok === true && packet.route_diagnostics?.metadata_available === true)
  record('clipboard_normalizes_untrusted_identifiers', packet.error_code === 'unknown' && packet.error_type === 'unknown')
  record('clipboard_rejects_invalid_retry_after', packet.retry_after === null)
  record('clipboard_uses_fixed_page_path', packet.page_path === '/playground' && !('page_url' in packet))
  record('clipboard_declares_redaction', packet.redaction?.api_key_included === false && packet.redaction?.prompt_included === false)
  record('clipboard_has_no_forbidden_keys', !hasForbiddenKey(packet))
  record('clipboard_has_no_sensitive_sentinel', !containsSentinel(clipboardText))

  await promptInput.focus()
  const [recoveryResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/chat/completions' &&
        response.status() === 200,
      { timeout: 15_000 },
    ),
    promptInput.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter'),
  ])
  await recovery.waitFor({ state: 'hidden', timeout: 30_000 })
  await page.waitForTimeout(250)
  const recoveredAssistantText = await page
    .locator('.playground-message.assistant')
    .last()
    .textContent()
  const retryError = page.locator('.playground-error')
  const retryErrorText =
    (await retryError.count()) > 0 ? await retryError.textContent() : null
  record('keyboard_retry_reached_controlled_success', recoveryResponse.status() === 200 && requestCount === 2)
  record('successful_retry_renders_assistant_reply', recoveredAssistantText?.includes('RECOVERY_SENTINEL request succeeded') === true)
  record('successful_retry_clears_failure_recovery', await recovery.count() === 0)
  record('successful_retry_clears_error_message', await page.locator('.playground-error').count() === 0)
  record('browser_has_no_unexpected_console_errors', consoleErrors.length === 0)
  record('browser_has_no_uncaught_page_errors', pageErrors.length === 0)

  const failed = assertions.filter((assertion) => !assertion.passed)
  if (failed.length > 0) {
    throw new Error(
      `failed assertions: ${failed.map((assertion) => assertion.name).join(', ')}`,
      { cause: retryErrorText ?? undefined },
    )
  }

  console.log(
    JSON.stringify(
      {
        assertions: assertions.length,
        browser: 'system_chrome',
        object: 'playground_failure_recovery_browser_smoke',
        status: 'passed',
        url: `${baseUrl}/playground`,
      },
      null,
      2,
    ),
  )
} finally {
  await browser.close()
}

function record(name, passed) {
  assertions.push({ name, passed })
}

function containsSentinel(value) {
  return Object.values(sentinels).some(
    (sentinel) =>
      value.includes(sentinel) || value.includes(encodeURIComponent(sentinel)),
  )
}

function hasForbiddenKey(value) {
  if (Array.isArray(value)) {
    return value.some(hasForbiddenKey)
  }

  if (!value || typeof value !== 'object') {
    return false
  }

  const forbidden = new Set([
    'byok_credential_id',
    'openrouter_metadata',
    'page_url',
    'provider_request_id',
    'support_message',
  ])

  return Object.entries(value).some(
    ([key, child]) => forbidden.has(key) || hasForbiddenKey(child),
  )
}

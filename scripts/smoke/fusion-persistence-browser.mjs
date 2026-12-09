import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'

const baseUrl = (process.env.SMOKE_BASE_URL ?? 'http://127.0.0.1:3000').replace(/\/$/, '')
const parsedBaseUrl = new URL(baseUrl)
const baseOrigin = parsedBaseUrl.origin
const chromePath = process.env.PLAYWRIGHT_CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const playwrightPath = resolve(dirname(process.execPath), '..', 'node_modules', 'playwright')
const { chromium } = createRequire(import.meta.url)(playwrightPath)

const USER_ID = 'fusion-browser-user'
const WORKSPACE_ID = 'fusion-browser-workspace'
const MODEL_A = 'openai/gpt-5.6-sol'
const MODEL_B = 'openai/gpt-5.6-terra'
const MODEL_C = 'openai/gpt-4.1'
const PERSISTED_PROMPT = 'PERSISTED_FUSION_PROMPT_SENTINEL'
const PERSISTED_CANDIDATE = 'PERSISTED_CANDIDATE_SENTINEL'
const PERSISTED_FUSED = 'PERSISTED_FUSED_SENTINEL'
const NEW_PROMPT = 'NEW_FUSION_PROMPT_SENTINEL'
const LIVE_FUSED = 'LIVE_FUSED_SENTINEL'
const JSON_BYTES_MAX = 256 * 1024
const assertions = []

if (!['127.0.0.1', '::1', 'localhost'].includes(parsedBaseUrl.hostname) || !['http:', 'https:'].includes(parsedBaseUrl.protocol)) {
  throw new Error(`Fusion persistence smoke is localhost-only, received ${baseOrigin}`)
}
if (!existsSync(chromePath)) throw new Error(`Chrome executable not found: ${chromePath}`)

const initialRun = makeRun({
  id: 'fusion-persisted-1',
  prompt: PERSISTED_PROMPT,
  candidates: [
    result(MODEL_A, `${PERSISTED_CANDIDATE}_A`),
    result(MODEL_B, `${PERSISTED_CANDIDATE}_B`),
    result(MODEL_C, `${PERSISTED_CANDIDATE}_C`),
  ],
  fused: result(MODEL_A, PERSISTED_FUSED),
})

const browser = await chromium.launch({ executablePath: chromePath, headless: true })
let smokeError = null

try {
  const server = {
    chatRequests: [],
    externalRequests: [],
    getRequests: 0,
    persistedRuns: [initialRun],
    postRequests: [],
  }
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await context.newPage()
  page.setDefaultTimeout(30_000)
  await installRoutes(page, { authenticated: true, server })

  await page.goto(`${baseUrl}/fusion?locale=en`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Model Fusion' }).waitFor()
  await page.getByRole('button', { name: PERSISTED_PROMPT }).waitFor()
  record('authenticated_page_gets_persisted_history', server.getRequests > 0, server.getRequests)

  await page.getByRole('button', { name: PERSISTED_PROMPT }).click()
  await expectValue(page.getByRole('textbox', { name: 'Prompt' }), PERSISTED_PROMPT)
  await page.locator('[data-fusion-candidate]').filter({ hasText: PERSISTED_CANDIDATE }).first().waitFor()
  await page.locator('[data-fusion-fused]').filter({ hasText: PERSISTED_FUSED }).waitFor()
  record('loaded_run_restores_prompt_candidates_and_fused_result', true)

  await page.getByRole('button', { name: 'New fusion' }).click()
  await page.getByRole('textbox', { name: 'Prompt' }).fill(NEW_PROMPT)
  await page.getByRole('button', { name: 'Run fusion' }).click()
  await page.locator('[data-fusion-fused]').filter({ hasText: LIVE_FUSED }).waitFor()
  await waitFor(() => server.postRequests.length === 1, 'completed run was not persisted')

  const persistedRequest = server.postRequests[0]
  record('completed_run_posts_once', server.postRequests.length === 1)
  record('persisted_prompt_matches_completed_run', persistedRequest.body.prompt === NEW_PROMPT)
  record('persisted_run_is_completed', persistedRequest.body.status === 'completed')
  record('persisted_models_are_bounded', Array.isArray(persistedRequest.body.selectedModels) && persistedRequest.body.selectedModels.length >= 2 && persistedRequest.body.selectedModels.length <= 8)
  const resultBytes = Buffer.byteLength(JSON.stringify(persistedRequest.body.candidates)) + Buffer.byteLength(JSON.stringify(persistedRequest.body.fused))
  record('persisted_result_payload_is_bounded', resultBytes <= JSON_BYTES_MAX, resultBytes)
  record('persistence_request_has_no_authorization_header', persistedRequest.headers.authorization === undefined)
  record('persistence_payload_has_no_secret_fields', !containsSensitiveKey(persistedRequest.body), JSON.stringify(persistedRequest.body))
  record('persistence_payload_has_no_api_key_value', !JSON.stringify(persistedRequest.body).match(/(?:sk-[A-Za-z0-9_-]+|bearer\s+)/i))

  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: NEW_PROMPT }).waitFor()
  record('reload_gets_server_history_again', server.getRequests >= 2, server.getRequests)
  await page.getByRole('button', { name: NEW_PROMPT }).click()
  await expectValue(page.getByRole('textbox', { name: 'Prompt' }), NEW_PROMPT)
  await page.locator('[data-fusion-fused]').filter({ hasText: LIVE_FUSED }).waitFor()
  record('reload_rehydrates_created_run', true)

  record('authenticated_flow_blocks_every_external_request', server.externalRequests.every(url => new URL(url).origin !== baseOrigin), server.externalRequests.join(','))
  await assertContained(page, 'desktop')
  await page.setViewportSize({ width: 390, height: 844 })
  await assertContained(page, 'mobile_390')
  await context.close()

  const guestServer = {
    chatRequests: [],
    externalRequests: [],
    getRequests: 0,
    persistedRuns: [],
    postRequests: [],
  }
  const guestContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const guestPage = await guestContext.newPage()
  guestPage.setDefaultTimeout(30_000)
  await installRoutes(guestPage, { authenticated: false, server: guestServer })
  await guestPage.goto(`${baseUrl}/fusion?locale=en`, { waitUntil: 'networkidle' })
  await guestPage.getByRole('heading', { name: 'Model Fusion' }).waitFor()
  await guestPage.waitForTimeout(250)
  record('guest_mode_does_not_request_persistence', guestServer.getRequests === 0 && guestServer.postRequests.length === 0)
  record('guest_flow_blocks_every_external_request', guestServer.externalRequests.every(url => new URL(url).origin !== baseOrigin), guestServer.externalRequests.join(','))
  await assertContained(guestPage, 'guest_mobile_390')
  await guestContext.close()

  console.log(JSON.stringify({
    assertions: assertions.length,
    object: 'fusion_persistence_browser_smoke',
    persisted_requests: server.postRequests.length,
    status: 'passed',
  }, null, 2))
} catch (error) {
  smokeError = error
} finally {
  await Promise.race([browser.close(), new Promise(resolveTimeout => setTimeout(resolveTimeout, 5_000))])
}

if (smokeError) {
  console.error(JSON.stringify({
    assertions_passed: assertions.length,
    error: smokeError instanceof Error ? smokeError.message : String(smokeError),
    object: 'fusion_persistence_browser_smoke',
    status: 'failed',
  }, null, 2))
  process.exit(1)
}

async function installRoutes(page, { authenticated, server }) {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin !== baseOrigin) {
      server.externalRequests.push(url.href)
      await route.abort('blockedbyclient')
      return
    }
    await route.continue()
  })

  await page.route('**/api/auth/get-session', route => route.fulfill({
    body: JSON.stringify(authenticated ? {
      session: { expiresAt: '2026-09-25T00:00:00.000Z', id: 'fusion-browser-session', userId: USER_ID },
      user: { email: 'fusion-browser@example.test', emailVerified: true, id: USER_ID, name: 'Fusion browser fixture' },
    } : null),
    contentType: 'application/json',
    status: 200,
  }))

  await page.route('**/api/fusion/runs*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    const segments = url.pathname.split('/').filter(Boolean)
    const id = segments.length > 3 ? decodeURIComponent(segments[3]) : null

    if (request.method() === 'GET') {
      server.getRequests += 1
      const run = id ? server.persistedRuns.find(item => item.id === id) : null
      await json(route, run
        ? { data: run, object: 'fusion_run' }
        : { data: server.persistedRuns, object: 'fusion_run_list' }, run || !id ? 200 : 404)
      return
    }
    if (request.method() === 'POST' && !id) {
      const body = request.postDataJSON()
      server.postRequests.push({ body, headers: request.headers() })
      const stored = makeRun({
        ...body,
        fuserModel: body.fuserModel,
        id: `fusion-created-${server.postRequests.length}`,
      })
      server.persistedRuns = [stored, ...server.persistedRuns].slice(0, 30)
      await json(route, { data: stored, object: 'fusion_run' }, 201)
      return
    }
    await json(route, { error: { code: 'invalid_request', message: 'Unsupported fixture request.' } }, 405)
  })

  await page.route('**/api/chat/completions*', async route => {
    const request = route.request()
    const body = request.postDataJSON()
    server.chatRequests.push(body)
    const isFuser = body?.messages?.[0]?.role === 'system'
    const content = isFuser ? LIVE_FUSED : `LIVE_CANDIDATE_${server.chatRequests.length}_${body?.model ?? 'unknown'}`
    await json(route, {
      choices: [{ finish_reason: 'stop', index: 0, message: { content, role: 'assistant' } }],
      id: `fusion-chat-${server.chatRequests.length}`,
      model: body?.model,
      object: 'chat.completion',
      usage: { completion_tokens: 5, prompt_tokens: 7, total_tokens: 12 },
    }, 200, {
      'x-gateway-cost-micro-usd': '25',
      'x-gateway-provider': 'local-fixture',
      'x-generation-id': `fusion-chat-${server.chatRequests.length}`,
    })
  })
}

function makeRun(input) {
  const now = input.updatedAt ?? '2026-09-24T00:00:00.000Z'
  return {
    candidates: input.candidates,
    createdAt: input.createdAt ?? now,
    degradationReason: input.degradationReason ?? null,
    fused: input.fused,
    fuserModel: input.fuserModel ?? MODEL_A,
    id: input.id,
    preset: input.preset ?? 'quality',
    prompt: input.prompt,
    selectedModels: input.selectedModels ?? [MODEL_A, MODEL_B, MODEL_C],
    status: input.status ?? 'completed',
    updatedAt: now,
    userId: USER_ID,
    workspaceId: WORKSPACE_ID,
  }
}

function result(model, content) {
  return { content, evidence: null, error: null, model, pending: false, recovery: null }
}

async function json(route, body, status, headers = {}) {
  await route.fulfill({ body: JSON.stringify(body), contentType: 'application/json', headers, status })
}

async function expectValue(locator, expected) {
  await locator.waitFor({ state: 'visible' })
  const actual = await locator.inputValue()
  record(`restored_value_${expected}`, actual === expected, actual)
}

async function assertContained(page, label) {
  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    pageRight: document.querySelector('.fusion-page')?.getBoundingClientRect().right ?? Infinity,
    scrollWidth: document.documentElement.scrollWidth,
    viewportWidth: window.innerWidth,
    workspaceRight: document.querySelector('.fusion-workspace')?.getBoundingClientRect().right ?? Infinity,
  }))
  record(`${label}_document_has_no_horizontal_overflow`, dimensions.scrollWidth <= dimensions.viewportWidth + 1, JSON.stringify(dimensions))
  record(`${label}_fusion_content_stays_in_viewport`, dimensions.pageRight <= dimensions.clientWidth + 1 && dimensions.workspaceRight <= dimensions.clientWidth + 1, JSON.stringify(dimensions))
}

function containsSensitiveKey(input) {
  if (Array.isArray(input)) return input.some(containsSensitiveKey)
  if (!input || typeof input !== 'object') return false
  return Object.entries(input).some(([key, value]) =>
    /authorization|api[_-]?key|key[_-]?reference|credential|secret/i.test(key) || containsSensitiveKey(value),
  )
}

async function waitFor(predicate, message) {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    if (predicate()) return
    await new Promise(resolveTimeout => setTimeout(resolveTimeout, 50))
  }
  throw new Error(message)
}

function record(name, passed, detail = '') {
  if (!passed) throw new Error(`${name}${detail === '' ? '' : `: ${detail}`}`)
  assertions.push(name)
}

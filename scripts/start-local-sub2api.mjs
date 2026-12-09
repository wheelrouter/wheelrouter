import { existsSync, readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const previewConfigPath = new URL('../preview.local/config.json', import.meta.url)
const checkOnly = process.argv.includes('--check')

function fail(message) {
  console.error(`[dev:sub2api] ${message}`)
  process.exit(1)
}

function required(name, value) {
  const normalized = value?.trim()
  if (!normalized) fail(`${name} is required.`)
  return normalized
}

function normalizeBaseUrl(value) {
  let url
  try {
    url = new URL(value)
  } catch {
    fail('SUB2API_BASE_URL must be an absolute URL.')
  }

  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    fail('SUB2API_BASE_URL must use HTTPS, except for an HTTP loopback URL.')
  }
  if (url.username || url.password || url.search || url.hash) {
    fail('SUB2API_BASE_URL must not contain credentials, a query, or a fragment.')
  }
  if (url.pathname.replace(/\/+$/, '') !== '/v1') {
    fail('SUB2API_BASE_URL must end in /v1.')
  }

  return url.toString().replace(/\/+$/, '')
}

if (!existsSync(previewConfigPath)) {
  fail('preview.local/config.json is missing. Start the local preview once to initialize it.')
}

const previewConfig = JSON.parse(readFileSync(previewConfigPath, 'utf8'))
const apiKey = required('SUB2API_OPENAI_API_KEY', process.env.SUB2API_OPENAI_API_KEY)
const baseUrl = normalizeBaseUrl(
  process.env.SUB2API_BASE_URL || 'http://127.0.0.1:8088/v1',
)
const port = process.env.WHEELROUTER_LOCAL_PORT?.trim() || '3000'
const healthUrl = new URL('/health', new URL(baseUrl).origin)

let healthResponse
try {
  healthResponse = await fetch(healthUrl, { redirect: 'error' })
} catch {
  fail(`Sub2API is not reachable at ${healthUrl.origin}.`)
}
if (!healthResponse.ok) {
  fail(`Sub2API health check returned HTTP ${healthResponse.status}.`)
}

const env = {
  ...process.env,
  ...previewConfig,
  NODE_ENV: 'development',
  DATABASE_URL:
    process.env.WHEELROUTER_LOCAL_DATABASE_URL ||
    'postgresql://postgres@127.0.0.1:55479/wheelrouter_local_preview',
  BETTER_AUTH_URL: `http://localhost:${port}`,
  INVITE_EMAIL_ALLOWLIST:
    process.env.INVITE_EMAIL_ALLOWLIST ||
    'preview@example.invalid,arthurcy1982@gmail.com',
  OPENAI_API_KEY: '',
  OPENAI_BASE_URL: '',
  SUB2API_ENABLED: 'true',
  SUB2API_PROVIDERS: process.env.SUB2API_PROVIDERS?.trim() || 'openai',
  SUB2API_BASE_URL: baseUrl,
  SUB2API_OPENAI_API_KEY: apiKey,
  SUB2API_USER_API_BASE_URL:
    process.env.SUB2API_USER_API_BASE_URL?.trim() ||
    `${new URL(baseUrl).origin}/api/v1`,
  SUB2API_CONNECTED_CHAT_ENABLED:
    process.env.SUB2API_CONNECTED_CHAT_ENABLED?.trim() || 'false',
  WHEELROUTER_ADVISOR_MODEL:
    process.env.WHEELROUTER_ADVISOR_MODEL?.trim() || 'openai/gpt-5.6-sol',
  WHEELROUTER_SUBAGENT_MODEL:
    process.env.WHEELROUTER_SUBAGENT_MODEL?.trim() || 'openai/gpt-5.6-sol',
  AI_GATEWAY_NITRO_BUILD_DIR:
    process.env.AI_GATEWAY_NITRO_BUILD_DIR ||
    'node_modules/.nitro/local-sub2api',
  AI_GATEWAY_VITE_CACHE_DIR:
    process.env.AI_GATEWAY_VITE_CACHE_DIR || 'node_modules/.vite/local-sub2api',
}

if (checkOnly) {
  console.log(
    JSON.stringify({
      base_url: baseUrl,
      connected_chat_enabled: env.SUB2API_CONNECTED_CHAT_ENABLED === 'true',
      database: new URL(env.DATABASE_URL).pathname.slice(1),
      key_configured: true,
      object: 'wheelrouter_local_sub2api_readiness',
      providers: env.SUB2API_PROVIDERS.split(',').map((value) => value.trim()),
      ready: true,
    }),
  )
  process.exit(0)
}

const app = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', 'dev', '--port', port, '--strictPort', '--host', '127.0.0.1'],
  { cwd: root, env, stdio: 'inherit' },
)

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => app.kill(signal))
}
app.on('exit', (code) => {
  process.exitCode = code ?? 1
})

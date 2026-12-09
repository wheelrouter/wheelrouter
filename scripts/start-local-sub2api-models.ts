import { existsSync, readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
import { buildLocalOpenAIEnvironment } from './start-local-openai.mjs'
import { listSub2ApiKeyCallableModels } from '../src/lib/ai/runtime-model-sources/sub2api-key.server'

const root = fileURLToPath(new URL('../', import.meta.url))
const readEnvironment = (files: string[]) => {
  const result: Record<string, string> = {}
  for (const file of files) {
    const path = new URL(`../${file}`, import.meta.url)
    if (existsSync(path)) Object.assign(result, parseEnv(readFileSync(path, 'utf8')))
  }
  return result
}

const source = readEnvironment(['.env', '.env.local', '.env.development', '.env.development.local'])
const sub2api = readEnvironment(['.env.sub2api.local'])
const configPath = new URL('../preview.local/config.json', import.meta.url)
if (!existsSync(configPath)) throw new Error('preview.local/config.json is required.')
const secrets = JSON.parse(readFileSync(configPath, 'utf8'))
const port = process.env.WHEELROUTER_LOCAL_PORT || '3002'
const env = buildLocalOpenAIEnvironment(source, secrets, process.env, port)

env.OPENAI_API_KEY = ''
env.OPENAI_BASE_URL = ''
env.SUB2API_ENABLED = 'true'
env.SUB2API_BASE_URL = sub2api.SUB2API_BASE_URL || 'http://127.0.0.1:8088/v1'
env.SUB2API_PROVIDERS = sub2api.SUB2API_PROVIDERS || 'openai'
for (const provider of ['OPENAI', 'ANTHROPIC', 'GEMINI']) {
  env[`SUB2API_${provider}_API_KEY`] = sub2api[`SUB2API_${provider}_API_KEY`] || ''
}
env.SUB2API_API_KEY = sub2api.SUB2API_API_KEY || ''
env.SUB2API_CONNECTED_CHAT_ENABLED = 'false'
env.SUB2API_MANAGED_ENABLED = 'false'
env.LOCAL_NATIVE_OPENAI_CATALOG_ENABLED = 'false'
env.LOCAL_SUB2API_CATALOG_ENABLED = 'true'
// The shared builder's OpenAI-only preview allowlist is not authoritative in
// this mode; the authenticated Sub2API /v1/models intersection is.
delete env.PLATFORM_ALLOWED_MODELS
env.BILLING_PURCHASES_ENABLED = 'false'

const models = await listSub2ApiKeyCallableModels(env)
if (models.length === 0) throw new Error('Sub2API key advertises no locally implemented Chat models.')

console.log(JSON.stringify({
  mode: 'sub2api_user_key_local',
  origin: env.BETTER_AUTH_URL,
  database: 'wheelrouter_local_preview',
  sub2apiProviders: env.SUB2API_PROVIDERS,
  callableModels: models.map(model => model.id),
  purchasesEnabled: false,
  note: 'Model eligibility comes from the configured Sub2API key /v1/models; other platform types without configured accounts are excluded.',
}))

if (!process.argv.includes('--check')) {
  const app = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js', 'dev', '--port', port, '--strictPort', '--host', '127.0.0.1',
  ], { cwd: root, env, stdio: 'inherit' })
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => app.kill(signal))
  app.on('exit', code => { process.exitCode = code ?? 1 })
}

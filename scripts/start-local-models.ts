import { existsSync, readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
import { buildLocalOpenAIEnvironment } from './start-local-openai.mjs'
import { listNativeOpenAIChatModels } from '../src/lib/ai/runtime-model-sources/openai-native.server'

const root = fileURLToPath(new URL('../', import.meta.url))
const source: Record<string, string> = {}
for (const file of ['.env', '.env.local', '.env.development', '.env.development.local']) {
  const path = new URL(file, new URL('../', import.meta.url))
  if (existsSync(path)) Object.assign(source, parseEnv(readFileSync(path, 'utf8')))
}
const config = JSON.parse(readFileSync(new URL('../preview.local/config.json', import.meta.url), 'utf8'))
const port = process.env.WHEELROUTER_LOCAL_PORT || '3002'
const env = buildLocalOpenAIEnvironment(source, config, process.env, port)
// Native availability now comes from the credential-authenticated provider
// catalog, not from a hard-coded list or the public discovery count. Workspace
// OpenRouter BYOK keeps its own credential/model/role eligibility checks.
delete env.PLATFORM_ALLOWED_MODELS
env.LOCAL_NATIVE_OPENAI_CATALOG_ENABLED = 'true'
const models = await listNativeOpenAIChatModels(env)
if (models.length === 0) throw new Error('No eligible native OpenAI Chat models; local catalog startup refused.')

console.log(JSON.stringify({
  mode: 'native_account_catalog_local',
  origin: env.BETTER_AUTH_URL,
  database: 'wheelrouter_local_preview',
  nativeChatModels: models.length,
  ids: models.map(model => model.id),
  purchasesEnabled: false,
  workspaceOpenRouterByok: true,
  note: 'Account visibility plus implemented Chat/pricing intersection; not per-model live inference certification or spend-cap proof.',
}))
if (!process.argv.includes('--check')) {
  const app = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js', 'dev', '--port', port, '--strictPort', '--host', '127.0.0.1',
  ], { cwd: root, env, stdio: 'inherit' })
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => app.kill(signal))
  app.on('exit', code => { process.exitCode = code ?? 1 })
}

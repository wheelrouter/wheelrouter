import { canonicalizeModelPolicyId, findGatewayModel } from '#/lib/ai/models'
import { readRequestedModelIds } from '#/lib/gateway-core/model-fallbacks'
import { openAIError } from '#/lib/gateway-core/openai-compatible'

type Environment = Readonly<Record<string, string | undefined>>
type Policy = { kind: 'unrestricted' } | { kind: 'invalid' } | { kind: 'allowlist'; ids: Set<string> }

function readPolicy(env: Environment): Policy {
  const raw = env.PLATFORM_ALLOWED_MODELS
  // Unset preserves existing deployments. A configured but empty list must
  // never turn into the empty-means-unrestricted semantics used by API keys.
  if (raw === undefined) return { kind: 'unrestricted' }
  const entries = raw.split(/[,\r\n]/).map(value => value.trim()).filter(Boolean)
  if (!entries.length || entries.length > 256 || entries.some(value =>
    value.length > 256 || !/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._:/-]+$/.test(value) ||
    ['openrouter/auto', 'gateway/auto'].includes(value) || (findGatewayModel(value)?.id ?? value) !== value,
  )) return { kind: 'invalid' }
  return { kind: 'allowlist', ids: new Set(entries.map(canonicalizeModelPolicyId)) }
}

function allows(policy: Policy, modelId: string) {
  if (policy.kind === 'unrestricted') return true
  if (policy.kind === 'invalid') return false
  const resolved = findGatewayModel(modelId)?.id ?? modelId
  return policy.ids.has(canonicalizeModelPolicyId(resolved))
}

export function getPlatformModelPolicyError(
  modelIds: readonly string[], env: Environment = process.env,
): Response | null {
  const policy = readPolicy(env)
  if (policy.kind === 'invalid') return openAIError(
    'Gateway model access is not configured correctly.', 503,
    'platform_model_policy_invalid', 'api_error',
  )
  if (modelIds.some(id => !allows(policy, id))) return openAIError(
    'The requested model is not enabled on this gateway.', 403,
    'model_not_allowed', 'permission_error', 'model',
  )
  return null
}

export function filterPlatformCallableModels<T extends { id: string }>(
  models: T[], env: Environment = process.env,
): T[] {
  const policy = readPolicy(env)
  return models.filter(model => allows(policy, model.id))
}

/** Applied after identity authorization, before tools, provider I/O or billing. */
export async function checkPlatformInferenceRequest(
  request: Request, env: Environment = process.env,
): Promise<Response | null> {
  if (env.PLATFORM_ALLOWED_MODELS === undefined || request.method !== 'POST') return null
  const configurationError = getPlatformModelPolicyError([], env)
  if (configurationError) return configurationError
  let body: unknown
  try {
    // Existing endpoint validators retain ownership of malformed/missing input.
    // A clone preserves the body for their normal parsing and validation.
    body = await request.clone().json()
  } catch { return null }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const record: Record<string, unknown> = Object.fromEntries(Object.entries(body))
  return getPlatformModelPolicyError(readRequestedModelIds(record), env)
}

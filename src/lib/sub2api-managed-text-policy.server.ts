import { readModelRoutingShortcut } from '#/lib/ai/model-routing-shortcuts'
import { openAIError } from '#/lib/gateway-core/openai-compatible'
import { isAutoRouterModel } from '#/lib/gateway-core/plugins'

const chatPaths = new Set([
  '/chat/completions', '/v1/chat/completions',
  '/api/v1/chat/completions', '/api/chat/completions',
])
const allowedKeys = new Set([
  'model', 'messages', 'stream', 'stream_options', 'max_tokens',
  'max_completion_tokens', 'n', 'temperature', 'top_p',
])
const encoder = new TextEncoder()

function readPolicy(): boolean | Response {
  const value = process.env.SUB2API_MANAGED_TEXT_ONLY
  if (value === undefined || value === 'false') return false
  if (value !== 'true' || process.env.SUB2API_MANAGED_ENABLED !== 'true') {
    return openAIError('The managed text request policy is not configured correctly.',
      503, 'managed_text_policy_unavailable')
  }
  return true
}

function invalid(message: string) {
  return openAIError(message, 400, 'managed_text_invalid_request')
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Request-size restrictions only: native output accounting and price bounds
 * must be verified separately before these can underpin a spend guarantee. */
export function normalizeManagedTextBody(body: unknown, path: string): Record<string, unknown> | Response {
  const policy = readPolicy()
  if (policy instanceof Response) return policy
  // Disabled callers retain their existing validation and body semantics.
  if (!policy) return body as Record<string, unknown>
  if (!chatPaths.has(path)) return openAIError(
    'Only Chat Completions is available under the managed text request policy.',
    400, 'managed_text_unsupported_endpoint')
  if (!isRecord(body)) return invalid('Request body must be a JSON object.')
  if (Object.keys(body).some(key => !allowedKeys.has(key))) {
    return invalid('The request contains fields unavailable under the managed text request policy.')
  }
  if (typeof body.model !== 'string' || !body.model.trim() || body.model.length > 256 || body.model !== body.model.trim() || isAutoRouterModel(body.model) || readModelRoutingShortcut(body.model)?.shortcut) {
    return invalid('Specify one concrete model.')
  }
  if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 32) {
    return invalid('Provide between 1 and 32 text messages.')
  }
  let textBytes = 0
  const messages: Array<{ role: string; content: string }> = []
  for (const message of body.messages) {
    if (!isRecord(message) || Object.keys(message).some(key => key !== 'role' && key !== 'content') ||
        typeof message.role !== 'string' || !['system', 'user', 'assistant'].includes(message.role) || typeof message.content !== 'string') {
      return invalid('Messages must contain only system, user or assistant roles and string content.')
    }
    textBytes += encoder.encode(message.content).byteLength
    if (textBytes > 16 * 1024) return invalid('Message text exceeds the 16 KiB UTF-8 limit.')
    messages.push({ role: message.role, content: message.content })
  }
  if ('max_tokens' in body && 'max_completion_tokens' in body) return invalid('Specify only one output token limit.')
  const outputKey = 'max_completion_tokens' in body ? 'max_completion_tokens' : 'max_tokens'
  const output = outputKey in body ? body[outputKey] : 768
  if (typeof output !== 'number' || !Number.isInteger(output) || output < 1 || output > 768) {
    return invalid('The output token limit must be an integer from 1 to 768.')
  }
  if ('n' in body && body.n !== 1) return invalid('Only one completion is available.')
  if ('stream' in body && typeof body.stream !== 'boolean') return invalid('stream must be a boolean.')
  if ('stream_options' in body && (!isRecord(body.stream_options) ||
      Object.keys(body.stream_options).some(key => key !== 'include_usage') ||
      ('include_usage' in body.stream_options && typeof body.stream_options.include_usage !== 'boolean'))) {
    return invalid('stream_options supports only a boolean include_usage.')
  }
  for (const [key, max] of [['temperature', 2], ['top_p', 1]] as const) {
    if (key in body && (typeof body[key] !== 'number' || !Number.isFinite(body[key]) || body[key] < 0 || body[key] > max)) {
      return invalid(`${key} must be a number from 0 to ${max}.`)
    }
  }
  // Rebuild, rather than forwarding caller/internal objects, at every boundary.
  return {
    model: body.model, messages, [outputKey]: output,
    ...('n' in body ? { n: 1 } : {}),
    ...('temperature' in body ? { temperature: body.temperature } : {}),
    ...('top_p' in body ? { top_p: body.top_p } : {}),
    ...('stream' in body ? { stream: body.stream } : {}),
    ...(body.stream === true ? { stream_options: { include_usage: true } } : {}),
  }
}

export async function checkManagedTextRequest(request: Request): Promise<Response | null> {
  const policy = readPolicy()
  if (policy instanceof Response) return policy
  if (!policy) return null
  const path = new URL(request.url).pathname
  // Check the endpoint before attempting to parse non-JSON audio/media bodies.
  if (!chatPaths.has(path)) return normalizeManagedTextBody(null, path) as Response
  let body: unknown
  try { body = await request.clone().json() } catch { return invalid('Request body must be valid JSON.') }
  const result = normalizeManagedTextBody(body, path)
  return result instanceof Response ? result : null
}

const keys = new Set(['model', 'messages', 'stream', 'stream_options', 'max_tokens', 'max_completion_tokens', 'n', 'temperature', 'top_p'])
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const encoder = new TextEncoder()
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const concreteModel = value => typeof value === 'string' && value.length > 0 && value.length <= 256 && value.isWellFormed() &&
  !/[\s\p{Cc}\p{Cf}*?]/u.test(value) && !['auto', 'gateway/auto', 'openrouter/auto'].includes(value.toLowerCase()) && !/:(nitro|floor)$/i.test(value)

export class EgressTextPolicyError extends Error {
  constructor(code = 'egress_text_invalid_request', status = 400) {
    super(code); this.code = code; this.status = status
  }
}
const invalid = () => { throw new EgressTextPolicyError() }

/** A stricter outbound assertion than WR's ingress policy: never restore a
 * missing cap, and match the actual native model to an immutable allowlist.
 * Independent JavaScript keeps this zero-dependency sidecar free of app/DB/env
 * imports. This limits request shape, not billable usage or supplier charges. */
export function createEgressTextPolicy({ enabled, allowedModels } = {}) {
  if (enabled !== undefined && enabled !== 'true' && enabled !== 'false') throw new Error('Invalid text policy flag')
  let parsed
  if (allowedModels !== undefined) {
    try { parsed = JSON.parse(allowedModels) } catch { throw new Error('Invalid model allowlist') }
    if (!Array.isArray(parsed) || parsed.length !== 2 || parsed.some(model => !concreteModel(model)) || new Set(parsed).size !== 2) {
      throw new Error('Text policy requires two distinct concrete models')
    }
  }
  if (enabled !== 'true') return null
  if (!parsed) throw new Error('Text policy requires an explicit model allowlist')
  const models = new Set(parsed)
  return (bytes, headers = {}) => {
    if (headers['content-encoding'] !== undefined && headers['content-encoding'] !== 'identity') invalid()
    if (headers['content-type'] !== undefined && !/^application\/json(?:\s*;\s*charset=(?:utf-8|"utf-8"))?$/i.test(headers['content-type'])) invalid()
    let body
    try { body = JSON.parse(decoder.decode(bytes)) } catch { invalid() }
    if (!isRecord(body) || Object.keys(body).some(key => !keys.has(key))) invalid()
    if (!concreteModel(body.model) || !models.has(body.model)) throw new EgressTextPolicyError('egress_text_model_denied')
    if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 32) invalid()
    const messages = []
    let size = 0
    for (const message of body.messages) {
      if (!isRecord(message) || Object.keys(message).some(key => key !== 'role' && key !== 'content') ||
          !['system', 'user', 'assistant'].includes(message.role) || typeof message.content !== 'string' || !message.content.isWellFormed()) invalid()
      size += encoder.encode(message.content).byteLength
      if (size > 16384) invalid()
      messages.push({ role: message.role, content: message.content })
    }
    const hasMax = Object.hasOwn(body, 'max_tokens'), hasCompletionMax = Object.hasOwn(body, 'max_completion_tokens')
    if (hasMax === hasCompletionMax) invalid()
    const outputKey = hasMax ? 'max_tokens' : 'max_completion_tokens'
    const output = body[outputKey]
    if (!Number.isInteger(output) || output < 1 || output > 768) invalid()
    if ('n' in body && body.n !== 1) invalid()
    if ('stream' in body && typeof body.stream !== 'boolean') invalid()
    if ('stream_options' in body && (!isRecord(body.stream_options) || Object.keys(body.stream_options).some(key => key !== 'include_usage') ||
        ('include_usage' in body.stream_options && typeof body.stream_options.include_usage !== 'boolean'))) invalid()
    for (const [key, max] of [['temperature', 2], ['top_p', 1]]) {
      if (key in body && (typeof body[key] !== 'number' || !Number.isFinite(body[key]) || body[key] < 0 || body[key] > max)) invalid()
    }
    return Buffer.from(JSON.stringify({
      model: body.model, messages, [outputKey]: output,
      ...('n' in body ? { n: 1 } : {}),
      ...('temperature' in body ? { temperature: body.temperature } : {}),
      ...('top_p' in body ? { top_p: body.top_p } : {}),
      ...('stream' in body ? { stream: body.stream } : {}),
      ...(body.stream === true ? { stream_options: { include_usage: true } } : {}),
    }))
  }
}

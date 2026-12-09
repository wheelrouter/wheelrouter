export const DEFAULT_DEVELOPER_API_ORIGIN = 'http://localhost:3000'

export const DEFAULT_DEVELOPER_QUICKSTART_MODEL = 'openai/gpt-4.1-mini'

export type DeveloperQuickstartErrorCode =
  | 'invalid_api_origin'
  | 'invalid_model_id'

export class DeveloperQuickstartValidationError extends Error {
  readonly code: DeveloperQuickstartErrorCode

  constructor(code: DeveloperQuickstartErrorCode) {
    super(code)
    this.name = 'DeveloperQuickstartValidationError'
    this.code = code
  }
}

export type DeveloperQuickstart = {
  apiBaseUrl: string
  model: string
  snippets: {
    curl: string
    python: string
    typescript: string
  }
}

const MODEL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*(?:\/[A-Za-z0-9][A-Za-z0-9._:-]*)*$/
const MAX_MODEL_ID_LENGTH = 200

export function developerApiBaseUrl(
  apiOrigin: string = DEFAULT_DEVELOPER_API_ORIGIN,
): string {
  if (typeof apiOrigin !== 'string' || apiOrigin.trim() !== apiOrigin || !apiOrigin) {
    throw new DeveloperQuickstartValidationError('invalid_api_origin')
  }

  let parsed: URL
  try {
    parsed = new URL(apiOrigin)
  } catch {
    throw new DeveloperQuickstartValidationError('invalid_api_origin')
  }

  const pathname = parsed.pathname.replace(/\/+$/, '')
  const hasQueryOrHashDelimiter = apiOrigin.includes('?') || apiOrigin.includes('#')
  if (
    (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')
    || parsed.username
    || parsed.password
    || hasQueryOrHashDelimiter
    || (pathname !== '' && pathname !== '/v1')
  ) {
    throw new DeveloperQuickstartValidationError('invalid_api_origin')
  }

  return `${parsed.origin}/v1`
}

export function validateDeveloperModelId(model: string): string {
  if (
    typeof model !== 'string'
    || model.length > MAX_MODEL_ID_LENGTH
    || !MODEL_ID_PATTERN.test(model)
  ) {
    throw new DeveloperQuickstartValidationError('invalid_model_id')
  }

  return model
}

export function buildDeveloperQuickstart(input: {
  apiOrigin?: string
  model?: string
} = {}): DeveloperQuickstart {
  const apiBaseUrl = developerApiBaseUrl(input.apiOrigin)
  const model = validateDeveloperModelId(
    input.model ?? DEFAULT_DEVELOPER_QUICKSTART_MODEL,
  )
  const requestBody = JSON.stringify({
    model,
    messages: [{ role: 'user', content: 'Say hello in one sentence.' }],
  })

  return {
    apiBaseUrl,
    model,
    snippets: {
      curl: `curl --fail-with-body "\${AI_GATEWAY_BASE_URL:-${apiBaseUrl}}/chat/completions" \\
  -H "Authorization: Bearer $AI_GATEWAY_API_KEY" \\
  -H "Content-Type: application/json" \\
  --data '${requestBody}'`,
      python: `import os
from openai import OpenAI

client = OpenAI(
    api_key=os.environ["AI_GATEWAY_API_KEY"],
    base_url=os.getenv("AI_GATEWAY_BASE_URL", "${apiBaseUrl}"),
)

response = client.chat.completions.create(
    model="${model}",
    messages=[{"role": "user", "content": "Say hello in one sentence."}],
)

print(response.choices[0].message.content)`,
      typescript: `import OpenAI from "openai"

const client = new OpenAI({
  apiKey: process.env.AI_GATEWAY_API_KEY,
  baseURL: process.env.AI_GATEWAY_BASE_URL ?? "${apiBaseUrl}",
})

const response = await client.chat.completions.create({
  model: "${model}",
  messages: [{ role: "user", content: "Say hello in one sentence." }],
})

console.log(response.choices[0].message.content)`,
    },
  }
}

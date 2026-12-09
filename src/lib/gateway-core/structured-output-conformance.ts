// Structured-output RESPONSE conformance enforcement.
//
// The request validator (`chat-request-validation.ts`) only checks the *shape*
// of `response_format` on the way in. This module is the gateway-side safety
// net on the way out: when a caller asked for `json_object` or `json_schema`,
// we verify the model actually returned conformant content before the gateway
// hands it back. Providers with native structured-output support are passed
// through and then verified here; providers without it get this check as their
// only guarantee.
//
// Kept provider-neutral on purpose (no provider names, no HTTP). Adapters call
// `enforceStructuredOutputConformance` after the upstream responds. The JSON
// Schema check is a focused, dependency-free structural validator covering the
// common OpenAI/OpenRouter structured-output cases (type, required, properties,
// enum, nested objects/arrays). It is intentionally a subset of full JSON
// Schema, not a heavyweight validator.

export type StructuredOutputSpec =
  | { kind: 'json_object' }
  | { kind: 'json_schema'; schema: Record<string, unknown> | null; name: string }

export type StructuredOutputConformance =
  | { ok: true }
  | { ok: false; code: StructuredOutputErrorCode; message: string }

export type StructuredOutputErrorCode =
  | 'structured_output_not_json'
  | 'structured_output_schema_mismatch'

const supportedSchemaKeywords = new Set([
  'type', 'enum', 'required', 'properties', 'additionalProperties', 'items',
  '$schema', '$id', '$comment', 'title', 'description', 'default', 'examples',
  'deprecated', 'readOnly', 'writeOnly',
])
const supportedSchemaTypes = new Set(['object', 'array', 'string', 'number', 'integer', 'boolean', 'null'])

/** Fail closed before dispatch when the structural validator cannot enforce a schema. */
export function readUnsupportedStructuredOutputSchema(spec: StructuredOutputSpec | null): string | null {
  if (spec?.kind !== 'json_schema') return null
  if (!spec.schema) return 'response_format.json_schema.schema must be a concrete schema object.'
  const visit = (schema: Record<string, unknown>, path: string, depth: number): string | null => {
    if (depth > 64) return `${path} exceeds the supported schema depth.`
    for (const keyword of Object.keys(schema)) {
      if (!supportedSchemaKeywords.has(keyword)) return `${path}.${keyword} is not supported by streaming validation.`
    }
    if (schema.type !== undefined) {
      const types = Array.isArray(schema.type) ? schema.type : [schema.type]
      if (!types.length || types.some((type) => typeof type !== 'string' || !supportedSchemaTypes.has(type))) return `${path}.type is not supported.`
    }
    if (schema.enum !== undefined && !Array.isArray(schema.enum)) return `${path}.enum must be an array.`
    if (schema.required !== undefined && (!Array.isArray(schema.required) || schema.required.some((key) => typeof key !== 'string'))) return `${path}.required must be an array of property names.`
    if (schema.additionalProperties !== undefined && typeof schema.additionalProperties !== 'boolean') return `${path}.additionalProperties schemas are not supported.`
    if (schema.properties !== undefined) {
      if (!isRecord(schema.properties)) return `${path}.properties must be an object.`
      for (const [key, property] of Object.entries(schema.properties)) {
        if (!isRecord(property)) return `${path}.properties.${key} must be a schema object.`
        const unsupported = visit(property, `${path}.properties.${key}`, depth + 1)
        if (unsupported) return unsupported
      }
    }
    if (schema.items !== undefined) {
      if (!isRecord(schema.items)) return `${path}.items must be a single schema object.`
      return visit(schema.items, `${path}.items`, depth + 1)
    }
    return null
  }
  return visit(spec.schema, 'schema', 0)
}

/**
 * Read the structured-output contract a request is asking the response to obey.
 * Returns null when the request did not request a JSON-constrained format, in
 * which case adapters must not touch the response.
 */
export function readStructuredOutputSpec(
  body: Record<string, unknown>,
): StructuredOutputSpec | null {
  const responseFormat = body.response_format

  if (!isRecord(responseFormat)) {
    return null
  }

  if (responseFormat.type === 'json_object') {
    return { kind: 'json_object' }
  }

  if (responseFormat.type === 'json_schema') {
    const jsonSchema = responseFormat.json_schema

    if (!isRecord(jsonSchema)) {
      // The request validator already rejects this shape; treat a malformed
      // spec that slipped through as "no enforceable schema" rather than
      // throwing inside the response path.
      return null
    }

    const name = typeof jsonSchema.name === 'string' ? jsonSchema.name : 'response'

    return {
      kind: 'json_schema',
      name,
      schema: isRecord(jsonSchema.schema) ? jsonSchema.schema : null,
    }
  }

  return null
}

/**
 * Verify a single returned message content string against the requested
 * structured-output contract. The caller is responsible for extracting the
 * content (this stays free of provider response shapes).
 */
export function checkStructuredOutputContent(
  content: string,
  spec: StructuredOutputSpec,
): StructuredOutputConformance {
  let parsed: unknown

  try {
    parsed = JSON.parse(content)
  } catch {
    return {
      ok: false,
      code: 'structured_output_not_json',
      message:
        'The model response did not parse as valid JSON, but the request required a JSON-formatted response.',
    }
  }

  if (spec.kind === 'json_object') {
    // OpenAI's json_object contract guarantees a JSON object, not an arbitrary
    // JSON scalar/array. Mirror that so callers can rely on object access.
    if (!isRecord(parsed)) {
      return {
        ok: false,
        code: 'structured_output_not_json',
        message:
          'The model response parsed as JSON but was not a JSON object, which response_format=json_object requires.',
      }
    }

    return { ok: true }
  }

  if (!spec.schema) {
    // json_schema with no concrete schema object: enforce JSON validity only.
    return { ok: true }
  }

  const violation = findSchemaViolation(parsed, spec.schema, '$')

  if (violation) {
    return {
      ok: false,
      code: 'structured_output_schema_mismatch',
      message: `The model response did not conform to the requested json_schema "${spec.name}": ${violation}`,
    }
  }

  return { ok: true }
}

/**
 * Adapter-facing entry point. Given the (already JSON-parsed) provider response
 * body and the original request body, return a conformance result. Returns
 * `{ ok: true }` when no structured-output contract applies, when the response
 * is an error envelope, or when no assistant content is present to check.
 */
export function enforceStructuredOutputConformance(
  requestBody: Record<string, unknown>,
  responseBody: unknown,
): StructuredOutputConformance {
  const spec = readStructuredOutputSpec(requestBody)

  if (!spec) {
    return { ok: true }
  }

  if (!isRecord(responseBody)) {
    return { ok: true }
  }

  // Never second-guess an upstream error payload; it is surfaced as-is.
  if ('error' in responseBody && responseBody.error) {
    return { ok: true }
  }

  const content = readPrimaryMessageContent(responseBody)

  if (content === null) {
    // No textual assistant content to validate (e.g. a pure tool_calls turn).
    // Structured-output enforcement does not apply to tool-call responses.
    return { ok: true }
  }

  return checkStructuredOutputContent(content, spec)
}

function readPrimaryMessageContent(responseBody: Record<string, unknown>): string | null {
  const choices = responseBody.choices

  if (!Array.isArray(choices) || choices.length === 0) {
    return null
  }

  const firstChoice = choices[0]

  if (!isRecord(firstChoice)) {
    return null
  }

  const message = firstChoice.message

  if (!isRecord(message)) {
    return null
  }

  // A tool-call-only turn has null content; structured output does not apply.
  if (
    (message.content === null || typeof message.content === 'undefined') &&
    Array.isArray(message.tool_calls)
  ) {
    return null
  }

  if (typeof message.content === 'string') {
    return message.content
  }

  // OpenAI-style content-part arrays: concatenate text parts so a provider that
  // returns structured output as text parts is still validated.
  if (Array.isArray(message.content)) {
    const text = message.content
      .filter(isRecord)
      .filter((part) => part.type === 'text' && typeof part.text === 'string')
      .map((part) => part.text as string)
      .join('')

    return text.length > 0 ? text : null
  }

  return null
}

/**
 * Focused JSON Schema structural check. Returns a human-readable violation
 * string, or null when `value` conforms. Supports the subset of JSON Schema
 * that structured-output requests realistically use.
 */
function findSchemaViolation(
  value: unknown,
  schema: Record<string, unknown>,
  path: string,
): string | null {
  const type = schema.type

  if (typeof type === 'string') {
    const typeViolation = checkType(value, type, path)

    if (typeViolation) {
      return typeViolation
    }
  } else if (Array.isArray(type)) {
    const matchesAny = type.some(
      (candidate) =>
        typeof candidate === 'string' && checkType(value, candidate, path) === null,
    )

    if (!matchesAny) {
      return `${path} did not match any of the allowed types ${JSON.stringify(type)}`
    }
  }

  if (Array.isArray(schema.enum)) {
    const matches = schema.enum.some((candidate) => deepEqual(candidate, value))

    if (!matches) {
      return `${path} is not one of the allowed enum values`
    }
  }

  if (type === 'object' || isRecord(value)) {
    if (!isRecord(value)) {
      return `${path} was expected to be an object`
    }

    const required = Array.isArray(schema.required) ? schema.required : []

    for (const key of required) {
      if (typeof key === 'string' && !Object.hasOwn(value, key)) {
        return `${path} is missing required property "${key}"`
      }
    }

    const properties = isRecord(schema.properties) ? schema.properties : {}

    for (const [key, propSchema] of Object.entries(properties)) {
      if (Object.hasOwn(value, key) && isRecord(propSchema)) {
        const violation = findSchemaViolation(value[key], propSchema, `${path}.${key}`)

        if (violation) {
          return violation
        }
      }
    }

    if (schema.additionalProperties === false) {
      const allowed = new Set(Object.keys(properties))
      const extra = Object.keys(value).find((key) => !allowed.has(key))

      if (extra !== undefined) {
        return `${path} has unexpected property "${extra}" (additionalProperties is false)`
      }
    }
  }

  if (type === 'array' || Array.isArray(value)) {
    if (!Array.isArray(value)) {
      return `${path} was expected to be an array`
    }

    if (isRecord(schema.items)) {
      for (const [index, item] of value.entries()) {
        const violation = findSchemaViolation(item, schema.items, `${path}[${index}]`)

        if (violation) {
          return violation
        }
      }
    }
  }

  return null
}

function checkType(value: unknown, type: string, path: string): string | null {
  switch (type) {
    case 'object':
      return isRecord(value) ? null : `${path} was expected to be an object`
    case 'array':
      return Array.isArray(value) ? null : `${path} was expected to be an array`
    case 'string':
      return typeof value === 'string' ? null : `${path} was expected to be a string`
    case 'number':
      return typeof value === 'number' && Number.isFinite(value)
        ? null
        : `${path} was expected to be a number`
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value)
        ? null
        : `${path} was expected to be an integer`
    case 'boolean':
      return typeof value === 'boolean' ? null : `${path} was expected to be a boolean`
    case 'null':
      return value === null ? null : `${path} was expected to be null`
    default:
      // Unknown JSON Schema type keyword: do not fabricate a violation.
      return null
  }
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true
  }

  if (typeof a !== typeof b) {
    return false
  }

  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => deepEqual(item, b[index]))
  }

  if (isRecord(a) && isRecord(b)) {
    const keysA = Object.keys(a)
    const keysB = Object.keys(b)

    return (
      keysA.length === keysB.length &&
      keysA.every((key) => deepEqual(a[key], b[key]))
    )
  }

  return false
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return Boolean(input) && typeof input === 'object' && !Array.isArray(input)
}

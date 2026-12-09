type JsonPrimitive = boolean | number | string | null
type JsonValue = JsonPrimitive | Array<JsonValue> | { [key: string]: JsonValue }

const PLAIN_SCALAR = /^[A-Za-z0-9_./:@-]+$/

export function serializeOpenApiYaml(value: unknown) {
  return `${serializeYamlValue(toJsonValue(value), 0)}\n`
}

function serializeYamlValue(value: JsonValue, depth: number): string {
  if (Array.isArray(value)) {
    return serializeYamlArray(value, depth)
  }

  if (isPlainObject(value)) {
    return serializeYamlObject(value, depth)
  }

  return formatScalar(value)
}

function serializeYamlObject(value: { [key: string]: JsonValue }, depth: number) {
  const lines: Array<string> = []

  for (const [key, child] of Object.entries(value)) {
    const prefix = `${indent(depth)}${formatKey(key)}:`

    if (isInlineScalar(child)) {
      lines.push(`${prefix} ${formatScalar(child)}`)
      continue
    }

    if (isEmptyCollection(child)) {
      lines.push(`${prefix} ${Array.isArray(child) ? '[]' : '{}'}`)
      continue
    }

    lines.push(prefix)
    lines.push(serializeYamlValue(child, depth + 1))
  }

  return lines.join('\n')
}

function serializeYamlArray(value: Array<JsonValue>, depth: number) {
  const lines: Array<string> = []

  for (const child of value) {
    const prefix = `${indent(depth)}-`

    if (isInlineScalar(child)) {
      lines.push(`${prefix} ${formatScalar(child)}`)
      continue
    }

    if (isEmptyCollection(child)) {
      lines.push(`${prefix} ${Array.isArray(child) ? '[]' : '{}'}`)
      continue
    }

    // Nested OpenAPI arrays frequently contain objects. Keeping the child on
    // following indented lines avoids fragile inline YAML for complex schemas.
    lines.push(prefix)
    lines.push(serializeYamlValue(child, depth + 1))
  }

  return lines.join('\n')
}

function formatKey(value: string) {
  return PLAIN_SCALAR.test(value) ? value : JSON.stringify(value)
}

function formatScalar(value: JsonPrimitive) {
  if (value === null) {
    return 'null'
  }

  if (typeof value === 'string') {
    if (value === '') {
      return '""'
    }

    return PLAIN_SCALAR.test(value) ? value : JSON.stringify(value)
  }

  return String(value)
}

function indent(depth: number) {
  return '  '.repeat(depth)
}

function isInlineScalar(value: JsonValue): value is JsonPrimitive {
  return value === null || typeof value !== 'object'
}

function isEmptyCollection(value: JsonValue) {
  return (
    (Array.isArray(value) && value.length === 0) ||
    (isPlainObject(value) && Object.keys(value).length === 0)
  )
}

function isPlainObject(value: JsonValue): value is { [key: string]: JsonValue } {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function toJsonValue(value: unknown): JsonValue {
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'number' ||
    typeof value === 'string'
  ) {
    return value
  }

  if (Array.isArray(value)) {
    return value.map(toJsonValue)
  }

  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, toJsonValue(child)]),
    )
  }

  return null
}

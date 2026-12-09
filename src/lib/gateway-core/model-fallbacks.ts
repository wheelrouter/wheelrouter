export function readRequestedModelIds(body: Record<string, unknown>) {
  const primaryModel = readNonEmptyString(body.model)
  const fallbackModels = Array.isArray(body.models)
    ? body.models.flatMap((item) => {
        const model = readNonEmptyString(item)
        return model ? [model] : []
      })
    : []

  // OpenRouter's contract is "model first, then models[]". Keeping this in a
  // shared helper prevents auth budgeting, route execution, and metadata from
  // drifting into different fallback orders.
  return uniqueStrings([
    ...(primaryModel ? [primaryModel] : []),
    ...fallbackModels,
  ])
}

function readNonEmptyString(input: unknown) {
  return typeof input === 'string' && input.trim().length > 0
    ? input.trim()
    : null
}

function uniqueStrings(input: Array<string>) {
  const seen = new Set<string>()
  const output: Array<string> = []

  for (const value of input) {
    if (seen.has(value)) {
      continue
    }

    seen.add(value)
    output.push(value)
  }

  return output
}

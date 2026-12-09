const maxByokPolicyItems = 100

type ByokPolicyParseResult =
  | { ok: true; value: string | null }
  | { error: string; ok: false }

export function parseByokPolicyList(
  input: unknown,
  fieldName: string,
): ByokPolicyParseResult {
  if (input === undefined || input === null) {
    return { ok: true, value: null }
  }

  if (!Array.isArray(input)) {
    return {
      error: `${fieldName} must be an array of non-empty strings or null.`,
      ok: false,
    }
  }

  if (input.length > maxByokPolicyItems) {
    return {
      error: `${fieldName} must contain at most ${maxByokPolicyItems} items.`,
      ok: false,
    }
  }

  const values: string[] = []

  for (const value of input) {
    if (typeof value !== 'string' || !value.trim()) {
      return {
        error: `${fieldName} must be an array of non-empty strings or null.`,
        ok: false,
      }
    }

    values.push(value.trim())
  }

  return { ok: true, value: JSON.stringify(values) }
}

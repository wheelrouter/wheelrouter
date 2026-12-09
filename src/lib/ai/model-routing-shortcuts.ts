export type ModelRoutingShortcut = {
  modelId: string
  shortcut: 'floor' | 'nitro' | null
  sort: 'price' | 'throughput' | null
}

export function readModelRoutingShortcut(input: unknown): ModelRoutingShortcut | null {
  if (typeof input !== 'string') {
    return null
  }

  if (input.endsWith(':nitro')) {
    return {
      modelId: input.slice(0, -':nitro'.length),
      shortcut: 'nitro',
      sort: 'throughput',
    }
  }

  if (input.endsWith(':floor')) {
    return {
      modelId: input.slice(0, -':floor'.length),
      shortcut: 'floor',
      sort: 'price',
    }
  }

  return {
    modelId: input,
    shortcut: null,
    sort: null,
  }
}

export function applyModelRoutingShortcut(
  body: Record<string, unknown>,
  shortcut: ModelRoutingShortcut,
) {
  if (!shortcut.sort || hasExplicitProviderSort(body.provider)) {
    return body
  }

  // OpenRouter accepts model suffixes like `:nitro` and `:floor` as compact
  // routing hints. Keep that hint inside the gateway provider policy instead
  // of forwarding the suffix to upstream providers.
  return {
    ...body,
    provider: {
      ...(isRecord(body.provider) ? body.provider : {}),
      sort: shortcut.sort,
    },
  }
}

function hasExplicitProviderSort(input: unknown) {
  return isRecord(input) && typeof input.sort !== 'undefined'
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return Boolean(input) && typeof input === 'object' && !Array.isArray(input)
}

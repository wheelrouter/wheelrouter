import type { GatewayModel } from '#/lib/ai/models'

// OpenRouter exposes a "latest" alias syntax so callers can target the newest
// concrete model for a vendor/family without hard-coding a version. Two forms
// are accepted:
//
//   ~<vendor>/<family>-latest   (OpenRouter's exact tilde-prefixed syntax)
//   <vendor>/<family>-latest    (plain form, same semantics)
//
// Resolution is provider-neutral: it lives in the catalog layer and runs before
// routing, so every OpenAI-compatible surface (chat, responses, embeddings,
// text) inherits it. Unknown vendors/families resolve to null so the caller can
// fall through to its normal not-found / 404 behavior.

export type LatestAliasRequest = {
  /** Provider/author segment, e.g. `anthropic`. */
  vendor: string
  /**
   * Optional family stem between the vendor and the `-latest` suffix. For
   * `anthropic/claude-latest` this is `claude`; for a bare `anthropic/latest`
   * it is empty (any model owned by the vendor qualifies).
   */
  family: string
}

/**
 * Parse a model id into a latest-alias request, or return null when the id is
 * not a `-latest` alias. Accepts the OpenRouter `~` prefix.
 */
export function parseLatestModelAlias(
  modelId: unknown,
): LatestAliasRequest | null {
  if (typeof modelId !== 'string') {
    return null
  }

  // Strip the optional OpenRouter `~` prefix.
  const normalized = modelId.startsWith('~') ? modelId.slice(1) : modelId

  const slashIndex = normalized.indexOf('/')
  if (slashIndex <= 0) {
    return null
  }

  const vendor = normalized.slice(0, slashIndex)
  const remainder = normalized.slice(slashIndex + 1)

  if (remainder === 'latest') {
    return { vendor, family: '' }
  }

  if (remainder.endsWith('-latest')) {
    return { vendor, family: remainder.slice(0, -'-latest'.length) }
  }

  return null
}

/**
 * Resolve a `-latest` alias to the concrete newest model id for the requested
 * vendor/family, or null when nothing matches.
 *
 * "Newest" is derived deterministically from version numbers embedded in the
 * model id (e.g. `claude-opus-4.1` > `claude-sonnet-4`). When versions tie we
 * keep catalog order so the result is stable and does not depend on a mutable
 * release-date field the catalog does not currently track.
 */
export function resolveLatestModelAlias(
  modelId: unknown,
  models: ReadonlyArray<GatewayModel>,
): string | null {
  const request = parseLatestModelAlias(modelId)
  if (!request) {
    return null
  }

  const candidates = models.filter((model) => {
    if (model.provider !== request.vendor && model.ownedBy !== request.vendor) {
      return false
    }

    if (request.family === '') {
      return true
    }

    // Family must match the leading segment of the model slug so
    // `anthropic/claude-latest` does not pick a non-claude model.
    const slug = modelSlug(model.id)
    return slug === request.family || slug.startsWith(`${request.family}-`)
  })

  if (candidates.length === 0) {
    return null
  }

  let newest = candidates[0]!

  for (const candidate of candidates.slice(1)) {
    if (compareCandidates(candidate, newest, request.family) > 0) {
      newest = candidate
    }
  }

  return newest.id
}

/**
 * Return the dynamic OpenRouter-style latest aliases that currently resolve to
 * this concrete model. This makes request-time alias support discoverable from
 * `/models` without publishing aliases for families the local catalog cannot
 * actually serve.
 */
export function listLatestModelAliasesForModel(
  model: GatewayModel,
  models: ReadonlyArray<GatewayModel>,
) {
  const aliases = new Set<string>()
  const providerLatest = `~${model.provider}/latest`

  if (resolveLatestModelAlias(providerLatest, models) === model.id) {
    aliases.add(providerLatest)
  }

  for (const family of latestAliasFamilies(model.id)) {
    const alias = `~${model.provider}/${family}-latest`
    if (resolveLatestModelAlias(alias, models) === model.id) {
      aliases.add(alias)
    }
  }

  return Array.from(aliases)
}

/**
 * Order two family candidates. Higher version wins; on a version tie a model
 * whose slug exactly equals the requested family wins (so `gpt-4.1-latest`
 * resolves to `gpt-4.1`, not `gpt-4.1-mini`); otherwise catalog order is kept.
 */
function compareCandidates(
  candidate: GatewayModel,
  current: GatewayModel,
  family: string,
) {
  const versionDelta = compareVersionKeys(
    versionKey(candidate.id),
    versionKey(current.id),
  )
  if (versionDelta !== 0) {
    return versionDelta
  }

  if (family !== '') {
    const candidateExact = modelSlug(candidate.id) === family ? 1 : 0
    const currentExact = modelSlug(current.id) === family ? 1 : 0
    if (candidateExact !== currentExact) {
      return candidateExact - currentExact
    }

    // When version numbers tie, prefer the base family model over a variant
    // suffix. Example: `~openai/gpt-latest` should pick `gpt-4.1`, not the
    // earlier catalog entry `gpt-4.1-mini`.
    const candidateSlugLength = modelSlug(candidate.id).length
    const currentSlugLength = modelSlug(current.id).length
    if (candidateSlugLength !== currentSlugLength) {
      return currentSlugLength - candidateSlugLength
    }
  }

  return 0
}

function modelSlug(modelId: string) {
  const slashIndex = modelId.indexOf('/')
  return slashIndex === -1 ? modelId : modelId.slice(slashIndex + 1)
}

function latestAliasFamilies(modelId: string) {
  const slug = modelSlug(modelId)
  const versionMatch = slug.match(/\d+(?:\.\d+)*/)

  if (!versionMatch || versionMatch.index === undefined) {
    return []
  }

  const versionlessStem = slug
    .slice(0, versionMatch.index)
    .replace(/[-_]+$/g, '')
  const versionedStem = slug
    .slice(0, versionMatch.index + versionMatch[0].length)
    .replace(/[-_]+$/g, '')

  if (!versionlessStem) {
    return []
  }

  const broadFamily = versionlessStem.split(/[-_]/)[0]
  return Array.from(
    new Set([broadFamily, versionlessStem, versionedStem].filter(Boolean)),
  )
}

/**
 * Extract an ordered list of numeric version components from a model id so two
 * models in the same family can be compared. `claude-opus-4.1` -> [4, 1];
 * `gpt-4.1-mini` -> [4, 1]. Ids without version numbers compare as lowest.
 */
function versionKey(modelId: string): Array<number> {
  const slug = modelSlug(modelId)
  const matches = slug.match(/\d+(?:\.\d+)?/g)
  if (!matches) {
    return []
  }

  // Split each match on `.` so `4.1` becomes [4, 1] and orders correctly
  // against a hypothetical `4.2`.
  return matches.flatMap((token) =>
    token.split('.').map((part) => Number.parseInt(part, 10)),
  )
}

function compareVersionKeys(a: Array<number>, b: Array<number>) {
  const length = Math.max(a.length, b.length)
  for (let index = 0; index < length; index += 1) {
    const left = a[index] ?? 0
    const right = b[index] ?? 0
    if (left !== right) {
      return left - right
    }
  }
  return 0
}

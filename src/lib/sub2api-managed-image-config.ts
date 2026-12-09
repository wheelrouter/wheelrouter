type Environment = Readonly<Record<string, string | undefined>>

export type ManagedImageModel = {
  allowedQualities: string[]
  allowedSizes: string[]
  id: string
  maxImages: number
  name: string
  upstreamModel: string
  maxCostMicroUsd: number
}

const IMAGE_SIZE_PATTERN = /^\d{2,5}x\d{2,5}$/
const IMAGE_QUALITIES = new Set(['auto', 'low', 'medium', 'high'])

/** Media activation is an explicit priced allowlist. Native `/v1/models` does
 * not carry enough modality and worst-case price evidence for safe admission. */
export function readManagedImageModels(env: Environment = process.env): ManagedImageModel[] {
  const raw = env.SUB2API_MANAGED_IMAGE_MODELS_JSON?.trim()
  if (!raw) return []
  let value: unknown
  try { value = JSON.parse(raw) }
  catch { throw new Error('managed_core_image_models_invalid') }
  if (!Array.isArray(value) || value.length > 100) throw new Error('managed_core_image_models_invalid')
  const ids = new Set<string>()
  const upstreamModels = new Set<string>()
  return value.map(entry => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error('managed_core_image_models_invalid')
    const row = entry as Record<string, unknown>
    const id = modelId(row.id)
    const upstreamModel = modelId(row.upstream_model)
    const name = typeof row.name === 'string' ? row.name.trim() : ''
    const maxCostMicroUsd = row.max_cost_micro_usd
    const maxImages = row.max_images
    const allowedSizes = stringList(row.allowed_sizes, value => IMAGE_SIZE_PATTERN.test(value))
    const allowedQualities = stringList(row.allowed_qualities, value => IMAGE_QUALITIES.has(value))
    if (!name || name.length > 120 || /[\r\n]/.test(name) || typeof maxCostMicroUsd !== 'number' ||
        !Number.isSafeInteger(maxCostMicroUsd) || maxCostMicroUsd < 1 || maxCostMicroUsd > 1_000_000_000 ||
        typeof maxImages !== 'number' || !Number.isSafeInteger(maxImages) || maxImages < 1 || maxImages > 10 ||
        !allowedSizes.length || !allowedQualities.length ||
        ids.has(id) || upstreamModels.has(upstreamModel)) {
      throw new Error('managed_core_image_models_invalid')
    }
    ids.add(id); upstreamModels.add(upstreamModel)
    return { id, name, upstreamModel, maxCostMicroUsd, maxImages, allowedSizes, allowedQualities }
  })
}

function stringList(value: unknown, valid: (entry: string) => boolean) {
  if (!Array.isArray(value) || value.length > 20) throw new Error('managed_core_image_models_invalid')
  const normalized = value.map(entry => typeof entry === 'string' ? entry.trim() : '')
  if (normalized.some(entry => !entry || !valid(entry)) || new Set(normalized).size !== normalized.length) {
    throw new Error('managed_core_image_models_invalid')
  }
  return normalized
}

function modelId(value: unknown) {
  if (typeof value !== 'string') throw new Error('managed_core_image_models_invalid')
  const normalized = value.trim()
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._:/~-]{0,199}$/.test(normalized)) {
    throw new Error('managed_core_image_models_invalid')
  }
  return normalized
}

export type GenerationPlaygroundRecovery = {
  generation_id: string
  href: string
  model: string
  object: 'generation_playground_recovery'
  redaction: {
    api_key_included: false
    prompt_included: false
  }
  source: 'activity'
}

export function buildGenerationPlaygroundRecovery(input: {
  generationId: string
  model: string
}): GenerationPlaygroundRecovery | null {
  const generationId = readBoundedValue(input.generationId, 200)
  const model = readBoundedValue(input.model, 200)
  if (!generationId || !model) return null

  const search = new URLSearchParams({
    generation: generationId,
    model,
    source: 'activity',
  })

  return {
    generation_id: generationId,
    href: `/playground?${search.toString()}`,
    model,
    object: 'generation_playground_recovery',
    redaction: {
      api_key_included: false,
      prompt_included: false,
    },
    source: 'activity',
  }
}

function readBoundedValue(value: string, maxLength: number) {
  const normalized = value.trim()
  return normalized && normalized.length <= maxLength ? normalized : null
}

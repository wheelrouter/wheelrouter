import { describe, expect, it } from 'vitest'

import { buildGenerationPlaygroundRecovery } from './generation-playground-recovery'

describe('generation Playground recovery', () => {
  it('preserves an exact runtime model and generation without sensitive state', () => {
    expect(
      buildGenerationPlaygroundRecovery({
        generationId: 'gen/runtime 305',
        model: 'fixture/runtime-model-0305',
      }),
    ).toEqual({
      generation_id: 'gen/runtime 305',
      href:
        '/playground?generation=gen%2Fruntime+305&model=fixture%2Fruntime-model-0305&source=activity',
      model: 'fixture/runtime-model-0305',
      object: 'generation_playground_recovery',
      redaction: {
        api_key_included: false,
        prompt_included: false,
      },
      source: 'activity',
    })
  })

  it('rejects empty and oversized identifiers', () => {
    expect(
      buildGenerationPlaygroundRecovery({ generationId: '', model: 'model' }),
    ).toBeNull()
    expect(
      buildGenerationPlaygroundRecovery({
        generationId: 'generation',
        model: 'x'.repeat(201),
      }),
    ).toBeNull()
  })
})

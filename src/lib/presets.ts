import { createServerFn } from '@tanstack/react-start'

export const listPresets = createServerFn({ method: 'GET' }).handler(async () => {
  const { listPresetsForCurrentUser } = await import('#/lib/presets.server')
  return listPresetsForCurrentUser()
})

export const getPresetDetail = createServerFn({ method: 'GET' })
  .validator((input: { id: string }) => input)
  .handler(async ({ data }) => {
    const { getPresetDetailForCurrentUser } = await import('#/lib/presets.server')
    return getPresetDetailForCurrentUser(data.id)
  })

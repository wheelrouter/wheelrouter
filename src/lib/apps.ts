import { createServerFn } from '@tanstack/react-start'

export const listDeveloperApps = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { listDeveloperAppsForCurrentUser } = await import('#/lib/apps.server')
    return listDeveloperAppsForCurrentUser()
  },
)

export const getPublicDeveloperApp = createServerFn({ method: 'GET' })
  .validator((appId: string) => appId)
  .handler(async ({ data }) => {
    const { getPublicDeveloperAppProfile } = await import('#/lib/apps.server')
    return getPublicDeveloperAppProfile(data)
  })

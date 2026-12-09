import { createServerFn } from '@tanstack/react-start'

// Read the active Better Auth instance, not the Vite build-time environment.
// Only provider names may cross the server/client boundary.
export const getRuntimeSocialProviders = createServerFn({ method: 'GET' }).handler(async () => {
  const { getRequest } = await import('@tanstack/react-start/server')
  const { getRequestAuth } = await import('#/lib/auth')
  const providers = getRequestAuth(getRequest()).options.socialProviders ?? {}
  return (['google', 'github', 'wechat', 'slack'] as const).filter(
    provider => Boolean(providers[provider]),
  )
})

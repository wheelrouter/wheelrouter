import { createServerFn } from '@tanstack/react-start'

export const listProviderCredentials = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { listProviderCredentialsForCurrentUser } = await import(
      '#/lib/byok.server'
    )
    return listProviderCredentialsForCurrentUser()
  },
)

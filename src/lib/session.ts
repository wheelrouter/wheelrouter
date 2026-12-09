import { createServerFn } from '@tanstack/react-start'

export const getCurrentSession = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { readCurrentSession } = await import('#/lib/session.server')
    return readCurrentSession()
  },
)

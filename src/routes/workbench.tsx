import { createFileRoute, redirect } from '@tanstack/react-router'

import { getCurrentSession } from '#/lib/session'

/** Compatibility entry for older bookmarks and authentication callbacks. */
export const Route = createFileRoute('/workbench')({
  beforeLoad: async ({ location }) => {
    const session = await getCurrentSession()
    if (!session) throw redirect({ to: '/login' })
    throw redirect({
      to: '/dashboard',
      hash: 'workspace-activity',
      search: location.search,
      replace: true,
    })
  },
})

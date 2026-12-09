import { createRouter as createTanStackRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'

// Shown while a navigation's loader is still running. Without it, TanStack keeps
// the PREVIOUS page's content on screen (under the already-changed URL) until
// the new route resolves — which on a slow route like /dashboard looked like a
// broken double navigation ('跳转2次'). This presents a clean loading state
// instead. It only renders during client-side navigations, never on SSR.
function RoutePending() {
  return (
    <div className="route-pending" role="status" aria-label="Loading">
      <span className="route-pending-spinner" />
    </div>
  )
}

export function getRouter() {
  const router = createTanStackRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: 'intent',
    // Keep an intent-preload (on hover/touch) fresh long enough that the click
    // that follows REUSES it instead of re-running the route's beforeLoad +
    // loader from scratch. With 0 the preload was stale instantly, so every
    // hover→click loaded the route twice.
    defaultPreloadStaleTime: 30_000,
    // Swap to the pending UI quickly instead of lingering on the old page, but
    // hold it briefly once shown so it doesn't flicker on fast loads.
    defaultPendingMs: 120,
    defaultPendingMinMs: 300,
    defaultPendingComponent: RoutePending,
  })

  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}

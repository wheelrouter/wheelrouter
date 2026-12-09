import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/providers/preflight')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const [
          { findByokCredentialsForRoute },
          { gatewayProviders },
          { deriveFirstPartyChatKeyHashForUser },
          { createProviderRuntimePreflight },
          { readCurrentSession },
          { ensureDefaultWorkspaceForUser, resolveWorkspaceRoleForUser },
        ] = await Promise.all([
          import('#/lib/byok.server'),
          import('#/lib/ai/providers'),
          import('#/lib/chat-key.server'),
          import('#/lib/provider-runtime-preflight.server'),
          import('#/lib/session.server'),
          import('#/lib/workspaces.server'),
        ])
        const url = new URL(request.url)
        const session = await readCurrentSession()
        const privateHeaders = {
          'cache-control': 'private, no-store',
          vary: 'Cookie',
        }
        const hasRequestedWorkspace = url.searchParams.has('workspace_id')
        const requestedWorkspaceId = url.searchParams.get('workspace_id')?.trim()
        const workspaceId = session
          ? hasRequestedWorkspace
            ? requestedWorkspaceId
              ? (await resolveWorkspaceRoleForUser(
                  session.user.id,
                  requestedWorkspaceId,
                ))?.workspaceId
              : undefined
            : (await ensureDefaultWorkspaceForUser(session.user.id)).id
          : null
        if (session && !workspaceId) {
          return Response.json(
            { error: 'Workspace not found.' },
            { headers: privateHeaders, status: 404 },
          )
        }
        const requestedProvider = gatewayProviders.find(
          (provider) => provider.id === url.searchParams.get('provider'),
        )?.id
        const modelId = url.searchParams.get('model')?.trim()
        const credentials =
          session && workspaceId && requestedProvider && modelId
            ? await findByokCredentialsForRoute({
                apiKeyHash: deriveFirstPartyChatKeyHashForUser(
                  session.user.id,
                  workspaceId,
                ),
                modelId,
                provider: requestedProvider,
                userId: session.user.id,
                workspaceId,
              })
            : []
        const configuredByokProviders =
          credentials.length > 0 && requestedProvider ? [requestedProvider] : []

        return Response.json(
          await createProviderRuntimePreflight({
            configuredByokProviders,
            modelId: url.searchParams.get('model'),
            provider: url.searchParams.get('provider'),
          }),
          { headers: privateHeaders },
        )
      },
    },
  },
})

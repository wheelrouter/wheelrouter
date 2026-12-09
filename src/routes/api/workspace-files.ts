import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/workspace-files')({
  server: { handlers: {
    GET: async ({ request }) => (await import('#/lib/workspace-files-api.server')).handleWorkspaceFilesRequest(request),
    POST: async ({ request }) => (await import('#/lib/workspace-files-api.server')).handleWorkspaceFilesRequest(request),
    DELETE: async ({ request }) => (await import('#/lib/workspace-files-api.server')).handleWorkspaceFilesRequest(request),
  } },
})

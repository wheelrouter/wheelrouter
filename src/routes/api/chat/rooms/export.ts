import { createFileRoute } from '@tanstack/react-router'

const privateHeaders = {
  'cache-control': 'private, no-store',
  vary: 'Cookie',
}

export const Route = createFileRoute('/api/chat/rooms/export')({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { exportChatHistoryForCurrentAccount } = await import(
            '#/lib/chat-history-export.server'
          )
          const exported = await exportChatHistoryForCurrentAccount()

          if (exported instanceof Response) {
            return withPrivateHeaders(exported)
          }

          return Response.json(exported, {
            headers: {
              ...privateHeaders,
              'content-disposition': 'attachment; filename="ai-gateway-chat-history.json"',
            },
          })
        } catch (error) {
          console.error('Could not export Chat history', error)
          return Response.json(
            {
              code: 'chat_history_export_unavailable',
              error: 'Chat history export is temporarily unavailable.',
            },
            { headers: privateHeaders, status: 503 },
          )
        }
      },
    },
  },
})

function withPrivateHeaders(response: Response) {
  const headers = new Headers(response.headers)
  headers.set('cache-control', privateHeaders['cache-control'])
  headers.set('vary', privateHeaders.vary)
  return new Response(response.body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  })
}

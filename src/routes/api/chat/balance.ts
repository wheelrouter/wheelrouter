import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/chat/balance')({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { getChatBalanceForCurrentUser } = await import(
            '#/lib/chat-balance.server'
          )
          const result = await getChatBalanceForCurrentUser()
          return Response.json(result)
        } catch (error) {
          if (error instanceof Response) {
            return error
          }
          console.error('Could not fetch chat balance', error)
          return Response.json(
            { error: { code: 'balance_fetch_failed', message: 'Could not fetch balance.' } },
            { status: 503 },
          )
        }
      },
    },
  },
})

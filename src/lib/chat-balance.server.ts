import { readCurrentSession } from '#/lib/session.server'
import { getCreditSummaryForUser } from '#/lib/credits.server'

export async function getChatBalanceForCurrentUser(): Promise<{
  balance_micro_usd: number
  balance: number
}> {
  const session = await readCurrentSession()
  if (!session) {
    throw new Response('Unauthorized', { status: 401 })
  }

  const result = await getCreditSummaryForUser(session.user.id)
  return {
    balance_micro_usd: result.data.balance_micro_usd,
    balance: result.data.balance,
  }
}

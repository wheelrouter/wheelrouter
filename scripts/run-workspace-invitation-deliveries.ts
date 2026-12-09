import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

type DeliveryResult = 'sent' | 'unavailable'

type DeliverySummary = {
  attempted: number
  command: 'workspace-invitation-deliveries'
  failed: number
  limit: number
  ok: boolean
  sent: number
  unavailable: number
}

type CliDependencies = {
  retryDeliveries?: (limit: number) => Promise<Array<DeliveryResult>>
  write?: (line: string) => void
}

export function parseWorkspaceInvitationDeliveryArgs(args: Array<string>) {
  if (args.length === 0) return { limit: 20 }

  let rawLimit: string | undefined
  if (args.length === 2 && args[0] === '--limit') {
    rawLimit = args[1]
  } else if (args.length === 1 && args[0]?.startsWith('--limit=')) {
    rawLimit = args[0].slice('--limit='.length)
  } else {
    throw new Error('Usage: workspace-invitations:deliver [--limit <1-100>]')
  }

  if (!rawLimit || !/^\d+$/.test(rawLimit)) {
    throw new Error('The delivery limit must be an integer from 1 to 100.')
  }
  const limit = Number(rawLimit)
  if (limit < 1 || limit > 100) {
    throw new Error('The delivery limit must be an integer from 1 to 100.')
  }
  return { limit }
}

export async function runWorkspaceInvitationDeliveryCli(
  args: Array<string>,
  dependencies: CliDependencies = {},
) {
  const write = dependencies.write ?? ((line: string) => process.stdout.write(`${line}\n`))
  let limit = 20

  try {
    const parsedArgs = parseWorkspaceInvitationDeliveryArgs(args)
    limit = parsedArgs.limit
    const retryDeliveries = dependencies.retryDeliveries ?? defaultRetryDeliveries
    const results = await retryDeliveries(limit)
    const sent = results.filter((result) => result === 'sent').length
    const unavailable = results.length - sent
    const summary: DeliverySummary = {
      attempted: results.length,
      command: 'workspace-invitation-deliveries',
      failed: unavailable,
      limit,
      ok: unavailable === 0,
      sent,
      unavailable,
    }
    write(JSON.stringify(summary))
    return summary.ok ? 0 : 1
  } catch (error) {
    write(
      JSON.stringify({
        attempted: 0,
        command: 'workspace-invitation-deliveries',
        error:
          error instanceof Error
            ? error.message
            : 'Workspace invitation delivery failed.',
        failed: 1,
        limit,
        ok: false,
        sent: 0,
        unavailable: 0,
      }),
    )
    return 1
  }
}

async function defaultRetryDeliveries(limit: number) {
  const { retryWorkspaceInvitationDeliveries } = await import('#/lib/workspaces.server')
  return retryWorkspaceInvitationDeliveries(limit)
}

const isMain =
  typeof process.argv[1] === 'string' &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isMain) {
  process.exitCode = await runWorkspaceInvitationDeliveryCli(process.argv.slice(2))
}

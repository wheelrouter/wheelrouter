import { pathToFileURL } from 'node:url'

import { readOffSessionAutoTopUpConfig } from '../src/lib/off-session-auto-top-up-config.server'

type ReadinessBlocker =
  | 'invalid_arguments'
  | 'invalid_configuration'
  | 'not_enabled'

export type OffSessionAutoTopUpReadiness = Readonly<{
  status: 'disabled' | 'invalid' | 'ready'
  ready: boolean
  enabled: boolean
  requireEnabled: boolean
  acceptanceRecorded: boolean
  managedNativeCheckoutConsistent: boolean
  blocker: ReadinessBlocker | null
}>

type ReadinessOptions = Readonly<{ requireEnabled?: boolean }>

export function inspectOffSessionAutoTopUpReadiness(
  environment: NodeJS.ProcessEnv,
  options: ReadinessOptions = {},
): OffSessionAutoTopUpReadiness {
  const requireEnabled = options.requireEnabled ?? false

  try {
    const billingEnvironment = readBillingEnvironment(environment)
    const config = readOffSessionAutoTopUpConfig(
      billingEnvironment,
      environment,
    )

    if (!config.enabled) {
      return {
        status: 'disabled',
        ready: false,
        enabled: false,
        requireEnabled,
        acceptanceRecorded: false,
        managedNativeCheckoutConsistent: false,
        blocker: requireEnabled ? 'not_enabled' : null,
      }
    }

    return {
      status: 'ready',
      ready: true,
      enabled: true,
      requireEnabled,
      acceptanceRecorded: true,
      managedNativeCheckoutConsistent: config.managedNativeCheckout.enabled,
      blocker: null,
    }
  } catch {
    return invalidReadiness(requireEnabled, 'invalid_configuration')
  }
}

export function serializeOffSessionAutoTopUpReadiness(
  result: OffSessionAutoTopUpReadiness,
) {
  return {
    object: 'off_session_auto_top_up_readiness' as const,
    status: result.status,
    ready: result.ready,
    enabled: result.enabled,
    require_enabled: result.requireEnabled,
    acceptance_recorded: result.acceptanceRecorded,
    managed_native_checkout_consistent:
      result.managedNativeCheckoutConsistent,
    blocker: result.blocker,
    database_operations: false,
    network_operations: false,
    stripe_operations: false,
  }
}

export function parseOffSessionAutoTopUpReadinessArgs(args: string[]) {
  if (args.length === 0) return { requireEnabled: false } as const
  if (
    args.length === 1
    && (args[0] === '--require-enabled' || args[0] === '--strict')
  ) {
    return { requireEnabled: true } as const
  }
  return null
}

export function shouldFailOffSessionAutoTopUpReadiness(
  result: OffSessionAutoTopUpReadiness,
) {
  return result.status === 'invalid'
    || (result.requireEnabled && result.status === 'disabled')
}

export function runOffSessionAutoTopUpReadiness(
  args: string[],
  environment: NodeJS.ProcessEnv,
) {
  const options = parseOffSessionAutoTopUpReadinessArgs(args)
  const result = options
    ? inspectOffSessionAutoTopUpReadiness(environment, options)
    : invalidReadiness(false, 'invalid_arguments')

  return {
    output: serializeOffSessionAutoTopUpReadiness(result),
    exitCode: shouldFailOffSessionAutoTopUpReadiness(result) ? 1 : 0,
  }
}

function invalidReadiness(
  requireEnabled: boolean,
  blocker: Extract<ReadinessBlocker, 'invalid_arguments' | 'invalid_configuration'>,
): OffSessionAutoTopUpReadiness {
  return {
    status: 'invalid',
    ready: false,
    enabled: false,
    requireEnabled,
    acceptanceRecorded: false,
    managedNativeCheckoutConsistent: false,
    blocker,
  }
}

function readBillingEnvironment(
  environment: NodeJS.ProcessEnv,
): 'test' | 'live' {
  const value = environment.BILLING_ENVIRONMENT?.trim()
  if (value === undefined || value === '' || value === 'test') return 'test'
  if (value === 'live') return 'live'
  throw new Error('Invalid billing environment')
}

async function main() {
  const result = runOffSessionAutoTopUpReadiness(
    process.argv.slice(2),
    process.env,
  )
  process.stdout.write(`${JSON.stringify(result.output)}\n`)
  process.exitCode = result.exitCode
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}

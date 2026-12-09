import { pathToFileURL } from 'node:url'

import {
  assertOffSessionAutoTopUpWalletBounds,
  AUTO_TOP_UP_MAX_AMOUNT_MICRO_USD,
  AUTO_TOP_UP_MAX_LOW_BALANCE_MICRO_USD,
  AUTO_TOP_UP_MIN_AMOUNT_MICRO_USD,
  AUTO_TOP_UP_MIN_LOW_BALANCE_MICRO_USD,
} from '../src/lib/off-session-auto-top-up-config.server'

type ContractCheck = Readonly<{
  invariant: string
  passed: boolean
}>

export type BillingWalletControlsContractResult = Readonly<{
  checksFailed: number
  checksPassed: number
  checksTotal: number
  invariants: readonly ContractCheck[]
  passed: boolean
}>

const CENT_MICRO_USD = 10_000

export function checkBillingWalletControlsContract(): BillingWalletControlsContractResult {
  const checks = [
    accepts('amount_minimum_accepted', {
      amountMicroUsd: AUTO_TOP_UP_MIN_AMOUNT_MICRO_USD,
      lowBalanceAlertMicroUsd: AUTO_TOP_UP_MIN_LOW_BALANCE_MICRO_USD,
    }),
    rejects('amount_below_minimum_rejected', {
      amountMicroUsd: AUTO_TOP_UP_MIN_AMOUNT_MICRO_USD - CENT_MICRO_USD,
      lowBalanceAlertMicroUsd: AUTO_TOP_UP_MIN_LOW_BALANCE_MICRO_USD,
    }),
    accepts('amount_maximum_accepted', {
      amountMicroUsd: AUTO_TOP_UP_MAX_AMOUNT_MICRO_USD,
      lowBalanceAlertMicroUsd: AUTO_TOP_UP_MIN_LOW_BALANCE_MICRO_USD,
    }),
    rejects('amount_above_maximum_rejected', {
      amountMicroUsd: AUTO_TOP_UP_MAX_AMOUNT_MICRO_USD + CENT_MICRO_USD,
      lowBalanceAlertMicroUsd: AUTO_TOP_UP_MIN_LOW_BALANCE_MICRO_USD,
    }),
    accepts('amount_exact_cent_accepted', {
      amountMicroUsd: AUTO_TOP_UP_MIN_AMOUNT_MICRO_USD + CENT_MICRO_USD,
      lowBalanceAlertMicroUsd: AUTO_TOP_UP_MIN_LOW_BALANCE_MICRO_USD,
    }),
    rejects('amount_fractional_cent_rejected', {
      amountMicroUsd: AUTO_TOP_UP_MIN_AMOUNT_MICRO_USD + 1,
      lowBalanceAlertMicroUsd: AUTO_TOP_UP_MIN_LOW_BALANCE_MICRO_USD,
    }),
    accepts('low_balance_minimum_accepted', {
      amountMicroUsd: AUTO_TOP_UP_MIN_AMOUNT_MICRO_USD,
      lowBalanceAlertMicroUsd: AUTO_TOP_UP_MIN_LOW_BALANCE_MICRO_USD,
    }),
    rejects('low_balance_below_minimum_rejected', {
      amountMicroUsd: AUTO_TOP_UP_MIN_AMOUNT_MICRO_USD,
      lowBalanceAlertMicroUsd: AUTO_TOP_UP_MIN_LOW_BALANCE_MICRO_USD - 1,
    }),
    accepts('low_balance_maximum_accepted', {
      amountMicroUsd: AUTO_TOP_UP_MIN_AMOUNT_MICRO_USD,
      lowBalanceAlertMicroUsd: AUTO_TOP_UP_MAX_LOW_BALANCE_MICRO_USD,
    }),
    rejects('low_balance_above_maximum_rejected', {
      amountMicroUsd: AUTO_TOP_UP_MIN_AMOUNT_MICRO_USD,
      lowBalanceAlertMicroUsd: AUTO_TOP_UP_MAX_LOW_BALANCE_MICRO_USD + 1,
    }),
  ] satisfies ContractCheck[]

  const checksPassed = checks.filter((check) => check.passed).length
  return Object.freeze({
    checksFailed: checks.length - checksPassed,
    checksPassed,
    checksTotal: checks.length,
    invariants: Object.freeze(checks),
    passed: checksPassed === checks.length,
  })
}

export function serializeBillingWalletControlsContract(
  result: BillingWalletControlsContractResult,
) {
  return {
    checks_failed: result.checksFailed,
    checks_passed: result.checksPassed,
    checks_total: result.checksTotal,
    database_operations: 0,
    invariants: result.invariants,
    mode: 'offline',
    network_operations: 0,
    object: 'billing_wallet_controls_contract',
    passed: result.passed,
    stripe_operations: 0,
  }
}

type WalletBounds = Parameters<typeof assertOffSessionAutoTopUpWalletBounds>[0]

function accepts(invariant: string, input: WalletBounds): ContractCheck {
  try {
    assertOffSessionAutoTopUpWalletBounds(input)
    return Object.freeze({ invariant, passed: true })
  } catch {
    return Object.freeze({ invariant, passed: false })
  }
}

function rejects(invariant: string, input: WalletBounds): ContractCheck {
  try {
    assertOffSessionAutoTopUpWalletBounds(input)
    return Object.freeze({ invariant, passed: false })
  } catch {
    return Object.freeze({ invariant, passed: true })
  }
}

function main() {
  const result = checkBillingWalletControlsContract()
  process.stdout.write(
    `${JSON.stringify(serializeBillingWalletControlsContract(result))}\n`,
  )
  if (!result.passed) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}

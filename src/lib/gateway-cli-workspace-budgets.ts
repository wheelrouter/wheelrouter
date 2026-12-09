import { types as nodeUtilTypes } from 'node:util'

const MAX_WORKSPACE_LENGTH = 200
const MAX_BUDGET_ID_LENGTH = 256
const MAX_BUDGETS = 4
const MAX_LIMIT_USD = 1_000_000
const MAX_OBJECT_PROPERTIES = 24
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/
const WORKSPACE_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:@-]*$/
const ISO_TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})\.(\d{3})Z$/
const BUDGET_INTERVALS = [
  'daily',
  'weekly',
  'monthly',
  'lifetime',
] as const

type GatewayCliWorkspaceBudgetInterval = (typeof BUDGET_INTERVALS)[number]

export type GatewayCliWorkspaceBudgetsArguments = Readonly<{
  workspace: string
}>

export type GatewayCliWorkspaceBudget = Readonly<{
  created_at: string
  id: string
  limit_usd: number | null
  reset_interval: GatewayCliWorkspaceBudgetInterval
  updated_at: string
}>

export type GatewayCliWorkspaceBudgetCapability = Readonly<{
  enforced_intervals: ReadonlyArray<GatewayCliWorkspaceBudgetInterval>
  supported_intervals: ReadonlyArray<GatewayCliWorkspaceBudgetInterval>
}>

export type GatewayCliWorkspaceBudgetsResponse = Readonly<{
  capability?: GatewayCliWorkspaceBudgetCapability
  data: ReadonlyArray<GatewayCliWorkspaceBudget>
}>

export class GatewayCliWorkspaceBudgetsArgumentsError extends Error {
  override readonly name = 'GatewayCliWorkspaceBudgetsArgumentsError'
  readonly code = 'invalid_arguments' as const

  constructor() {
    super('Invalid workspace-budgets arguments.')
  }
}

export function parseGatewayCliWorkspaceBudgetsArguments(
  tokens: readonly string[],
): GatewayCliWorkspaceBudgetsArguments {
  const values = readArgumentTokens(tokens)
  if (values.length !== 2 || values[0] !== '--workspace') invalidArguments()

  const workspace = values[1]
  if (workspace === undefined || !isSafeWorkspace(workspace)) {
    invalidArguments()
  }
  return Object.freeze({ workspace })
}

export function buildGatewayCliWorkspaceBudgetsPath(
  arguments_: GatewayCliWorkspaceBudgetsArguments,
): string {
  const descriptors = readPlainObject(arguments_, invalidArguments)
  if (Object.keys(descriptors).length !== 1) invalidArguments()
  const workspace = readValue(descriptors, 'workspace', invalidArguments)
  if (!isSafeWorkspace(workspace)) invalidArguments()
  return `/workspaces/${encodeURIComponent(workspace)}/budgets`
}

export function parseGatewayCliWorkspaceBudgetsResponse(
  input: unknown,
): GatewayCliWorkspaceBudgetsResponse {
  const envelope = readPlainObject(input, invalidResponse)
  const data = readBudgetArray(readValue(envelope, 'data', invalidResponse))
  const capabilityDescriptor = envelope.capability

  if (capabilityDescriptor === undefined) return Object.freeze({ data })
  if (!('value' in capabilityDescriptor)) invalidResponse()

  return Object.freeze({
    capability: readCapability(capabilityDescriptor.value),
    data,
  })
}

function readCapability(value: unknown): GatewayCliWorkspaceBudgetCapability {
  const capability = readPlainObject(value, invalidResponse)
  return Object.freeze({
    enforced_intervals: readIntervalArray(
      readValue(capability, 'enforced_intervals', invalidResponse),
    ),
    supported_intervals: readIntervalArray(
      readValue(capability, 'supported_intervals', invalidResponse),
    ),
  })
}

function readBudgetArray(
  value: unknown,
): ReadonlyArray<GatewayCliWorkspaceBudget> {
  const budgets = readArray(value, MAX_BUDGETS, readBudget, invalidResponse)
  const intervals = budgets.map((budget) => budget.reset_interval)
  if (new Set(intervals).size !== intervals.length) invalidResponse()
  return budgets
}

function readBudget(value: unknown): GatewayCliWorkspaceBudget {
  const budget = readPlainObject(value, invalidResponse)
  return Object.freeze({
    created_at: readTimestamp(
      readValue(budget, 'created_at', invalidResponse),
    ),
    id: readText(
      readValue(budget, 'id', invalidResponse),
      MAX_BUDGET_ID_LENGTH,
    ),
    limit_usd: readLimitUsd(
      readValue(budget, 'limit_usd', invalidResponse),
    ),
    reset_interval: readInterval(
      readValue(budget, 'reset_interval', invalidResponse),
    ),
    updated_at: readTimestamp(
      readValue(budget, 'updated_at', invalidResponse),
    ),
  })
}

function readIntervalArray(
  value: unknown,
): ReadonlyArray<GatewayCliWorkspaceBudgetInterval> {
  const intervals = readArray(
    value,
    BUDGET_INTERVALS.length,
    readInterval,
    invalidResponse,
  )
  if (new Set(intervals).size !== intervals.length) invalidResponse()
  return intervals
}

function readArgumentTokens(tokens: readonly string[]): readonly string[] {
  if (!Array.isArray(tokens) || nodeUtilTypes.isProxy(tokens)) invalidArguments()

  try {
    const descriptors = Object.getOwnPropertyDescriptors(tokens)
    rejectAccessorsAndSymbols(tokens, invalidArguments)
    if (Reflect.ownKeys(tokens).length !== 3) invalidArguments()
    const length = Object.getOwnPropertyDescriptor(tokens, 'length')?.value
    if (length !== 2) invalidArguments()

    const values: string[] = []
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[index]
      if (!descriptor || !('value' in descriptor)) invalidArguments()
      if (typeof descriptor.value !== 'string') invalidArguments()
      values.push(descriptor.value)
    }
    return values
  } catch {
    return invalidArguments()
  }
}

function readPlainObject(
  value: unknown,
  fail: () => never,
): PropertyDescriptorMap {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value) ||
    nodeUtilTypes.isProxy(value)
  ) {
    fail()
  }

  try {
    const prototype = Object.getPrototypeOf(value)
    if (prototype !== Object.prototype && prototype !== null) fail()
    rejectAccessorsAndSymbols(value, fail)
    const descriptors = Object.getOwnPropertyDescriptors(value)
    if (Object.keys(descriptors).length > MAX_OBJECT_PROPERTIES) fail()
    return descriptors
  } catch {
    return fail()
  }
}

function readArray<T>(
  value: unknown,
  maximumLength: number,
  parseItem: (item: unknown) => T,
  fail: () => never,
): ReadonlyArray<T> {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) fail()

  try {
    rejectAccessorsAndSymbols(value, fail)
    const descriptors = Object.getOwnPropertyDescriptors(value)
    const length = Object.getOwnPropertyDescriptor(value, 'length')?.value
    if (
      typeof length !== 'number' ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > maximumLength ||
      Reflect.ownKeys(value).length !== length + 1
    ) {
      fail()
    }

    const output: T[] = []
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[index]
      if (!descriptor || !('value' in descriptor)) fail()
      output.push(parseItem(descriptor.value))
    }
    return Object.freeze(output)
  } catch {
    return fail()
  }
}

function rejectAccessorsAndSymbols(value: object, fail: () => never): void {
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || key.length > 128) fail()
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor || 'get' in descriptor || 'set' in descriptor) fail()
  }
}

function readValue(
  descriptors: PropertyDescriptorMap,
  key: string,
  fail: () => never,
): unknown {
  const descriptor = descriptors[key]
  if (!descriptor || !('value' in descriptor)) fail()
  return descriptor.value
}

function isSafeWorkspace(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_WORKSPACE_LENGTH &&
    !CONTROL_CHARACTER_PATTERN.test(value) &&
    value !== '.' &&
    value !== '..' &&
    WORKSPACE_PATTERN.test(value)
  )
}

function readText(value: unknown, maximumLength: number): string {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > maximumLength ||
    value.trim() !== value ||
    CONTROL_CHARACTER_PATTERN.test(value)
  ) {
    invalidResponse()
  }
  return value
}

function readLimitUsd(value: unknown): number | null {
  if (value === null) return null
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > MAX_LIMIT_USD ||
    Number(value.toFixed(6)) !== value
  ) {
    invalidResponse()
  }
  return value
}

function readInterval(value: unknown): GatewayCliWorkspaceBudgetInterval {
  if (
    typeof value !== 'string' ||
    !BUDGET_INTERVALS.includes(value as GatewayCliWorkspaceBudgetInterval)
  ) {
    invalidResponse()
  }
  return value as GatewayCliWorkspaceBudgetInterval
}

function readTimestamp(value: unknown): string {
  const timestamp = readText(value, 24)
  if (
    !ISO_TIMESTAMP_PATTERN.test(timestamp) ||
    !Number.isFinite(Date.parse(timestamp)) ||
    new Date(timestamp).toISOString() !== timestamp
  ) {
    invalidResponse()
  }
  return timestamp
}

function invalidArguments(): never {
  throw new GatewayCliWorkspaceBudgetsArgumentsError()
}

function invalidResponse(): never {
  throw new TypeError('Invalid workspace budgets response.')
}

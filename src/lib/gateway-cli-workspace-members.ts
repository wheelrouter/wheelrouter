import { types as nodeUtilTypes } from 'node:util'

const MAX_WORKSPACE_LENGTH = 200
const MAX_MEMBERS_RESPONSE_ENTRIES = 1_000
const MAX_OBJECT_PROPERTIES = 32
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/
const WORKSPACE_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:@-]*$/
const MEMBER_ROLES = ['owner', 'admin', 'member', 'viewer'] as const

type GatewayCliWorkspaceMemberRole = (typeof MEMBER_ROLES)[number]

export type GatewayCliWorkspaceMembersArguments = Readonly<{
  workspace: string
}>

export type GatewayCliWorkspaceMemberRoleCounts = Readonly<
  Record<GatewayCliWorkspaceMemberRole, number>
>

export type GatewayCliWorkspaceMembersResponse = Readonly<{
  has_more: boolean
  limit: number
  offset: number
  role_counts: GatewayCliWorkspaceMemberRoleCounts
  total_count: number
}>

export class GatewayCliWorkspaceMembersArgumentsError extends Error {
  override readonly name = 'GatewayCliWorkspaceMembersArgumentsError'
  readonly code = 'invalid_arguments' as const

  constructor() {
    super('Invalid workspace-members arguments.')
  }
}

export function parseGatewayCliWorkspaceMembersArguments(
  tokens: readonly string[],
): GatewayCliWorkspaceMembersArguments {
  const values = readArgumentTokens(tokens)
  if (values.length !== 2 || values[0] !== '--workspace') invalidArguments()

  const workspace = values[1]
  if (workspace === undefined || !isSafeWorkspace(workspace)) {
    invalidArguments()
  }
  return Object.freeze({ workspace })
}

export function buildGatewayCliWorkspaceMembersPath(
  arguments_: GatewayCliWorkspaceMembersArguments,
): string {
  const descriptors = readPlainObject(arguments_, invalidArguments)
  if (Object.keys(descriptors).length !== 1) invalidArguments()
  const workspace = readValue(descriptors, 'workspace', invalidArguments)
  if (!isSafeWorkspace(workspace)) invalidArguments()
  return `/workspaces/${encodeURIComponent(workspace)}/members`
}

export function parseGatewayCliWorkspaceMembersResponse(
  input: unknown,
): GatewayCliWorkspaceMembersResponse {
  const envelope = readPlainObject(input, invalidResponse)
  const totalCount = readSafeInteger(
    readValue(envelope, 'total_count', invalidResponse),
    0,
    Number.MAX_SAFE_INTEGER,
  )
  const hasMore = readValue(envelope, 'has_more', invalidResponse)
  if (typeof hasMore !== 'boolean') invalidResponse()
  const limit = readSafeInteger(
    readValue(envelope, 'limit', invalidResponse),
    1,
    MAX_MEMBERS_RESPONSE_ENTRIES,
  )
  const offset = readSafeInteger(
    readValue(envelope, 'offset', invalidResponse),
    0,
    Number.MAX_SAFE_INTEGER,
  )
  const rows = readArray(
    readValue(envelope, 'data', invalidResponse),
    MAX_MEMBERS_RESPONSE_ENTRIES,
    invalidResponse,
  )

  if (
    rows.length > limit ||
    offset > totalCount ||
    rows.length > totalCount - offset ||
    hasMore !== offset + rows.length < totalCount
  ) {
    invalidResponse()
  }

  const counts: Record<GatewayCliWorkspaceMemberRole, number> = {
    owner: 0,
    admin: 0,
    member: 0,
    viewer: 0,
  }
  for (const row of rows) counts[readRole(row)] += 1

  return Object.freeze({
    has_more: hasMore,
    limit,
    offset,
    role_counts: Object.freeze(counts),
    total_count: totalCount,
  })
}

function readRole(value: unknown): GatewayCliWorkspaceMemberRole {
  const member = readPlainObject(value, invalidResponse)
  const role = readValue(member, 'role', invalidResponse)
  if (
    typeof role !== 'string' ||
    !MEMBER_ROLES.includes(role as GatewayCliWorkspaceMemberRole)
  ) {
    invalidResponse()
  }
  return role as GatewayCliWorkspaceMemberRole
}

function readArgumentTokens(tokens: readonly string[]): readonly string[] {
  if (!Array.isArray(tokens) || nodeUtilTypes.isProxy(tokens)) invalidArguments()

  try {
    rejectAccessorsAndSymbols(tokens, invalidArguments)
    const descriptors = Object.getOwnPropertyDescriptors(tokens)
    const length = Object.getOwnPropertyDescriptor(tokens, 'length')?.value
    if (length !== 2 || Reflect.ownKeys(tokens).length !== length + 1) {
      invalidArguments()
    }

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

function readArray(
  value: unknown,
  maximumLength: number,
  fail: () => never,
): ReadonlyArray<unknown> {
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

    const output: unknown[] = []
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[index]
      if (!descriptor || !('value' in descriptor)) fail()
      output.push(descriptor.value)
    }
    return output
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

function readSafeInteger(
  value: unknown,
  minimum: number,
  maximum: number,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < minimum ||
    value > maximum
  ) {
    invalidResponse()
  }
  return value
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

function invalidArguments(): never {
  throw new GatewayCliWorkspaceMembersArgumentsError()
}

function invalidResponse(): never {
  throw new TypeError('Invalid workspace members response.')
}

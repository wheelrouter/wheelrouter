import { types as nodeUtilTypes } from 'node:util'

const DEFAULT_LIMIT = 20
const MAX_LIMIT = 100
const MAX_OFFSET = 10_000
const MAX_OBJECT_PROPERTIES = 32
const MAX_ID_LENGTH = 200
const MAX_NAME_LENGTH = 200
const MAX_EMAIL_LENGTH = 320
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/
const MEMBER_ROLES = ['org:admin', 'org:member'] as const

type GatewayCliOrganizationMemberRole = (typeof MEMBER_ROLES)[number]

export type GatewayCliOrganizationMembersQuery = Readonly<{
  limit: number
  offset: number
}>

export type GatewayCliOrganizationMemberRoleCounts = Readonly<
  Record<GatewayCliOrganizationMemberRole, number>
>

export type GatewayCliOrganizationMembersResponse = Readonly<{
  total_count: number
  has_more: boolean
  limit: number
  offset: number
  role_counts: GatewayCliOrganizationMemberRoleCounts
}>

export class GatewayCliOrganizationMembersArgumentsError extends Error {
  override readonly name = 'GatewayCliOrganizationMembersArgumentsError'
  readonly code = 'invalid_arguments' as const

  constructor() {
    super('Invalid organization-members arguments.')
  }
}

export function parseGatewayCliOrganizationMembersArguments(
  tokens: readonly string[],
): GatewayCliOrganizationMembersQuery {
  const values = readArgumentTokens(tokens)
  let limit = DEFAULT_LIMIT
  let offset = 0
  const seen = new Set<string>()

  for (let index = 0; index < values.length; index += 2) {
    const flag = values[index]
    const value = values[index + 1]
    if (flag === undefined || value === undefined || seen.has(flag)) {
      invalidArguments()
    }
    seen.add(flag)

    if (flag === '--limit') {
      limit = readArgumentInteger(value, 1, MAX_LIMIT)
      continue
    }
    if (flag === '--offset') {
      offset = readArgumentInteger(value, 0, MAX_OFFSET)
      continue
    }
    invalidArguments()
  }

  return Object.freeze({ limit, offset })
}

export const parseGatewayCliOrganizationMembersQuery =
  parseGatewayCliOrganizationMembersArguments

export function buildGatewayCliOrganizationMembersPath(
  query: GatewayCliOrganizationMembersQuery,
): string {
  const validated = readQuery(query)
  return `/organization/members?limit=${validated.limit}&offset=${validated.offset}`
}

export function parseGatewayCliOrganizationMembersResponse(
  input: unknown,
  expectedQuery?: GatewayCliOrganizationMembersQuery,
): GatewayCliOrganizationMembersResponse {
  const expected =
    expectedQuery === undefined ? undefined : readQuery(expectedQuery)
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
    MAX_LIMIT,
  )
  const offset = readSafeInteger(
    readValue(envelope, 'offset', invalidResponse),
    0,
    MAX_OFFSET,
  )
  if (
    expected !== undefined &&
    (limit !== expected.limit || offset !== expected.offset)
  ) {
    invalidResponse()
  }

  const rows = readArray(
    readValue(envelope, 'data', invalidResponse),
    limit,
    invalidResponse,
  )
  const expectedRowCount = Math.min(
    limit,
    Math.max(totalCount - offset, 0),
  )
  if (
    rows.length !== expectedRowCount ||
    hasMore !== offset + rows.length < totalCount
  ) {
    invalidResponse()
  }

  const counts: Record<GatewayCliOrganizationMemberRole, number> = {
    'org:admin': 0,
    'org:member': 0,
  }
  for (const row of rows) counts[readMemberRole(row)] += 1

  return Object.freeze({
    total_count: totalCount,
    has_more: hasMore,
    limit,
    offset,
    role_counts: Object.freeze(counts),
  })
}

function readMemberRole(value: unknown): GatewayCliOrganizationMemberRole {
  const member = readPlainObject(value, invalidResponse)
  readBoundedText(
    readValue(member, 'id', invalidResponse),
    MAX_ID_LENGTH,
    false,
  )
  readNullableBoundedText(
    readValue(member, 'first_name', invalidResponse),
    MAX_NAME_LENGTH,
  )
  readNullableBoundedText(
    readValue(member, 'last_name', invalidResponse),
    MAX_NAME_LENGTH,
  )
  readBoundedText(
    readValue(member, 'email', invalidResponse),
    MAX_EMAIL_LENGTH,
    false,
  )

  const role = readValue(member, 'role', invalidResponse)
  if (
    typeof role !== 'string' ||
    !MEMBER_ROLES.includes(role as GatewayCliOrganizationMemberRole)
  ) {
    invalidResponse()
  }
  return role as GatewayCliOrganizationMemberRole
}

function readNullableBoundedText(value: unknown, maximumLength: number): void {
  if (value === null) return
  readBoundedText(value, maximumLength, false)
}

function readBoundedText(
  value: unknown,
  maximumLength: number,
  allowEmpty: boolean,
): void {
  if (
    typeof value !== 'string' ||
    (!allowEmpty && value.length === 0) ||
    value.length > maximumLength ||
    CONTROL_CHARACTER_PATTERN.test(value)
  ) {
    invalidResponse()
  }
}

function readQuery(
  value: GatewayCliOrganizationMembersQuery,
): GatewayCliOrganizationMembersQuery {
  const descriptors = readPlainObject(value, invalidArguments)
  if (Object.keys(descriptors).length !== 2) invalidArguments()
  const limit = readQueryInteger(
    readValue(descriptors, 'limit', invalidArguments),
    1,
    MAX_LIMIT,
  )
  const offset = readQueryInteger(
    readValue(descriptors, 'offset', invalidArguments),
    0,
    MAX_OFFSET,
  )
  return { limit, offset }
}

function readArgumentTokens(tokens: readonly string[]): readonly string[] {
  if (!Array.isArray(tokens) || nodeUtilTypes.isProxy(tokens)) invalidArguments()

  try {
    rejectAccessorsAndSymbols(tokens, invalidArguments)
    const descriptors = Object.getOwnPropertyDescriptors(tokens)
    const length = Object.getOwnPropertyDescriptor(tokens, 'length')?.value
    if (
      typeof length !== 'number' ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > 4 ||
      length % 2 !== 0 ||
      Reflect.ownKeys(tokens).length !== length + 1
    ) {
      invalidArguments()
    }

    const values: string[] = []
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[index]
      if (!descriptor || !('value' in descriptor)) invalidArguments()
      if (
        typeof descriptor.value !== 'string' ||
        CONTROL_CHARACTER_PATTERN.test(descriptor.value)
      ) {
        invalidArguments()
      }
      values.push(descriptor.value)
    }
    return values
  } catch {
    return invalidArguments()
  }
}

function readArgumentInteger(
  value: string,
  minimum: number,
  maximum: number,
): number {
  if (!/^\d+$/.test(value)) invalidArguments()
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    invalidArguments()
  }
  return parsed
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

function readQueryInteger(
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
    invalidArguments()
  }
  return value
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

function invalidArguments(): never {
  throw new GatewayCliOrganizationMembersArgumentsError()
}

function invalidResponse(): never {
  throw new TypeError('Invalid organization members response.')
}

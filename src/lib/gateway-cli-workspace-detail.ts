import { types as nodeUtilTypes } from 'node:util'

const MAX_WORKSPACE_ARGUMENT_LENGTH = 200
const MAX_ID_LENGTH = 200
const MAX_NAME_LENGTH = 100
const MAX_SLUG_LENGTH = 50
const MAX_DESCRIPTION_LENGTH = 500
const MAX_MODEL_LENGTH = 200
const MAX_OBJECT_PROPERTIES = 32
const MAX_PROPERTY_KEY_LENGTH = 128
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/
const WORKSPACE_ARGUMENT_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:@-]*$/
const WORKSPACE_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const ISO_TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|([+-])(\d{2}):(\d{2}))$/
const PROVIDER_SORTS = ['price', 'throughput', 'latency', 'exacto'] as const

type GatewayCliWorkspaceProviderSort = (typeof PROVIDER_SORTS)[number]

export type GatewayCliWorkspaceDetailArguments = Readonly<{
  workspace: string
}>

export type GatewayCliWorkspaceDetail = Readonly<{
  created_at: string
  default_image_model: string | null
  default_provider_sort: GatewayCliWorkspaceProviderSort | null
  default_text_model: string | null
  description: string | null
  id: string
  io_logging_sampling_rate: number
  is_data_discount_logging_enabled: boolean
  is_observability_broadcast_enabled: boolean
  is_observability_io_logging_enabled: boolean
  name: string
  slug: string
  updated_at: string | null
}>

export type GatewayCliWorkspaceDetailResponse = Readonly<{
  data: GatewayCliWorkspaceDetail
}>

export class GatewayCliWorkspaceDetailArgumentsError extends Error {
  override readonly name = 'GatewayCliWorkspaceDetailArgumentsError'
  readonly code = 'invalid_arguments' as const

  constructor() {
    super('Invalid workspace-detail arguments.')
  }
}

export function parseGatewayCliWorkspaceDetailArguments(
  tokens: readonly string[],
): GatewayCliWorkspaceDetailArguments {
  const values = readArgumentTokens(tokens)
  if (values.length !== 2 || values[0] !== '--workspace') invalidArguments()

  const workspace = values[1]
  if (workspace === undefined || !isSafeWorkspaceArgument(workspace)) {
    invalidArguments()
  }
  return Object.freeze({ workspace })
}

export function buildGatewayCliWorkspaceDetailPath(
  arguments_: GatewayCliWorkspaceDetailArguments,
): string {
  const descriptors = readPlainObject(arguments_, invalidArguments)
  if (Object.keys(descriptors).length !== 1) invalidArguments()
  const workspace = readValue(descriptors, 'workspace', invalidArguments)
  if (!isSafeWorkspaceArgument(workspace)) invalidArguments()
  return `/workspaces/${encodeURIComponent(workspace)}`
}

export function parseGatewayCliWorkspaceDetailResponse(
  input: unknown,
): GatewayCliWorkspaceDetailResponse {
  const envelope = readPlainObject(input, invalidResponse)
  const data = readPlainObject(
    readValue(envelope, 'data', invalidResponse),
    invalidResponse,
  )

  const workspace = Object.freeze({
    created_at: readTimestamp(readValue(data, 'created_at', invalidResponse)),
    default_image_model: readNullableText(
      readValue(data, 'default_image_model', invalidResponse),
      MAX_MODEL_LENGTH,
    ),
    default_provider_sort: readProviderSort(
      readValue(data, 'default_provider_sort', invalidResponse),
    ),
    default_text_model: readNullableText(
      readValue(data, 'default_text_model', invalidResponse),
      MAX_MODEL_LENGTH,
    ),
    description: readNullableText(
      readValue(data, 'description', invalidResponse),
      MAX_DESCRIPTION_LENGTH,
    ),
    id: readText(readValue(data, 'id', invalidResponse), MAX_ID_LENGTH),
    io_logging_sampling_rate: readSamplingRate(
      readValue(data, 'io_logging_sampling_rate', invalidResponse),
    ),
    is_data_discount_logging_enabled: readBoolean(
      readValue(data, 'is_data_discount_logging_enabled', invalidResponse),
    ),
    is_observability_broadcast_enabled: readBoolean(
      readValue(data, 'is_observability_broadcast_enabled', invalidResponse),
    ),
    is_observability_io_logging_enabled: readBoolean(
      readValue(data, 'is_observability_io_logging_enabled', invalidResponse),
    ),
    name: readText(readValue(data, 'name', invalidResponse), MAX_NAME_LENGTH),
    slug: readSlug(readValue(data, 'slug', invalidResponse)),
    updated_at: readNullableTimestamp(
      readValue(data, 'updated_at', invalidResponse),
    ),
  })

  return Object.freeze({ data: workspace })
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

function rejectAccessorsAndSymbols(value: object, fail: () => never): void {
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || key.length > MAX_PROPERTY_KEY_LENGTH) fail()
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

function readText(value: unknown, maximumLength: number): string {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > maximumLength ||
    CONTROL_CHARACTER_PATTERN.test(value)
  ) {
    invalidResponse()
  }
  return value
}

function readNullableText(
  value: unknown,
  maximumLength: number,
): string | null {
  return value === null ? null : readText(value, maximumLength)
}

function readSlug(value: unknown): string {
  const slug = readText(value, MAX_SLUG_LENGTH)
  if (!WORKSPACE_SLUG_PATTERN.test(slug)) invalidResponse()
  return slug
}

function readProviderSort(
  value: unknown,
): GatewayCliWorkspaceProviderSort | null {
  if (value === null) return null
  if (
    typeof value !== 'string' ||
    !PROVIDER_SORTS.includes(value as GatewayCliWorkspaceProviderSort)
  ) {
    invalidResponse()
  }
  return value as GatewayCliWorkspaceProviderSort
}

function readBoolean(value: unknown): boolean {
  if (typeof value !== 'boolean') invalidResponse()
  return value
}

function readSamplingRate(value: unknown): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 1
  ) {
    invalidResponse()
  }
  return value
}

function readNullableTimestamp(value: unknown): string | null {
  return value === null ? null : readTimestamp(value)
}

function readTimestamp(value: unknown): string {
  if (typeof value !== 'string' || value.length > 64) invalidResponse()
  const match = ISO_TIMESTAMP_PATTERN.exec(value)
  if (!match || !Number.isFinite(Date.parse(value))) invalidResponse()

  const [, yearText, monthText, dayText, hourText, minuteText, secondText] =
    match
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  const hour = Number(hourText)
  const minute = Number(minuteText)
  const second = Number(secondText)
  const offsetHour = Number(match[8] ?? 0)
  const offsetMinute = Number(match[9] ?? 0)
  const daysInMonth = [
    31,
    year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ]
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > (daysInMonth[month - 1] ?? 0) ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    offsetHour > 23 ||
    offsetMinute > 59
  ) {
    invalidResponse()
  }
  return value
}

function isSafeWorkspaceArgument(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_WORKSPACE_ARGUMENT_LENGTH &&
    !CONTROL_CHARACTER_PATTERN.test(value) &&
    value !== '.' &&
    value !== '..' &&
    WORKSPACE_ARGUMENT_PATTERN.test(value)
  )
}

function invalidArguments(): never {
  throw new GatewayCliWorkspaceDetailArgumentsError()
}

function invalidResponse(): never {
  throw new TypeError('Invalid workspace detail response.')
}

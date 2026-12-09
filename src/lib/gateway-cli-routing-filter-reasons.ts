import { types as nodeUtilTypes } from 'node:util'

import {
  routeDiagnosticHeaders,
  routeFilterReasonCatalog,
} from './routing-policy/route-filter-reasons'

export type GatewayCliRoutingFilterReason = Readonly<
  (typeof routeFilterReasonCatalog)[number]
>

type RouteDiagnosticHeader = (typeof routeDiagnosticHeaders)[number]

export type GatewayCliRoutingDiagnosticHeader = Readonly<{
  description: RouteDiagnosticHeader['description']
  name: RouteDiagnosticHeader['name']
}>

export type GatewayCliRoutingFilterReasonsResponse = Readonly<{
  object: 'list'
  data: ReadonlyArray<GatewayCliRoutingFilterReason>
  response_headers: ReadonlyArray<GatewayCliRoutingDiagnosticHeader>
}>

const expectedReasons = Object.freeze(
  routeFilterReasonCatalog.map((reason) =>
    Object.freeze({
      action: reason.action,
      code: reason.code,
      example: reason.example,
      label: reason.label,
    }),
  ),
)

const expectedHeaders = Object.freeze(
  routeDiagnosticHeaders.map((header) =>
    Object.freeze({
      description: header.description,
      name: header.name,
    }),
  ),
)

export function buildGatewayCliRoutingFilterReasonsPath(): '/api/routing/filter-reasons' {
  return '/api/routing/filter-reasons'
}

export function parseGatewayCliRoutingFilterReasonsResponse(
  input: unknown,
): GatewayCliRoutingFilterReasonsResponse {
  const envelope = readPlainObject(input)
  if (readValue(envelope, 'object') !== 'list') invalidResponse()

  readExactArray(
    readValue(envelope, 'data'),
    expectedReasons,
    validateReason,
  )
  readExactArray(
    readValue(envelope, 'response_headers'),
    expectedHeaders,
    validateHeader,
  )

  return Object.freeze({
    object: 'list' as const,
    data: expectedReasons,
    response_headers: expectedHeaders,
  })
}

function validateReason(
  value: unknown,
  expected: GatewayCliRoutingFilterReason,
): void {
  const reason = readPlainObject(value)
  if (
    readValue(reason, 'action') !== expected.action ||
    readValue(reason, 'code') !== expected.code ||
    readValue(reason, 'example') !== expected.example ||
    readValue(reason, 'label') !== expected.label
  ) {
    invalidResponse()
  }
}

function validateHeader(
  value: unknown,
  expected: GatewayCliRoutingDiagnosticHeader,
): void {
  const header = readPlainObject(value)
  if (
    readValue(header, 'description') !== expected.description ||
    readValue(header, 'name') !== expected.name
  ) {
    invalidResponse()
  }
}

function readPlainObject(value: unknown): PropertyDescriptorMap {
  if (
    typeof value !== 'object' ||
    value === null ||
    nodeUtilTypes.isProxy(value)
  ) {
    invalidResponse()
  }

  try {
    const prototype = Object.getPrototypeOf(value)
    if (prototype !== Object.prototype && prototype !== null) invalidResponse()
    return readDataDescriptors(value)
  } catch {
    return invalidResponse()
  }
}

function readExactArray<T>(
  value: unknown,
  expected: ReadonlyArray<T>,
  validateItem: (value: unknown, expected: T) => void,
): void {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) invalidResponse()

  let descriptors: PropertyDescriptorMap
  try {
    if (Object.getPrototypeOf(value) !== Array.prototype) invalidResponse()
    descriptors = readDataDescriptors(value)
  } catch {
    return invalidResponse()
  }

  const length = descriptors.length?.value
  if (
    typeof length !== 'number' ||
    !Number.isSafeInteger(length) ||
    length !== expected.length
  ) {
    invalidResponse()
  }

  for (let index = 0; index < length; index += 1) {
    const descriptor = descriptors[index]
    if (!descriptor || !('value' in descriptor)) invalidResponse()
    validateItem(descriptor.value, expected[index] as T)
  }
}

function readDataDescriptors(value: object): PropertyDescriptorMap {
  if (Object.getOwnPropertySymbols(value).length > 0) invalidResponse()
  const descriptors = Object.getOwnPropertyDescriptors(value)
  for (const descriptor of Object.values(descriptors)) {
    if (!descriptor || 'get' in descriptor || 'set' in descriptor) {
      invalidResponse()
    }
  }
  return descriptors
}

function readValue(descriptors: PropertyDescriptorMap, key: string): unknown {
  const descriptor = descriptors[key]
  if (!descriptor || !('value' in descriptor)) invalidResponse()
  return descriptor.value
}

function invalidResponse(): never {
  throw new TypeError('Invalid routing filter reasons response')
}

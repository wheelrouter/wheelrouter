const DEFAULT_WORKSPACES_LIMIT = 50
const MAX_WORKSPACES_OFFSET = 10_000
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/

export type GatewayCliWorkspacesQuery = Readonly<{
  limit: number
  offset: number
}>

export class GatewayCliWorkspacesQueryError extends Error {
  override readonly name = 'GatewayCliWorkspacesQueryError'
  readonly code = 'invalid_arguments' as const

  constructor() {
    super('Invalid workspaces arguments.')
  }
}

export function parseGatewayCliWorkspacesQuery(
  tokens: readonly string[],
): GatewayCliWorkspacesQuery {
  if (tokens.some((token) => CONTROL_CHARACTER_PATTERN.test(token))) {
    invalidArguments()
  }

  let limit = DEFAULT_WORKSPACES_LIMIT
  let offset = 0
  const seen = new Set<string>()

  for (let index = 0; index < tokens.length; index += 2) {
    const flag = tokens[index]
    const value = tokens[index + 1]
    if (value === undefined || seen.has(flag)) invalidArguments()
    seen.add(flag)

    if (flag === '--limit') {
      limit = readInteger(value, 1, 100)
      continue
    }
    if (flag === '--offset') {
      offset = readInteger(value, 0, MAX_WORKSPACES_OFFSET)
      continue
    }
    invalidArguments()
  }

  return Object.freeze({ limit, offset })
}

export function buildGatewayCliWorkspacesPath(
  query: GatewayCliWorkspacesQuery,
): string {
  const searchParams = new URLSearchParams()
  searchParams.set('limit', String(query.limit))
  searchParams.set('offset', String(query.offset))
  return `/api/v1/workspaces?${searchParams.toString()}`
}

function readInteger(value: string, minimum: number, maximum: number): number {
  if (!/^\d+$/.test(value)) invalidArguments()
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    invalidArguments()
  }
  return parsed
}

function invalidArguments(): never {
  throw new GatewayCliWorkspacesQueryError()
}

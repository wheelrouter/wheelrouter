const DEFAULT_ACTIVITY_LIMIT = 20
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/
const UTC_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

export type GatewayCliActivityQuery = Readonly<{
  limit: number
  date?: string
}>

export class GatewayCliActivityQueryError extends Error {
  override readonly name = 'GatewayCliActivityQueryError'
  readonly code = 'invalid_arguments' as const

  constructor() {
    super('Invalid activity arguments.')
  }
}

export function parseGatewayCliActivityQuery(
  tokens: readonly string[],
): GatewayCliActivityQuery {
  if (tokens.some((token) => CONTROL_CHARACTER_PATTERN.test(token))) {
    invalidArguments()
  }

  let limit = DEFAULT_ACTIVITY_LIMIT
  let date: string | undefined
  let sawLimit = false
  let sawDate = false

  for (let index = 0; index < tokens.length; index += 2) {
    const flag = tokens[index]
    const value = tokens[index + 1]
    if (value === undefined) invalidArguments()

    if (flag === '--limit') {
      if (sawLimit || !/^\d+$/.test(value)) invalidArguments()
      const parsedLimit = Number(value)
      if (
        !Number.isSafeInteger(parsedLimit)
        || parsedLimit < 1
        || parsedLimit > 100
      ) {
        invalidArguments()
      }
      limit = parsedLimit
      sawLimit = true
      continue
    }

    if (flag === '--date') {
      if (sawDate || !isRealUtcCalendarDate(value)) invalidArguments()
      date = value
      sawDate = true
      continue
    }

    invalidArguments()
  }

  return Object.freeze({ limit, ...(date === undefined ? {} : { date }) })
}

export function buildGatewayCliActivityPath(
  query: GatewayCliActivityQuery,
): string {
  const suffix = query.date === undefined ? '' : `&date=${query.date}`
  return `activity?limit=${query.limit}&page=1${suffix}`
}

function isRealUtcCalendarDate(value: string): boolean {
  const match = UTC_DATE_PATTERN.exec(value)
  if (!match) return false

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1) return false

  const daysInMonth = [
    31,
    isLeapYear(year) ? 29 : 28,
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
  return day <= (daysInMonth[month - 1] ?? 0)
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
}

function invalidArguments(): never {
  throw new GatewayCliActivityQueryError()
}

const DEFAULT_PROVIDERS_DAILY_LIMIT = 20;
const DATASET_START_DATE = "2025-01-01";
const MAX_WINDOW_DAYS = 30;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;
const UTC_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export type GatewayCliProvidersDailyQuery = Readonly<{
  limit: number;
  startDate?: string;
  endDate?: string;
}>;

export class GatewayCliProvidersDailyQueryError extends Error {
  override readonly name = "GatewayCliProvidersDailyQueryError";
  readonly code = "invalid_arguments" as const;

  constructor() {
    super("Invalid providers daily arguments.");
  }
}

export function parseGatewayCliProvidersDailyQuery(
  tokens: readonly string[],
): GatewayCliProvidersDailyQuery {
  if (tokens.some((token) => CONTROL_CHARACTER_PATTERN.test(token))) {
    invalidArguments();
  }

  let limit = DEFAULT_PROVIDERS_DAILY_LIMIT;
  let startDate: string | undefined;
  let endDate: string | undefined;
  let sawLimit = false;
  let sawStartDate = false;
  let sawEndDate = false;

  for (let index = 0; index < tokens.length; index += 2) {
    const flag = tokens[index];
    const value = tokens[index + 1];
    if (value === undefined) invalidArguments();

    if (flag === "--limit") {
      if (sawLimit || !/^\d+$/.test(value)) invalidArguments();
      const parsedLimit = Number(value);
      if (
        !Number.isSafeInteger(parsedLimit) ||
        parsedLimit < 1 ||
        parsedLimit > 100
      ) {
        invalidArguments();
      }
      limit = parsedLimit;
      sawLimit = true;
      continue;
    }

    if (flag === "--start-date") {
      if (
        sawStartDate ||
        !isRealUtcCalendarDate(value) ||
        value < DATASET_START_DATE
      ) {
        invalidArguments();
      }
      startDate = value;
      sawStartDate = true;
      continue;
    }

    if (flag === "--end-date") {
      if (
        sawEndDate ||
        !isRealUtcCalendarDate(value) ||
        value < DATASET_START_DATE
      ) {
        invalidArguments();
      }
      endDate = value;
      sawEndDate = true;
      continue;
    }

    invalidArguments();
  }

  if (startDate !== undefined && endDate !== undefined) {
    if (
      startDate > endDate ||
      daysBetweenInclusive(startDate, endDate) > MAX_WINDOW_DAYS
    ) {
      invalidArguments();
    }
  }

  return Object.freeze({
    limit,
    ...(startDate === undefined ? {} : { startDate }),
    ...(endDate === undefined ? {} : { endDate }),
  });
}

export function buildGatewayCliProvidersDailyPath(
  query: GatewayCliProvidersDailyQuery,
): string {
  const searchParams = new URLSearchParams();
  searchParams.set("limit", String(query.limit));
  if (query.startDate !== undefined) {
    searchParams.set("start_date", query.startDate);
  }
  if (query.endDate !== undefined) {
    searchParams.set("end_date", query.endDate);
  }
  return `/datasets/providers-daily?${searchParams.toString()}`;
}

function isRealUtcCalendarDate(value: string): boolean {
  const match = UTC_DATE_PATTERN.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function daysBetweenInclusive(startDate: string, endDate: string): number {
  const start = Date.parse(`${startDate}T00:00:00.000Z`);
  const end = Date.parse(`${endDate}T00:00:00.000Z`);
  return Math.floor((end - start) / 86_400_000) + 1;
}

function invalidArguments(): never {
  throw new GatewayCliProvidersDailyQueryError();
}

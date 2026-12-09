const DEFAULT_APPS_LIMIT = 20;
const EARLIEST_DATASET_DATE = "2025-01-01";
const MAX_WINDOW_DAYS = 30;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;
const UTC_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export type GatewayCliAppsQuery = Readonly<{
  limit: number;
  startDate?: string;
  endDate?: string;
}>;

export class GatewayCliAppsQueryError extends Error {
  override readonly name = "GatewayCliAppsQueryError";
  readonly code = "invalid_arguments" as const;

  constructor() {
    super("Invalid app rankings arguments.");
  }
}

export function parseGatewayCliAppsQuery(
  tokens: readonly string[],
): GatewayCliAppsQuery {
  if (tokens.some((token) => CONTROL_CHARACTER_PATTERN.test(token))) {
    invalidArguments();
  }

  let limit = DEFAULT_APPS_LIMIT;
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
      if (sawStartDate || !isSupportedUtcDate(value)) invalidArguments();
      startDate = value;
      sawStartDate = true;
      continue;
    }

    if (flag === "--end-date") {
      if (sawEndDate || !isSupportedUtcDate(value)) invalidArguments();
      endDate = value;
      sawEndDate = true;
      continue;
    }

    invalidArguments();
  }

  if ((startDate === undefined) !== (endDate === undefined)) {
    invalidArguments();
  }
  if (
    startDate !== undefined &&
    endDate !== undefined &&
    !isSafeWindow(startDate, endDate)
  ) {
    invalidArguments();
  }

  return Object.freeze({
    limit,
    ...(startDate === undefined ? {} : { startDate }),
    ...(endDate === undefined ? {} : { endDate }),
  });
}

export function buildGatewayCliAppsPath(query: GatewayCliAppsQuery): string {
  const searchParams = new URLSearchParams();
  searchParams.set("limit", String(query.limit));
  if (query.startDate !== undefined) {
    searchParams.set("start_date", query.startDate);
  }
  if (query.endDate !== undefined) {
    searchParams.set("end_date", query.endDate);
  }
  return `datasets/app-rankings?${searchParams.toString()}`;
}

function isSupportedUtcDate(value: string): boolean {
  const match = UTC_DATE_PATTERN.exec(value);
  if (!match || value < EARLIEST_DATASET_DATE) return false;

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

function isSafeWindow(startDate: string, endDate: string): boolean {
  if (startDate > endDate) return false;
  const start = Date.parse(`${startDate}T00:00:00.000Z`);
  const end = Date.parse(`${endDate}T00:00:00.000Z`);
  return (end - start) / 86_400_000 + 1 <= MAX_WINDOW_DAYS;
}

function invalidArguments(): never {
  throw new GatewayCliAppsQueryError();
}

const DEFAULT_INCIDENTS_LIMIT = 50;
const MAX_INCIDENTS_OFFSET = 10_000;
const PROVIDER_SLUG_PATTERN = /^[a-z0-9._-]{1,120}$/;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;

export type GatewayCliIncidentStatus = "active" | "resolved";

export type GatewayCliIncidentsQuery = Readonly<{
  limit: number;
  offset: number;
  provider?: string;
  status?: GatewayCliIncidentStatus;
}>;

export class GatewayCliIncidentsQueryError extends Error {
  override readonly name = "GatewayCliIncidentsQueryError";
  readonly code = "invalid_arguments" as const;

  constructor() {
    super("Invalid incidents arguments.");
  }
}

export function parseGatewayCliIncidentsQuery(
  tokens: readonly string[],
): GatewayCliIncidentsQuery {
  if (tokens.some((token) => CONTROL_CHARACTER_PATTERN.test(token))) {
    invalidArguments();
  }

  let limit = DEFAULT_INCIDENTS_LIMIT;
  let offset = 0;
  let provider: string | undefined;
  let status: GatewayCliIncidentStatus | undefined;
  const seen = new Set<string>();

  for (let index = 0; index < tokens.length; index += 2) {
    const flag = tokens[index];
    const value = tokens[index + 1];
    if (value === undefined || seen.has(flag)) invalidArguments();
    seen.add(flag);

    if (flag === "--limit") {
      limit = readInteger(value, 1, 100);
      continue;
    }
    if (flag === "--offset") {
      offset = readInteger(value, 0, MAX_INCIDENTS_OFFSET);
      continue;
    }
    if (flag === "--provider") {
      if (!PROVIDER_SLUG_PATTERN.test(value)) invalidArguments();
      provider = value;
      continue;
    }
    if (flag === "--status") {
      if (value !== "active" && value !== "resolved") invalidArguments();
      status = value;
      continue;
    }
    invalidArguments();
  }

  return Object.freeze({
    limit,
    offset,
    ...(provider === undefined ? {} : { provider }),
    ...(status === undefined ? {} : { status }),
  });
}

export function buildGatewayCliIncidentsPath(
  query: GatewayCliIncidentsQuery,
): string {
  const searchParams = new URLSearchParams();
  searchParams.set("limit", String(query.limit));
  searchParams.set("offset", String(query.offset));
  if (query.provider !== undefined) {
    searchParams.set("provider", query.provider);
  }
  if (query.status !== undefined) {
    searchParams.set("status", query.status);
  }
  return `/api/v1/status/incidents?${searchParams.toString()}`;
}

function readInteger(value: string, minimum: number, maximum: number): number {
  if (!/^\d+$/.test(value)) invalidArguments();
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    invalidArguments();
  }
  return parsed;
}

function invalidArguments(): never {
  throw new GatewayCliIncidentsQueryError();
}

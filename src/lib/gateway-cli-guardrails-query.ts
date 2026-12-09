const DEFAULT_GUARDRAILS_LIMIT = 50;
const MAX_GUARDRAILS_OFFSET = 10_000;
const WORKSPACE_ID_PATTERN = /^[A-Za-z0-9._:-]{1,160}$/;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;

export type GatewayCliGuardrailsQuery = Readonly<{
  limit: number;
  offset: number;
  workspaceId?: string;
}>;

export class GatewayCliGuardrailsQueryError extends Error {
  override readonly name = "GatewayCliGuardrailsQueryError";
  readonly code = "invalid_arguments" as const;

  constructor() {
    super("Invalid guardrails arguments.");
  }
}

export function parseGatewayCliGuardrailsQuery(
  tokens: readonly string[],
): GatewayCliGuardrailsQuery {
  if (tokens.some((token) => CONTROL_CHARACTER_PATTERN.test(token))) {
    invalidArguments();
  }

  let limit = DEFAULT_GUARDRAILS_LIMIT;
  let offset = 0;
  let workspaceId: string | undefined;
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
      offset = readInteger(value, 0, MAX_GUARDRAILS_OFFSET);
      continue;
    }
    if (flag === "--workspace-id") {
      if (!WORKSPACE_ID_PATTERN.test(value)) invalidArguments();
      workspaceId = value;
      continue;
    }
    invalidArguments();
  }

  return Object.freeze({
    limit,
    offset,
    ...(workspaceId === undefined ? {} : { workspaceId }),
  });
}

export function buildGatewayCliGuardrailsPath(
  query: GatewayCliGuardrailsQuery,
): string {
  const searchParams = new URLSearchParams();
  searchParams.set("limit", String(query.limit));
  searchParams.set("offset", String(query.offset));
  if (query.workspaceId !== undefined) {
    searchParams.set("workspace_id", query.workspaceId);
  }
  return `guardrails?${searchParams.toString()}`;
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
  throw new GatewayCliGuardrailsQueryError();
}

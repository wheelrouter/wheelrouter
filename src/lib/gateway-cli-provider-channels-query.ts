const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;

export type GatewayCliProviderChannelsQuery = Readonly<Record<string, never>>;

export class GatewayCliProviderChannelsQueryError extends Error {
  override readonly name = "GatewayCliProviderChannelsQueryError";
  readonly code = "invalid_arguments" as const;

  constructor() {
    super("Invalid provider-channels arguments.");
  }
}

export function parseGatewayCliProviderChannelsQuery(
  tokens: readonly string[],
): GatewayCliProviderChannelsQuery {
  if (
    tokens.length !== 0 ||
    tokens.some((token) => CONTROL_CHARACTER_PATTERN.test(token))
  ) {
    throw new GatewayCliProviderChannelsQueryError();
  }
  return Object.freeze({});
}

export function buildGatewayCliProviderChannelsPath(
  _query: GatewayCliProviderChannelsQuery,
): "/api/v1/provider-channels" {
  return "/api/v1/provider-channels";
}

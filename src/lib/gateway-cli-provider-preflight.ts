import {
  parseGatewayCliProviderChannelsResponse,
  type GatewayCliProviderChannel,
} from "./gateway-cli-provider-channels";
import { parseGatewayCliReadinessResponse } from "./gateway-cli-readiness";

const MAX_RESPONSE_BYTES = 5_000_000;
const validatedReports = new WeakSet<object>();

export type GatewayCliProviderPreflightBlocker =
  | "deployment_unavailable"
  | "enabled_channel_missing_credential"
  | "no_dispatch_ready_channel"
  | "no_provider_channels";

export type GatewayCliProviderPreflightProvider = Readonly<{
  credential_missing: number;
  degraded: number;
  disabled: number;
  dispatch_ready: number;
  enabled: number;
  provider: string;
  status: "blocked" | "ready";
  total: number;
}>;

export type GatewayCliProviderPreflight = Readonly<{
  blockers: ReadonlyArray<GatewayCliProviderPreflightBlocker>;
  channels: Readonly<{
    credential_configured: number;
    credential_missing: number;
    degraded: number;
    disabled: number;
    dispatch_ready: number;
    enabled: number;
    total: number;
  }>;
  checked_at: string;
  deployment: Readonly<{
    database: "ready" | "unavailable";
    server: "ready";
    status: "ready" | "unavailable";
  }>;
  object: "provider_production_preflight";
  provider_traffic_sent: false;
  providers: ReadonlyArray<GatewayCliProviderPreflightProvider>;
  scope: "control_plane_only";
  status: "blocked" | "ready";
}>;

export type RunGatewayCliProviderPreflightInput = Readonly<{
  apiKey: string;
  baseUrl: string;
  fetchImpl?: typeof fetch;
}>;

export type GatewayCliProviderPreflightErrorCode =
  | "invalid_configuration"
  | "invalid_gateway_response"
  | "request_failed"
  | "response_too_large";

export class GatewayCliProviderPreflightError extends Error {
  override readonly name = "GatewayCliProviderPreflightError";

  constructor(readonly code: GatewayCliProviderPreflightErrorCode) {
    super(providerPreflightErrorMessage(code));
  }
}

export function buildGatewayCliProviderPreflightPaths(): Readonly<{
  providerChannels: "/api/v1/provider-channels";
  readiness: "/api/readiness";
}> {
  return Object.freeze({
    providerChannels: "/api/v1/provider-channels" as const,
    readiness: "/api/readiness" as const,
  });
}

export function createGatewayCliProviderPreflight(input: {
  providerChannels: unknown;
  readiness: unknown;
}): GatewayCliProviderPreflight {
  const readiness = parseGatewayCliReadinessResponse(input.readiness);
  const providerChannels = parseGatewayCliProviderChannelsResponse(
    input.providerChannels,
  );
  const channels = summarizeChannels(providerChannels.data);
  const blockers: GatewayCliProviderPreflightBlocker[] = [];

  if (readiness.status !== "ready") blockers.push("deployment_unavailable");
  if (channels.total === 0) blockers.push("no_provider_channels");
  if (channels.dispatch_ready === 0) {
    blockers.push("no_dispatch_ready_channel");
  }
  if (channels.credential_missing > 0) {
    blockers.push("enabled_channel_missing_credential");
  }

  const report = Object.freeze({
    blockers: Object.freeze(blockers),
    channels,
    checked_at: readiness.checked_at,
    deployment: Object.freeze({
      database: readiness.checks.database,
      server: readiness.checks.server,
      status: readiness.status,
    }),
    object: "provider_production_preflight" as const,
    provider_traffic_sent: false as const,
    providers: summarizeProviders(providerChannels.data),
    scope: "control_plane_only" as const,
    status: blockers.length === 0 ? ("ready" as const) : ("blocked" as const),
  });
  validatedReports.add(report);
  return report;
}

export async function runGatewayCliProviderPreflight(
  input: RunGatewayCliProviderPreflightInput,
): Promise<GatewayCliProviderPreflight> {
  const configuration = readConfiguration(input.baseUrl, input.apiKey);
  const paths = buildGatewayCliProviderPreflightPaths();
  const fetchImpl = input.fetchImpl ?? fetch;

  try {
    const [readinessResponse, providerChannelsResponse] = await Promise.all([
      fetchImpl(new URL(paths.readiness, configuration.origin), safeRequest()),
      fetchImpl(
        new URL(paths.providerChannels, configuration.origin),
        safeRequest(configuration.apiKey),
      ),
    ]);

    if (
      (readinessResponse.status !== 200 && readinessResponse.status !== 503) ||
      !providerChannelsResponse.ok
    ) {
      throw new GatewayCliProviderPreflightError("request_failed");
    }

    const [readiness, providerChannels] = await Promise.all([
      readBoundedJson(readinessResponse),
      readBoundedJson(providerChannelsResponse),
    ]);
    try {
      return createGatewayCliProviderPreflight({
        providerChannels,
        readiness,
      });
    } catch {
      throw new GatewayCliProviderPreflightError("invalid_gateway_response");
    }
  } catch (error) {
    if (error instanceof GatewayCliProviderPreflightError) throw error;
    throw new GatewayCliProviderPreflightError("request_failed");
  }
}

export function formatGatewayCliProviderPreflight(
  input: GatewayCliProviderPreflight,
): string {
  if (
    typeof input !== "object" ||
    input === null ||
    !validatedReports.has(input)
  ) {
    invalidFormattedInput();
  }

  const lines = [
    `Provider production preflight: ${input.status.toUpperCase()}`,
    "Scope: control-plane only; provider traffic sent: no",
    `Deployment: ${input.deployment.status}; database: ${input.deployment.database}`,
    `Channels: ${input.channels.dispatch_ready} dispatch-ready / ${input.channels.total} total (${input.channels.degraded} degraded, ${input.channels.disabled} disabled, ${input.channels.credential_missing} enabled without credential)`,
  ];
  for (const provider of input.providers) {
    lines.push(
      `Provider ${provider.provider}: ${provider.status}; ${provider.dispatch_ready} dispatch-ready / ${provider.total} total`,
    );
  }
  lines.push(
    input.blockers.length === 0
      ? "Blockers: none"
      : `Blockers: ${input.blockers.join(", ")}`,
  );
  return `${lines.join("\n")}\n`;
}

function summarizeChannels(
  channels: ReadonlyArray<GatewayCliProviderChannel>,
): GatewayCliProviderPreflight["channels"] {
  const enabled = channels.filter((channel) => channel.status === "enabled");
  return Object.freeze({
    credential_configured: channels.filter((channel) => channel.key_configured)
      .length,
    credential_missing: enabled.filter((channel) => !channel.key_configured)
      .length,
    degraded: channels.filter((channel) => channel.status === "degraded")
      .length,
    disabled: channels.filter((channel) => channel.status === "disabled")
      .length,
    dispatch_ready: enabled.filter((channel) => channel.key_configured).length,
    enabled: enabled.length,
    total: channels.length,
  });
}

function summarizeProviders(
  channels: ReadonlyArray<GatewayCliProviderChannel>,
): ReadonlyArray<GatewayCliProviderPreflightProvider> {
  const groups = new Map<string, GatewayCliProviderChannel[]>();
  for (const channel of channels) {
    const group = groups.get(channel.provider) ?? [];
    group.push(channel);
    groups.set(channel.provider, group);
  }

  return Object.freeze(
    [...groups.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([provider, items]) => {
        const summary = summarizeChannels(items);
        return Object.freeze({
          credential_missing: summary.credential_missing,
          degraded: summary.degraded,
          disabled: summary.disabled,
          dispatch_ready: summary.dispatch_ready,
          enabled: summary.enabled,
          provider,
          status:
            summary.dispatch_ready > 0 && summary.credential_missing === 0
              ? ("ready" as const)
              : ("blocked" as const),
          total: summary.total,
        });
      }),
  );
}

function readConfiguration(baseUrl: string, apiKey: string) {
  if (
    typeof baseUrl !== "string" ||
    typeof apiKey !== "string" ||
    apiKey.length === 0 ||
    apiKey.length > 4_096 ||
    /[\u0000-\u001f\u007f]/.test(apiKey)
  ) {
    throw new GatewayCliProviderPreflightError("invalid_configuration");
  }

  try {
    const url = new URL(baseUrl);
    const loopback =
      url.hostname === "127.0.0.1" || url.hostname === "localhost";
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      (url.protocol !== "https:" && !(url.protocol === "http:" && loopback))
    ) {
      throw new Error("invalid");
    }
    return Object.freeze({ apiKey, origin: url.origin });
  } catch {
    throw new GatewayCliProviderPreflightError("invalid_configuration");
  }
}

function safeRequest(apiKey?: string): RequestInit {
  return {
    headers: apiKey ? { authorization: `Bearer ${apiKey}` } : undefined,
    method: "GET",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  };
}

async function readBoundedJson(response: Response): Promise<unknown> {
  const contentLength = response.headers.get("content-length");
  if (
    contentLength !== null &&
    (!/^\d+$/.test(contentLength) || Number(contentLength) > MAX_RESPONSE_BYTES)
  ) {
    throw new GatewayCliProviderPreflightError("response_too_large");
  }
  const text = await response.text();
  if (text.length > MAX_RESPONSE_BYTES) {
    throw new GatewayCliProviderPreflightError("response_too_large");
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new GatewayCliProviderPreflightError("invalid_gateway_response");
  }
}

function invalidFormattedInput(): never {
  throw new GatewayCliProviderPreflightError("invalid_gateway_response");
}

function providerPreflightErrorMessage(
  code: GatewayCliProviderPreflightErrorCode,
): string {
  switch (code) {
    case "invalid_configuration":
      return "Invalid Provider preflight configuration.";
    case "invalid_gateway_response":
      return "Gateway returned an invalid Provider preflight response.";
    case "request_failed":
      return "Provider preflight request failed.";
    case "response_too_large":
      return "Provider preflight response is too large.";
  }
}

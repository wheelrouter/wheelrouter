import { types as nodeUtilTypes } from "node:util";

import { readGatewayCliConfig } from "./gateway-cli-config";

const MAX_OBJECT_PROPERTIES = 32;
const MAX_AGGREGATE_COUNT = Number.MAX_SAFE_INTEGER;
const MAX_RESPONSE_BYTES = 64 * 1024;
const REQUEST_TIMEOUT_MS = 10_000;
const COUNT_FORMATTER = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
  useGrouping: true,
});

export type GatewayCliCacheAnalyticsQuery = Readonly<Record<never, never>>;

export type GatewayCliCacheAnalyticsResponse = Readonly<{
  active_entries: number;
  cache_hit_rate_30d: number;
  cache_hits_30d: number;
  cache_write_tokens_30d: number;
  cached_tokens_30d: number;
  object: "response_cache.analytics";
  requests_30d: number;
  savings_30d: number;
  savings_micro_usd_30d: number;
  stored_entries: number;
  total_stored_hits: number;
}>;

export class GatewayCliCacheAnalyticsQueryError extends Error {
  override readonly name = "GatewayCliCacheAnalyticsQueryError";
  readonly code = "invalid_arguments" as const;

  constructor() {
    super("Invalid cache-analytics arguments.");
  }
}

export type GatewayCliCacheAnalyticsRequestErrorCode =
  | "cache_analytics_request_failed"
  | "cache_analytics_response_error"
  | "cache_analytics_response_too_large"
  | "invalid_cache_analytics_response";

export class GatewayCliCacheAnalyticsRequestError extends Error {
  override readonly name = "GatewayCliCacheAnalyticsRequestError";

  constructor(readonly code: GatewayCliCacheAnalyticsRequestErrorCode) {
    super(
      code === "cache_analytics_request_failed"
        ? "Cache analytics request failed."
        : code === "cache_analytics_response_error"
          ? "Cache analytics endpoint returned an error."
          : code === "cache_analytics_response_too_large"
            ? "Cache analytics response is too large."
            : "Invalid cache analytics response.",
    );
  }
}

export type GatewayCliCacheAnalyticsRequest = Readonly<{
  environment: Readonly<{
    AI_GATEWAY_API_KEY?: string;
    AI_GATEWAY_BASE_URL?: string;
  }>;
  fetchImpl: typeof fetch;
}>;

export type GatewayCliCacheAnalyticsOutputFormat = "json" | "text";

export function parseGatewayCliCacheAnalyticsQuery(
  tokens: readonly string[],
): GatewayCliCacheAnalyticsQuery {
  readEmptyArray(tokens, invalidArguments);
  return Object.freeze({});
}

export const parseGatewayCliCacheAnalyticsArguments =
  parseGatewayCliCacheAnalyticsQuery;

export function buildGatewayCliCacheAnalyticsPath(
  query?: GatewayCliCacheAnalyticsQuery,
): "/api/v1/cache/analytics" {
  if (query !== undefined) readEmptyObject(query, invalidArguments);
  return "/api/v1/cache/analytics";
}

export async function queryGatewayCliCacheAnalytics(
  input: GatewayCliCacheAnalyticsRequest,
): Promise<GatewayCliCacheAnalyticsResponse> {
  const config = readGatewayCliConfig(input.environment);
  const requestUrl = new URL(
    buildGatewayCliCacheAnalyticsPath(),
    config.baseUrl,
  ).toString();

  let response: Response;
  try {
    response = await input.fetchImpl(requestUrl, {
      headers: { authorization: `Bearer ${config.apiKey}` },
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new GatewayCliCacheAnalyticsRequestError(
      "cache_analytics_request_failed",
    );
  }

  if (!response.ok) {
    throw new GatewayCliCacheAnalyticsRequestError(
      "cache_analytics_response_error",
    );
  }

  const text = await readBoundedResponseText(response);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new GatewayCliCacheAnalyticsRequestError(
      "invalid_cache_analytics_response",
    );
  }

  try {
    return parseGatewayCliCacheAnalyticsResponse(value);
  } catch {
    throw new GatewayCliCacheAnalyticsRequestError(
      "invalid_cache_analytics_response",
    );
  }
}

export const fetchGatewayCliCacheAnalytics = queryGatewayCliCacheAnalytics;

export function formatGatewayCliCacheAnalyticsText(input: unknown): string {
  const analytics = parseGatewayCliCacheAnalyticsResponse(input);
  return [
    "Cache analytics (30 days)",
    `Requests: ${formatCount(analytics.requests_30d)}`,
    `Cache hits: ${formatCount(analytics.cache_hits_30d)} (${formatPercent(analytics.cache_hit_rate_30d)})`,
    `Cached tokens: ${formatCount(analytics.cached_tokens_30d)}`,
    `Cache-write tokens: ${formatCount(analytics.cache_write_tokens_30d)}`,
    `Stored entries: ${formatCount(analytics.stored_entries)} (${formatCount(analytics.active_entries)} active)`,
    `Lifetime stored hits: ${formatCount(analytics.total_stored_hits)}`,
    `Estimated savings: $${analytics.savings_30d.toFixed(6)} (${formatCount(analytics.savings_micro_usd_30d)} micro-USD)`,
  ].join("\n");
}

export function formatGatewayCliCacheAnalyticsJson(input: unknown): string {
  return JSON.stringify(parseGatewayCliCacheAnalyticsResponse(input), null, 2);
}

export const formatGatewayCliCacheAnalyticsJSON =
  formatGatewayCliCacheAnalyticsJson;

export function formatGatewayCliCacheAnalytics(
  input: unknown,
  format: GatewayCliCacheAnalyticsOutputFormat = "text",
): string {
  return format === "json"
    ? formatGatewayCliCacheAnalyticsJson(input)
    : formatGatewayCliCacheAnalyticsText(input);
}

export function parseGatewayCliCacheAnalyticsResponse(
  input: unknown,
): GatewayCliCacheAnalyticsResponse {
  const response = readPlainObject(input, invalidResponse);
  if (
    readValue(response, "object", invalidResponse) !==
    "response_cache.analytics"
  ) {
    invalidResponse();
  }

  const activeEntries = readCount(
    readValue(response, "active_entries", invalidResponse),
  );
  const cacheHits = readCount(
    readValue(response, "cache_hits_30d", invalidResponse),
  );
  const cacheHitRate = readRate(
    readValue(response, "cache_hit_rate_30d", invalidResponse),
  );
  const cacheWriteTokens = readCount(
    readValue(response, "cache_write_tokens_30d", invalidResponse),
  );
  const cachedTokens = readCount(
    readValue(response, "cached_tokens_30d", invalidResponse),
  );
  const requests = readCount(
    readValue(response, "requests_30d", invalidResponse),
  );
  const savingsMicroUsd = readCount(
    readValue(response, "savings_micro_usd_30d", invalidResponse),
  );
  const savingsUsd = readNonnegativeFiniteNumber(
    readValue(response, "savings_30d", invalidResponse),
  );
  const storedEntries = readCount(
    readValue(response, "stored_entries", invalidResponse),
  );
  const totalStoredHits = readCount(
    readValue(response, "total_stored_hits", invalidResponse),
  );

  if (
    activeEntries > storedEntries ||
    cacheHits > requests ||
    cacheHitRate !== (requests === 0 ? 0 : cacheHits / requests) ||
    savingsUsd !== savingsMicroUsd / 1_000_000
  ) {
    invalidResponse();
  }

  return Object.freeze({
    active_entries: activeEntries,
    cache_hit_rate_30d: cacheHitRate,
    cache_hits_30d: cacheHits,
    cache_write_tokens_30d: cacheWriteTokens,
    cached_tokens_30d: cachedTokens,
    object: "response_cache.analytics" as const,
    requests_30d: requests,
    savings_30d: savingsUsd,
    savings_micro_usd_30d: savingsMicroUsd,
    stored_entries: storedEntries,
    total_stored_hits: totalStoredHits,
  });
}

function readPlainObject(
  input: unknown,
  fail: () => never,
): PropertyDescriptorMap {
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input) ||
    nodeUtilTypes.isProxy(input)
  ) {
    fail();
  }

  try {
    const prototype = Object.getPrototypeOf(input);
    if (prototype !== Object.prototype && prototype !== null) fail();
    const descriptors = readDataDescriptors(input, fail);
    if (Reflect.ownKeys(descriptors).length > MAX_OBJECT_PROPERTIES) fail();
    return descriptors;
  } catch {
    return fail();
  }
}

function readEmptyObject(input: unknown, fail: () => never): void {
  const descriptors = readPlainObject(input, fail);
  if (Reflect.ownKeys(descriptors).length !== 0) fail();
}

function readEmptyArray(input: unknown, fail: () => never): void {
  if (!Array.isArray(input) || nodeUtilTypes.isProxy(input)) fail();
  try {
    if (Object.getPrototypeOf(input) !== Array.prototype) fail();
    const descriptors = readDataDescriptors(input, fail);
    if (
      Reflect.ownKeys(descriptors).length !== 1 ||
      readValue(descriptors, "length", fail) !== 0
    ) {
      fail();
    }
  } catch {
    return fail();
  }
}

function readDataDescriptors(
  input: object,
  fail: () => never,
): PropertyDescriptorMap {
  const descriptors: PropertyDescriptorMap = {};
  for (const key of Reflect.ownKeys(input)) {
    if (typeof key !== "string") fail();
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
    if (!descriptor || "get" in descriptor || "set" in descriptor) fail();
    Object.defineProperty(descriptors, key, {
      configurable: true,
      enumerable: true,
      value: descriptor,
      writable: true,
    });
  }
  return descriptors;
}

function readValue(
  descriptors: PropertyDescriptorMap,
  key: string,
  fail: () => never,
): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) fail();
  return descriptor.value;
}

function readCount(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > MAX_AGGREGATE_COUNT ||
    Object.is(value, -0)
  ) {
    invalidResponse();
  }
  return value;
}

function readRate(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 1 ||
    Object.is(value, -0)
  ) {
    invalidResponse();
  }
  return value;
}

function readNonnegativeFiniteNumber(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    Object.is(value, -0)
  ) {
    invalidResponse();
  }
  return value;
}

async function readBoundedResponseText(response: Response): Promise<string> {
  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null) {
    const length = Number(declaredLength);
    if (Number.isFinite(length) && length > MAX_RESPONSE_BYTES) {
      throw new GatewayCliCacheAnalyticsRequestError(
        "cache_analytics_response_too_large",
      );
    }
  }

  if (response.body === null) return "";

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let byteLength = 0;
  let output = "";

  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      byteLength += chunk.value.byteLength;
      if (byteLength > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new GatewayCliCacheAnalyticsRequestError(
          "cache_analytics_response_too_large",
        );
      }
      output += decoder.decode(chunk.value, { stream: true });
    }
    output += decoder.decode();
    return output;
  } catch (error) {
    if (error instanceof GatewayCliCacheAnalyticsRequestError) throw error;
    throw new GatewayCliCacheAnalyticsRequestError(
      "cache_analytics_request_failed",
    );
  } finally {
    reader.releaseLock();
  }
}

function formatCount(value: number): string {
  return COUNT_FORMATTER.format(value);
}

function formatPercent(value: number): string {
  return `${(value * 100).toFixed(2)}%`;
}

function invalidArguments(): never {
  throw new GatewayCliCacheAnalyticsQueryError();
}

function invalidResponse(): never {
  throw new TypeError("Invalid cache analytics response");
}

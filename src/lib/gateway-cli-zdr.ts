import { types as nodeUtilTypes } from "node:util";

export const GATEWAY_CLI_ZDR_ENDPOINT = "/api/v1/endpoints/zdr" as const;

const MAX_API_KEY_LENGTH = 512;
const MAX_ENDPOINTS = 10_000;
const MAX_RESPONSE_BYTES = 5_000_000;
const MAX_TEXT_LENGTH = 512;
const MAX_PARAMETERS = 256;
const MAX_PARAMETER_LENGTH = 128;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;
const QUANTIZATIONS = new Set([
  "int4",
  "int8",
  "fp4",
  "fp6",
  "fp8",
  "fp16",
  "bf16",
  "fp32",
  "unknown",
]);

export type GatewayCliZdrWorkspaceStatus = Readonly<{
  object: "zdr.workspace_status";
  status: "available" | "unavailable";
  endpoint_count: number;
  model_count: number;
  provider_count: number;
}>;

export type GatewayCliZdrClientInput = Readonly<{
  apiKey: string;
  baseUrl: string;
  fetchImpl: typeof fetch;
  signal?: AbortSignal;
}>;

export type GatewayCliZdrErrorCode =
  | "invalid_client_config"
  | "request_failed"
  | "gateway_response_error"
  | "response_too_large"
  | "invalid_gateway_response";

export class GatewayCliZdrError extends Error {
  override readonly name = "GatewayCliZdrError";

  constructor(
    readonly code: GatewayCliZdrErrorCode,
    readonly status: number | null = null,
  ) {
    super(code === "gateway_response_error" && status !== null
      ? `ZDR endpoint returned HTTP ${status}.`
      : {
          invalid_client_config: "Invalid ZDR client configuration.",
          request_failed: "ZDR endpoint request failed.",
          gateway_response_error: "ZDR endpoint request failed.",
          response_too_large: "ZDR endpoint response is too large.",
          invalid_gateway_response: "Invalid ZDR endpoint response.",
        }[code]);
  }
}

export function buildGatewayCliZdrUrl(baseUrl: string): string {
  const url = readBaseUrl(baseUrl);
  url.pathname = GATEWAY_CLI_ZDR_ENDPOINT;
  url.search = "";
  url.hash = "";
  return url.toString();
}

export async function fetchGatewayCliZdrWorkspaceStatus(
  input: GatewayCliZdrClientInput,
): Promise<GatewayCliZdrWorkspaceStatus> {
  const apiKey = readApiKey(input.apiKey);
  if (typeof input.fetchImpl !== "function") invalidConfig();
  const requestUrl = buildGatewayCliZdrUrl(input.baseUrl);

  let response: Response;
  try {
    response = await input.fetchImpl(requestUrl, {
      headers: {
        accept: "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      method: "GET",
      redirect: "error",
      signal: input.signal,
    });
  } catch {
    throw new GatewayCliZdrError("request_failed");
  }

  if (!response.ok) {
    throw new GatewayCliZdrError("gateway_response_error", response.status);
  }

  let text: string;
  try {
    text = await response.text();
  } catch {
    throw new GatewayCliZdrError("invalid_gateway_response");
  }
  if (text.length > MAX_RESPONSE_BYTES) {
    throw new GatewayCliZdrError("response_too_large");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(text) as unknown;
  } catch {
    throw new GatewayCliZdrError("invalid_gateway_response");
  }
  return parseGatewayCliZdrResponse(payload);
}

export function parseGatewayCliZdrResponse(
  input: unknown,
): GatewayCliZdrWorkspaceStatus {
  try {
    const envelope = readPlainObject(input);
    const endpoints = readArray(readValue(envelope, "data"), MAX_ENDPOINTS);
    const models = new Set<string>();
    const providers = new Set<string>();

    for (const endpointValue of endpoints) {
      const endpoint = readPlainObject(endpointValue);
      readPositiveSafeInteger(readValue(endpoint, "context_length"));
      readPercentiles(readValue(endpoint, "latency_last_30m"));
      readNullableNonnegativeSafeInteger(
        readValue(endpoint, "max_completion_tokens"),
      );
      readNullableNonnegativeSafeInteger(readValue(endpoint, "max_prompt_tokens"));
      const modelId = readText(readValue(endpoint, "model_id"));
      readText(readValue(endpoint, "model_name"));
      readText(readValue(endpoint, "name"));
      readPricing(readValue(endpoint, "pricing"));
      const providerName = readText(readValue(endpoint, "provider_name"));
      readQuantization(readValue(endpoint, "quantization"));
      readStringArray(readValue(endpoint, "supported_parameters"));
      readBoolean(readValue(endpoint, "supports_implicit_caching"));
      readText(readValue(endpoint, "tag"));
      readPercentiles(readValue(endpoint, "throughput_last_30m"));
      readNullableRate(readValue(endpoint, "uptime_last_1d"));
      readNullableRate(readValue(endpoint, "uptime_last_30m"));
      readNullableRate(readValue(endpoint, "uptime_last_5m"));

      validateOptionalEndpointFields(endpoint);
      models.add(modelId);
      providers.add(providerName);
    }

    return Object.freeze({
      endpoint_count: endpoints.length,
      model_count: models.size,
      object: "zdr.workspace_status" as const,
      provider_count: providers.size,
      status: endpoints.length > 0 ? "available" as const : "unavailable" as const,
    });
  } catch (error) {
    if (error instanceof GatewayCliZdrError) throw error;
    throw new GatewayCliZdrError("invalid_gateway_response");
  }
}

export function formatGatewayCliZdrWorkspaceStatus(
  input: GatewayCliZdrWorkspaceStatus,
): string {
  const status = readWorkspaceStatus(input);
  return [
    `Zero-data-retention: ${status.status}`,
    `Eligible endpoints: ${status.endpoint_count}`,
    `Models: ${status.model_count}`,
    `Providers: ${status.provider_count}`,
  ].join("\n");
}

export async function runGatewayCliZdr(
  input: GatewayCliZdrClientInput,
): Promise<string> {
  return formatGatewayCliZdrWorkspaceStatus(
    await fetchGatewayCliZdrWorkspaceStatus(input),
  );
}

function validateOptionalEndpointFields(endpoint: PropertyDescriptorMap): void {
  const zeroDataRetention = readOptionalValue(endpoint, "zero_data_retention");
  if (zeroDataRetention !== undefined && zeroDataRetention !== true) {
    invalidResponse();
  }

  const dataPolicy = readOptionalValue(endpoint, "data_policy");
  if (
    dataPolicy !== undefined &&
    dataPolicy !== "standard" &&
    dataPolicy !== "configurable" &&
    dataPolicy !== "zero-data-retention"
  ) {
    invalidResponse();
  }

  const status = readOptionalValue(endpoint, "status");
  if (
    status !== undefined &&
    status !== 0 &&
    status !== -1 &&
    status !== -2 &&
    status !== -3 &&
    status !== -5 &&
    status !== -10
  ) {
    invalidResponse();
  }
}

function readWorkspaceStatus(input: unknown): GatewayCliZdrWorkspaceStatus {
  try {
    const value = readPlainObject(input);
    if (readValue(value, "object") !== "zdr.workspace_status") invalidResponse();
    const endpointCount = readNonnegativeSafeInteger(
      readValue(value, "endpoint_count"),
    );
    const modelCount = readNonnegativeSafeInteger(readValue(value, "model_count"));
    const providerCount = readNonnegativeSafeInteger(
      readValue(value, "provider_count"),
    );
    const status = readValue(value, "status");
    if (
      (status !== "available" && status !== "unavailable") ||
      status !== (endpointCount > 0 ? "available" : "unavailable") ||
      modelCount > endpointCount ||
      providerCount > endpointCount
    ) {
      invalidResponse();
    }
    return Object.freeze({
      endpoint_count: endpointCount,
      model_count: modelCount,
      object: "zdr.workspace_status" as const,
      provider_count: providerCount,
      status,
    });
  } catch (error) {
    if (error instanceof GatewayCliZdrError) throw error;
    throw new GatewayCliZdrError("invalid_gateway_response");
  }
}

function readBaseUrl(value: unknown): URL {
  if (typeof value !== "string" || value.length === 0 || value.length > 2_048) {
    invalidConfig();
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return invalidConfig();
  }
  if (
    (url.protocol !== "https:" && url.protocol !== "http:") ||
    (url.protocol === "http:" && !isLoopbackHostname(url.hostname)) ||
    url.username !== "" ||
    url.password !== "" ||
    url.search !== "" ||
    url.hash !== ""
  ) {
    invalidConfig();
  }
  return url;
}

function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  if (normalized === "localhost" || normalized === "[::1]") return true;
  const octets = normalized.split(".");
  return octets.length === 4 &&
    octets[0] === "127" &&
    octets.every(
      (octet) => /^\d{1,3}$/.test(octet) && Number(octet) <= 255,
    );
}

function readApiKey(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_API_KEY_LENGTH ||
    CONTROL_CHARACTER_PATTERN.test(value)
  ) {
    invalidConfig();
  }
  return value;
}

function readPlainObject(value: unknown): PropertyDescriptorMap {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value) ||
    nodeUtilTypes.isProxy(value)
  ) {
    invalidResponse();
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) invalidResponse();
  return readDescriptors(value);
}

function readArray(value: unknown, maximumLength: number): ReadonlyArray<unknown> {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) invalidResponse();
  const descriptors = readDescriptors(value);
  const length = descriptors.length?.value;
  if (
    !Number.isSafeInteger(length) ||
    length < 0 ||
    length > maximumLength ||
    Reflect.ownKeys(value).length !== length + 1
  ) {
    invalidResponse();
  }
  const output: unknown[] = [];
  for (let index = 0; index < length; index += 1) {
    output.push(readValue(descriptors, String(index)));
  }
  return Object.freeze(output);
}

function readDescriptors(value: object): PropertyDescriptorMap {
  const descriptors = Object.getOwnPropertyDescriptors(value);
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string") invalidResponse();
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || "get" in descriptor || "set" in descriptor) {
      invalidResponse();
    }
  }
  return descriptors;
}

function readValue(descriptors: PropertyDescriptorMap, key: string): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) invalidResponse();
  return descriptor.value;
}

function readOptionalValue(
  descriptors: PropertyDescriptorMap,
  key: string,
): unknown {
  const descriptor = descriptors[key];
  if (descriptor === undefined) return undefined;
  if (!("value" in descriptor)) invalidResponse();
  return descriptor.value;
}

function readText(value: unknown, maximumLength = MAX_TEXT_LENGTH): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > maximumLength ||
    CONTROL_CHARACTER_PATTERN.test(value)
  ) {
    invalidResponse();
  }
  return value;
}

function readBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") invalidResponse();
  return value;
}

function readNonnegativeSafeInteger(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    Object.is(value, -0)
  ) {
    invalidResponse();
  }
  return value;
}

function readPositiveSafeInteger(value: unknown): number {
  const integer = readNonnegativeSafeInteger(value);
  if (integer === 0) invalidResponse();
  return integer;
}

function readNullableNonnegativeSafeInteger(value: unknown): number | null {
  return value === null ? null : readNonnegativeSafeInteger(value);
}

function readNullableRate(value: unknown): number | null {
  if (value === null) return null;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 1
  ) {
    invalidResponse();
  }
  return value;
}

function readPercentiles(value: unknown): void {
  if (value === null) return;
  const percentiles = readPlainObject(value);
  if (
    Object.keys(percentiles).length !== 4 ||
    !["p50", "p75", "p90", "p99"].every((key) => key in percentiles)
  ) {
    invalidResponse();
  }
  for (const key of ["p50", "p75", "p90", "p99"] as const) {
    const percentile = readValue(percentiles, key);
    if (
      percentile !== null &&
      (typeof percentile !== "number" || !Number.isFinite(percentile) || percentile < 0)
    ) {
      invalidResponse();
    }
  }
}

function readPricing(value: unknown): void {
  const pricing = readPlainObject(value);
  readBigNumber(readValue(pricing, "prompt"));
  readBigNumber(readValue(pricing, "completion"));
}

function readBigNumber(value: unknown): void {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) invalidResponse();
    return;
  }
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 128 ||
    !/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)
  ) {
    invalidResponse();
  }
}

function readQuantization(value: unknown): void {
  if (value !== null && (typeof value !== "string" || !QUANTIZATIONS.has(value))) {
    invalidResponse();
  }
}

function readStringArray(value: unknown): void {
  for (const item of readArray(value, MAX_PARAMETERS)) {
    readText(item, MAX_PARAMETER_LENGTH);
  }
}

function invalidConfig(): never {
  throw new GatewayCliZdrError("invalid_client_config");
}

function invalidResponse(): never {
  throw new GatewayCliZdrError("invalid_gateway_response");
}

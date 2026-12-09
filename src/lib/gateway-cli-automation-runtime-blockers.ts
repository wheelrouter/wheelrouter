import { types as nodeUtilTypes } from "node:util";

export const GATEWAY_CLI_AUTOMATION_RUNTIME_BLOCKERS_PATH =
  "/api/billing/support-tickets?format=runtime-blockers" as const;

const EXPECTED_CONTENT_TYPE =
  "application/vnd.ai-gateway.runtime-blockers+json";
const MAX_API_KEY_LENGTH = 4_096;
const MAX_ARRAY_LENGTH = 256;
const MAX_BODY_BYTES = 64 * 1024;
const MAX_DEPTH = 10;
const MAX_OBJECT_PROPERTIES = 64;
const MAX_STRING_LENGTH = 4_096;
const MAX_VISITED_VALUES = 5_000;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const SAFE_CODE_PATTERN = /^[a-z0-9][a-z0-9._:-]{0,127}$/;
const BLOCKER_TYPES = [
  "automation",
  "database",
  "environment",
  "http",
  "smoke",
  "vite",
] as const;
const BLOCKER_STATUSES = ["blocked", "failed", "warning"] as const;
const BLOCKER_SEVERITIES = ["critical", "warning"] as const;

type BlockerStatus = (typeof BLOCKER_STATUSES)[number];

export type GatewayCliAutomationRuntimeBlockersSummary = Readonly<{
  blocked_count: number;
  blocker_count: number;
  checked_at: string;
  critical_count: number;
  failed_count: number;
  object: "automation_runtime_blockers.summary";
  offline_work_order_ready: boolean;
  warning_count: number;
}>;

export type GatewayCliAutomationRuntimeBlockersClientInput = Readonly<{
  apiKey: string;
  baseUrl: string;
  fetchImpl: typeof fetch;
  signal?: AbortSignal;
}>;

export type GatewayCliAutomationRuntimeBlockersErrorCode =
  | "gateway_response_error"
  | "invalid_client_config"
  | "invalid_gateway_response"
  | "request_failed"
  | "response_too_large";

export class GatewayCliAutomationRuntimeBlockersError extends Error {
  override readonly name = "GatewayCliAutomationRuntimeBlockersError";

  constructor(readonly code: GatewayCliAutomationRuntimeBlockersErrorCode) {
    super({
      gateway_response_error: "Runtime blockers endpoint returned an error.",
      invalid_client_config: "Invalid runtime blockers client configuration.",
      invalid_gateway_response: "Invalid runtime blockers response.",
      request_failed: "Runtime blockers request failed.",
      response_too_large: "Runtime blockers response is too large.",
    }[code]);
  }
}

export function buildGatewayCliAutomationRuntimeBlockersPath(): typeof GATEWAY_CLI_AUTOMATION_RUNTIME_BLOCKERS_PATH {
  return GATEWAY_CLI_AUTOMATION_RUNTIME_BLOCKERS_PATH;
}

export function buildGatewayCliAutomationRuntimeBlockersUrl(
  baseUrl: string,
): string {
  const url = readBaseUrl(baseUrl);
  url.pathname = "/api/billing/support-tickets";
  url.search = "format=runtime-blockers";
  url.hash = "";
  return url.toString();
}

export async function fetchGatewayCliAutomationRuntimeBlockers(
  input: GatewayCliAutomationRuntimeBlockersClientInput,
): Promise<GatewayCliAutomationRuntimeBlockersSummary> {
  const apiKey = readApiKey(input.apiKey);
  if (typeof input.fetchImpl !== "function") invalidConfig();
  const url = buildGatewayCliAutomationRuntimeBlockersUrl(input.baseUrl);

  let response: Response;
  try {
    response = await input.fetchImpl(url, {
      headers: {
        accept: EXPECTED_CONTENT_TYPE,
        authorization: `Bearer ${apiKey}`,
      },
      method: "GET",
      redirect: "error",
      signal: input.signal,
    });
  } catch {
    throw new GatewayCliAutomationRuntimeBlockersError("request_failed");
  }

  if (!response.ok) {
    throw new GatewayCliAutomationRuntimeBlockersError(
      "gateway_response_error",
    );
  }

  const contentType = response.headers.get("content-type")
    ?.split(";", 1)[0]
    ?.trim()
    .toLowerCase();
  if (contentType !== EXPECTED_CONTENT_TYPE) invalidResponse();

  const text = await readBoundedResponseText(response);
  let payload: unknown;
  try {
    payload = JSON.parse(text) as unknown;
  } catch {
    return invalidResponse();
  }
  return parseGatewayCliAutomationRuntimeBlockersResponse(payload);
}

export const queryGatewayCliAutomationRuntimeBlockers =
  fetchGatewayCliAutomationRuntimeBlockers;

export function parseGatewayCliAutomationRuntimeBlockersResponse(
  input: unknown,
): GatewayCliAutomationRuntimeBlockersSummary {
  try {
    assertBoundedPlainData(input);
    const envelope = readPlainObject(input);
    if (
      readValue(envelope, "object") !== "automation_runtime_blockers" ||
      readValue(envelope, "automation_id") !== "openrouter"
    ) {
      invalidResponse();
    }

    readSafeUrl(readValue(envelope, "base_url"));
    readArtifactPaths(readValue(envelope, "artifact_paths"));
    readNextHeartbeatInput(readValue(envelope, "next_heartbeat_input"));

    const checkedAt = readTimestamp(readValue(envelope, "checked_at"));
    const statuses = readBlockerRecords(readValue(envelope, "blocker_records"));
    const summary = readPlainObject(readValue(envelope, "summary"));
    const blockerCount = readCount(readValue(summary, "blocker_count"));
    const criticalCount = readCount(readValue(summary, "critical_count"));
    const failedCount = readCount(readValue(summary, "failed_count"));
    const warningCount = readCount(readValue(summary, "warning_count"));
    const offlineWorkOrderReady = readBoolean(
      readValue(summary, "offline_work_order_ready"),
    );
    const blockedCount = statuses.filter((status) => status === "blocked").length;
    const actualFailedCount = statuses.filter(
      (status) => status === "failed",
    ).length;
    const actualWarningCount = statuses.filter(
      (status) => status === "warning",
    ).length;
    const declaredBlockedCount = readOptionalValue(summary, "blocked_count");

    if (
      blockerCount !== statuses.length ||
      criticalCount !== actualFailedCount ||
      failedCount !== actualFailedCount ||
      warningCount !== actualWarningCount ||
      (declaredBlockedCount !== undefined &&
        readCount(declaredBlockedCount) !== blockedCount)
    ) {
      invalidResponse();
    }

    return Object.freeze({
      blocked_count: blockedCount,
      blocker_count: blockerCount,
      checked_at: checkedAt,
      critical_count: criticalCount,
      failed_count: failedCount,
      object: "automation_runtime_blockers.summary" as const,
      offline_work_order_ready: offlineWorkOrderReady,
      warning_count: warningCount,
    });
  } catch (error) {
    if (error instanceof GatewayCliAutomationRuntimeBlockersError) throw error;
    return invalidResponse();
  }
}

export function formatGatewayCliAutomationRuntimeBlockers(
  input: unknown,
): string {
  const summary = readProjectedSummary(input);
  return [
    "Automation runtime blockers",
    `Checked at: ${summary.checked_at}`,
    `Blockers: ${summary.blocker_count}`,
    `Critical: ${summary.critical_count}`,
    `Failed: ${summary.failed_count}`,
    `Blocked: ${summary.blocked_count}`,
    `Warnings: ${summary.warning_count}`,
    `Offline work order ready: ${summary.offline_work_order_ready ? "yes" : "no"}`,
  ].join("\n");
}

export async function runGatewayCliAutomationRuntimeBlockers(
  input: GatewayCliAutomationRuntimeBlockersClientInput,
): Promise<string> {
  return formatGatewayCliAutomationRuntimeBlockers(
    await fetchGatewayCliAutomationRuntimeBlockers(input),
  );
}

function readBlockerRecords(input: unknown): readonly BlockerStatus[] {
  const records = readArray(input, MAX_ARRAY_LENGTH);
  const statuses: BlockerStatus[] = [];
  const ranks = new Set<number>();

  for (const value of records) {
    const record = readPlainObject(value);
    if (readValue(record, "object") !== "automation_runtime_blocker_record") {
      invalidResponse();
    }
    const rank = readPositiveCount(readValue(record, "rank"));
    if (rank > records.length || ranks.has(rank)) invalidResponse();
    ranks.add(rank);
    readCode(readValue(record, "check_name"));
    readEnum(readValue(record, "blocker_type"), BLOCKER_TYPES);
    const status = readEnum(
      readValue(record, "status"),
      BLOCKER_STATUSES,
    );
    const severity = readEnum(
      readValue(record, "severity"),
      BLOCKER_SEVERITIES,
    );
    if (severity !== (status === "failed" ? "critical" : "warning")) {
      invalidResponse();
    }
    readText(readValue(record, "action"));
    readText(readValue(record, "verification_command"));
    statuses.push(status);
  }

  return Object.freeze(statuses);
}

function readArtifactPaths(input: unknown): void {
  const paths = readPlainObject(input);
  readText(readValue(paths, "csv"));
  readText(readValue(paths, "json"));
  readText(readValue(paths, "markdown"));
}

function readNextHeartbeatInput(input: unknown): void {
  const heartbeat = readPlainObject(input);
  readArray(readValue(heartbeat, "blocked_work_items"), MAX_ARRAY_LENGTH);
  readArray(readValue(heartbeat, "ready_work_items"), MAX_ARRAY_LENGTH);
  readText(readValue(heartbeat, "recommended_next_feature"));
  const commands = readArray(
    readValue(heartbeat, "verification_commands"),
    MAX_ARRAY_LENGTH,
  );
  for (const command of commands) readText(command);
}

function readProjectedSummary(
  input: unknown,
): GatewayCliAutomationRuntimeBlockersSummary {
  const value = readPlainObject(input);
  if (readValue(value, "object") !== "automation_runtime_blockers.summary") {
    invalidResponse();
  }
  const blockerCount = readCount(readValue(value, "blocker_count"));
  const blockedCount = readCount(readValue(value, "blocked_count"));
  const criticalCount = readCount(readValue(value, "critical_count"));
  const failedCount = readCount(readValue(value, "failed_count"));
  const warningCount = readCount(readValue(value, "warning_count"));
  if (
    criticalCount !== failedCount ||
    blockedCount + failedCount + warningCount !== blockerCount
  ) {
    invalidResponse();
  }
  return Object.freeze({
    blocked_count: blockedCount,
    blocker_count: blockerCount,
    checked_at: readTimestamp(readValue(value, "checked_at")),
    critical_count: criticalCount,
    failed_count: failedCount,
    object: "automation_runtime_blockers.summary" as const,
    offline_work_order_ready: readBoolean(
      readValue(value, "offline_work_order_ready"),
    ),
    warning_count: warningCount,
  });
}

function assertBoundedPlainData(root: unknown): void {
  const pending: Array<{ depth: number; value: unknown }> = [
    { depth: 0, value: root },
  ];
  let visited = 0;

  while (pending.length > 0) {
    const current = pending.pop();
    if (!current) break;
    visited += 1;
    if (visited > MAX_VISITED_VALUES || current.depth > MAX_DEPTH) {
      invalidResponse();
    }
    const value = current.value;
    if (typeof value === "string") {
      if (value.length > MAX_STRING_LENGTH) invalidResponse();
      continue;
    }
    if (value === null || typeof value === "boolean") continue;
    if (typeof value === "number") {
      if (!Number.isFinite(value)) invalidResponse();
      continue;
    }
    if (typeof value !== "object" || nodeUtilTypes.isProxy(value)) {
      invalidResponse();
    }
    const descriptors = readDataDescriptors(value);
    const keys = Reflect.ownKeys(value);
    if (
      keys.some((key) => typeof key !== "string") ||
      (!Array.isArray(value) && keys.length > MAX_OBJECT_PROPERTIES)
    ) {
      invalidResponse();
    }
    if (Array.isArray(value)) {
      const length = descriptors.length?.value;
      if (
        Object.getPrototypeOf(value) !== Array.prototype ||
        !Number.isSafeInteger(length) ||
        length < 0 ||
        length > MAX_ARRAY_LENGTH ||
        keys.length !== length + 1
      ) {
        invalidResponse();
      }
      for (let index = 0; index < length; index += 1) {
        pending.push({
          depth: current.depth + 1,
          value: readValue(descriptors, String(index)),
        });
      }
      continue;
    }
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) invalidResponse();
    for (const key of keys) {
      pending.push({
        depth: current.depth + 1,
        value: readValue(descriptors, String(key)),
      });
    }
  }
}

function readPlainObject(input: unknown): PropertyDescriptorMap {
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input) ||
    nodeUtilTypes.isProxy(input)
  ) {
    invalidResponse();
  }
  const prototype = Object.getPrototypeOf(input);
  if (prototype !== Object.prototype && prototype !== null) invalidResponse();
  return readDataDescriptors(input);
}

function readArray(input: unknown, maximumLength: number): readonly unknown[] {
  if (!Array.isArray(input) || nodeUtilTypes.isProxy(input)) invalidResponse();
  const descriptors = readDataDescriptors(input);
  const length = descriptors.length?.value;
  if (
    Object.getPrototypeOf(input) !== Array.prototype ||
    !Number.isSafeInteger(length) ||
    length < 0 ||
    length > maximumLength ||
    Reflect.ownKeys(input).length !== length + 1
  ) {
    invalidResponse();
  }
  const output: unknown[] = [];
  for (let index = 0; index < length; index += 1) {
    output.push(readValue(descriptors, String(index)));
  }
  return Object.freeze(output);
}

function readDataDescriptors(input: object): PropertyDescriptorMap {
  const descriptors = Object.getOwnPropertyDescriptors(input);
  for (const key of Reflect.ownKeys(input)) {
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
    if (
      typeof key !== "string" ||
      !descriptor ||
      "get" in descriptor ||
      "set" in descriptor
    ) {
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

function readCount(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > MAX_ARRAY_LENGTH ||
    Object.is(value, -0)
  ) {
    invalidResponse();
  }
  return value;
}

function readPositiveCount(value: unknown): number {
  const count = readCount(value);
  if (count === 0) invalidResponse();
  return count;
}

function readBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") invalidResponse();
  return value;
}

function readCode(value: unknown): string {
  if (typeof value !== "string" || !SAFE_CODE_PATTERN.test(value)) {
    invalidResponse();
  }
  return value;
}

function readText(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_STRING_LENGTH ||
    CONTROL_CHARACTER_PATTERN.test(value)
  ) {
    invalidResponse();
  }
  return value;
}

function readEnum<const Values extends readonly string[]>(
  value: unknown,
  allowed: Values,
): Values[number] {
  if (typeof value !== "string" || !allowed.includes(value)) invalidResponse();
  return value as Values[number];
}

function readTimestamp(value: unknown): string {
  if (
    typeof value !== "string" ||
    !ISO_TIMESTAMP_PATTERN.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString() !== value
  ) {
    invalidResponse();
  }
  return value;
}

function readSafeUrl(value: unknown): void {
  if (typeof value !== "string" || value.length === 0 || value.length > 2_048) {
    invalidResponse();
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return invalidResponse();
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    invalidResponse();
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

async function readBoundedResponseText(response: Response): Promise<string> {
  const declaredLength = response.headers.get("content-length");
  if (
    declaredLength !== null &&
    (!/^\d+$/.test(declaredLength) || Number(declaredLength) > MAX_BODY_BYTES)
  ) {
    throw new GatewayCliAutomationRuntimeBlockersError("response_too_large");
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
      if (byteLength > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new GatewayCliAutomationRuntimeBlockersError(
          "response_too_large",
        );
      }
      output += decoder.decode(chunk.value, { stream: true });
    }
    output += decoder.decode();
    return output;
  } catch (error) {
    if (error instanceof GatewayCliAutomationRuntimeBlockersError) throw error;
    throw new GatewayCliAutomationRuntimeBlockersError("request_failed");
  } finally {
    reader.releaseLock();
  }
}

function invalidConfig(): never {
  throw new GatewayCliAutomationRuntimeBlockersError("invalid_client_config");
}

function invalidResponse(): never {
  throw new GatewayCliAutomationRuntimeBlockersError(
    "invalid_gateway_response",
  );
}

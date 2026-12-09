import { types as nodeUtilTypes } from "node:util";

import { readGatewayCliConfig } from "./gateway-cli-config";

const MAX_RESPONSE_BYTES = 256 * 1024;
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_DEPTH = 12;
const MAX_ARRAY_LENGTH = 100;
const MAX_OBJECT_KEYS = 256;
const MAX_STRING_LENGTH = 4_096;
const MAX_VISITED_VALUES = 10_000;
const MAX_PRIORITY_ITEMS = 50;
const ISO_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const PRIORITY_ITEM_PATTERN =
  /^(paid_usage|receipt|api_key_risk)\/[a-z0-9][a-z0-9_-]{0,95}$/;

const VERIFICATION_COMMANDS = [
  "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
  "./node_modules/.bin/tsx scripts/check-public-discovery-contract.ts",
  "git diff --check -- src/routes/api/billing/support-tickets.ts src/lib/openapi-contract.server.ts scripts/check-openapi-contract.ts src/routes/support.tsx src/lib/i18n.tsx scripts/check-public-discovery-contract.ts",
  './node_modules/.bin/tsc --noEmit --pretty false 2>&1 | rg "(src/routes/api/billing/support-tickets\\.ts|src/lib/openapi-contract\\.server\\.ts|scripts/check-openapi-contract\\.ts|src/routes/support\\.tsx|src/lib/i18n\\.tsx|scripts/check-public-discovery-contract\\.ts)"',
] as const;

const BLOCKERS = [
  "local_dev_server_unavailable",
  "database_unavailable",
  "vite_rolldown_native_binding_failure",
] as const;

type AutomationRuntimeBlocker = (typeof BLOCKERS)[number];
type VerificationCommand = (typeof VERIFICATION_COMMANDS)[number];

export type GatewayCliAutomationRuntimeManifestResponse = Readonly<{
  automation: Readonly<{
    automation_id: "openrouter";
    cadence: "FREQ=MINUTELY;INTERVAL=15";
    generated_at: string;
    minimum_meaningful_items: 50;
    work_mode: "full_15_minute_product_slice";
  }>;
  blocker_taxonomy: readonly Readonly<{
    blocker: AutomationRuntimeBlocker;
    severity: "blocking";
  }>[];
  next_input: Readonly<{
    next_api: string;
    next_entrypoint_url: "/support";
    priority_queue: readonly string[];
    verification_commands: readonly VerificationCommand[];
  }>;
  object: "automation_runtime_manifest";
  verification: Readonly<{
    commands: readonly VerificationCommand[];
  }>;
}>;

export type GatewayCliAutomationRuntimeManifest =
  GatewayCliAutomationRuntimeManifestResponse;

export type GatewayCliAutomationRuntimeManifestRequest = Readonly<{
  environment: Readonly<{
    AI_GATEWAY_API_KEY?: string;
    AI_GATEWAY_BASE_URL?: string;
  }>;
  fetchImpl: typeof fetch;
}>;

export type GatewayCliAutomationRuntimeManifestRequestErrorCode =
  | "automation_runtime_manifest_request_failed"
  | "automation_runtime_manifest_response_error"
  | "automation_runtime_manifest_response_too_large"
  | "invalid_automation_runtime_manifest_response";

export class GatewayCliAutomationRuntimeManifestRequestError extends Error {
  override readonly name = "GatewayCliAutomationRuntimeManifestRequestError";

  constructor(
    readonly code: GatewayCliAutomationRuntimeManifestRequestErrorCode,
  ) {
    super(
      code === "automation_runtime_manifest_request_failed"
        ? "Automation runtime manifest request failed."
        : code === "automation_runtime_manifest_response_error"
          ? "Automation runtime manifest endpoint returned an error."
          : code === "automation_runtime_manifest_response_too_large"
            ? "Automation runtime manifest response is too large."
            : "Invalid automation runtime manifest response.",
    );
  }
}

export function buildGatewayCliAutomationRuntimeManifestPath(): "/api/billing/support-tickets?format=runtime-manifest" {
  return "/api/billing/support-tickets?format=runtime-manifest";
}

export async function queryGatewayCliAutomationRuntimeManifest(
  input: GatewayCliAutomationRuntimeManifestRequest,
): Promise<GatewayCliAutomationRuntimeManifestResponse> {
  const config = readGatewayCliConfig(input.environment);
  const requestUrl = new URL(
    buildGatewayCliAutomationRuntimeManifestPath(),
    config.baseUrl,
  ).toString();

  let response: Response;
  try {
    response = await input.fetchImpl(requestUrl, {
      headers: { authorization: `Bearer ${config.apiKey}` },
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new GatewayCliAutomationRuntimeManifestRequestError(
      "automation_runtime_manifest_request_failed",
    );
  }

  if (!response.ok) {
    throw new GatewayCliAutomationRuntimeManifestRequestError(
      "automation_runtime_manifest_response_error",
    );
  }

  const text = await readBoundedResponseText(response);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new GatewayCliAutomationRuntimeManifestRequestError(
      "invalid_automation_runtime_manifest_response",
    );
  }

  try {
    return parseGatewayCliAutomationRuntimeManifestResponse(value);
  } catch {
    throw new GatewayCliAutomationRuntimeManifestRequestError(
      "invalid_automation_runtime_manifest_response",
    );
  }
}

export const fetchGatewayCliAutomationRuntimeManifest =
  queryGatewayCliAutomationRuntimeManifest;
export const runGatewayCliAutomationRuntimeManifest =
  queryGatewayCliAutomationRuntimeManifest;

export function parseGatewayCliAutomationRuntimeManifestResponse(
  input: unknown,
): GatewayCliAutomationRuntimeManifestResponse {
  assertBoundedPlainData(input);
  const envelope = readPlainObject(input);

  if (
    readValue(envelope, "object") !== "automation_runtime_manifest" ||
    readValue(envelope, "automation_id") !== "openrouter" ||
    readValue(envelope, "cadence") !== "FREQ=MINUTELY;INTERVAL=15" ||
    readValue(envelope, "work_mode") !== "full_15_minute_product_slice" ||
    readValue(envelope, "minimum_meaningful_items") !== 50
  ) {
    invalidResponse();
  }

  const verification = readVerification(readValue(envelope, "verification"));
  const nextInput = readNextInput(
    readValue(envelope, "next_heartbeat_input"),
    verification.commands,
  );

  return Object.freeze({
    automation: Object.freeze({
      automation_id: "openrouter" as const,
      cadence: "FREQ=MINUTELY;INTERVAL=15" as const,
      generated_at: readTimestamp(readValue(envelope, "generated_at")),
      minimum_meaningful_items: 50 as const,
      work_mode: "full_15_minute_product_slice" as const,
    }),
    blocker_taxonomy: readBlockerTaxonomy(
      readValue(envelope, "blocker_taxonomy"),
    ),
    next_input: nextInput,
    object: "automation_runtime_manifest" as const,
    verification,
  });
}

function readBlockerTaxonomy(
  input: unknown,
): GatewayCliAutomationRuntimeManifestResponse["blocker_taxonomy"] {
  const items = readArray(input, BLOCKERS.length);
  if (items.length !== BLOCKERS.length) invalidResponse();

  const blockers = items.map((item, index) => {
    const value = readPlainObject(item);
    const blocker = readEnum(readValue(value, "blocker"), BLOCKERS);
    if (
      blocker !== BLOCKERS[index] ||
      readValue(value, "severity") !== "blocking"
    ) {
      invalidResponse();
    }
    return Object.freeze({ blocker, severity: "blocking" as const });
  });
  return Object.freeze(blockers);
}

function readVerification(
  input: unknown,
): GatewayCliAutomationRuntimeManifestResponse["verification"] {
  const value = readPlainObject(input);
  return Object.freeze({
    commands: readVerificationCommands(readValue(value, "commands")),
  });
}

function readVerificationCommands(
  input: unknown,
): readonly VerificationCommand[] {
  const items = readArray(input, VERIFICATION_COMMANDS.length);
  if (items.length !== VERIFICATION_COMMANDS.length) invalidResponse();

  const commands = items.map((item, index) => {
    if (item !== VERIFICATION_COMMANDS[index]) invalidResponse();
    return VERIFICATION_COMMANDS[index];
  });
  return Object.freeze(commands);
}

function readNextInput(
  input: unknown,
  verificationCommands: readonly VerificationCommand[],
): GatewayCliAutomationRuntimeManifestResponse["next_input"] {
  const value = readPlainObject(input);
  const nextVerificationCommands = readVerificationCommands(
    readValue(value, "verification_commands"),
  );
  if (
    nextVerificationCommands.some(
      (command, index) => command !== verificationCommands[index],
    )
  ) {
    invalidResponse();
  }

  return Object.freeze({
    next_api: readNextApi(readValue(value, "next_api")),
    next_entrypoint_url: readLiteral(
      readValue(value, "next_entrypoint_url"),
      "/support",
    ),
    priority_queue: readPriorityQueue(readValue(value, "priority_queue")),
    verification_commands: nextVerificationCommands,
  });
}

function readPriorityQueue(input: unknown): readonly string[] {
  const items = readArray(input, MAX_PRIORITY_ITEMS);
  const result = items.map((item) => {
    if (typeof item !== "string" || !PRIORITY_ITEM_PATTERN.test(item)) {
      invalidResponse();
    }
    return item;
  });
  return Object.freeze(result);
}

function readNextApi(input: unknown): string {
  if (
    typeof input !== "string" ||
    input.length > 1_024 ||
    !input.startsWith("/")
  ) {
    invalidResponse();
  }

  let url: URL;
  try {
    url = new URL(input, "https://gateway.invalid");
  } catch {
    return invalidResponse();
  }
  if (
    url.origin !== "https://gateway.invalid" ||
    url.pathname !== "/api/billing/support-tickets" ||
    url.hash !== "" ||
    url.searchParams.get("format") !== "next-input"
  ) {
    invalidResponse();
  }

  const allowedParameters: Readonly<
    Record<string, readonly string[] | RegExp>
  > = {
    category: ["all", "paid_usage", "receipt", "api_key_risk"],
    format: ["next-input"],
    production_launch_status: [
      "all",
      "ready_for_launch",
      "not_ready_for_launch",
      "not_applicable",
    ],
    receipt_item_status: ["all", "pending", "completed", "blocked", "failed"],
    redaction_status: ["all", "redacted", "clean"],
    retry_action: [
      "all",
      "refresh_session",
      "retry_create_key",
      "check_readiness",
    ],
    retry_allowed: ["all", "true", "false"],
    severity: ["all", "info", "warning"],
    support_action: /^[a-z0-9][a-z0-9_:-]{0,95}$/,
    work_item_status: ["all", "ready", "blocked", "done"],
  };
  const seen = new Set<string>();
  for (const [key, value] of url.searchParams) {
    const allowed = allowedParameters[key];
    if (
      !allowed ||
      seen.has(key) ||
      (allowed instanceof RegExp
        ? !allowed.test(value)
        : !allowed.includes(value))
    ) {
      invalidResponse();
    }
    seen.add(key);
  }
  return input;
}

function readTimestamp(input: unknown): string {
  if (
    typeof input !== "string" ||
    input.length > 32 ||
    !ISO_TIMESTAMP_PATTERN.test(input) ||
    new Date(input).toISOString() !== input
  ) {
    invalidResponse();
  }
  return input;
}

function readEnum<const T extends readonly string[]>(
  input: unknown,
  values: T,
): T[number] {
  if (typeof input !== "string" || !values.includes(input as T[number])) {
    invalidResponse();
  }
  return input as T[number];
}

function readLiteral<const T extends string>(input: unknown, value: T): T {
  if (input !== value) invalidResponse();
  return value;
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
    if (
      value === null ||
      typeof value === "boolean" ||
      (typeof value === "number" && Number.isFinite(value))
    ) {
      continue;
    }
    if (typeof value !== "object" || nodeUtilTypes.isProxy(value)) {
      invalidResponse();
    }

    const descriptors = Array.isArray(value)
      ? readArrayDescriptors(value)
      : readPlainObject(value);
    const keys = Object.keys(descriptors);
    if (keys.length > MAX_OBJECT_KEYS) invalidResponse();
    for (const key of keys) {
      if (key === "length") continue;
      pending.push({
        depth: current.depth + 1,
        value: readValue(descriptors, key),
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
  try {
    const prototype = Object.getPrototypeOf(input);
    if (prototype !== Object.prototype && prototype !== null) invalidResponse();
    return readDataDescriptors(input);
  } catch {
    return invalidResponse();
  }
}

function readArray(input: unknown, maximumLength: number): unknown[] {
  if (
    !Array.isArray(input) ||
    nodeUtilTypes.isProxy(input) ||
    input.length > maximumLength
  ) {
    invalidResponse();
  }
  const descriptors = readArrayDescriptors(input);
  const result: unknown[] = [];
  for (let index = 0; index < input.length; index += 1) {
    result.push(readValue(descriptors, String(index)));
  }
  return result;
}

function readArrayDescriptors(input: unknown[]): PropertyDescriptorMap {
  try {
    if (Object.getPrototypeOf(input) !== Array.prototype) invalidResponse();
    const descriptors = readDataDescriptors(input);
    const length = readValue(descriptors, "length");
    if (
      typeof length !== "number" ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > MAX_ARRAY_LENGTH ||
      Object.keys(descriptors).length !== length + 1
    ) {
      invalidResponse();
    }
    return descriptors;
  } catch {
    return invalidResponse();
  }
}

function readDataDescriptors(input: object): PropertyDescriptorMap {
  const descriptors: PropertyDescriptorMap = {};
  for (const key of Reflect.ownKeys(input)) {
    if (typeof key !== "string") invalidResponse();
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
    if (!descriptor || "get" in descriptor || "set" in descriptor) {
      invalidResponse();
    }
    Object.defineProperty(descriptors, key, {
      configurable: true,
      enumerable: true,
      value: descriptor,
      writable: true,
    });
  }
  return descriptors;
}

function readValue(descriptors: PropertyDescriptorMap, key: string): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) invalidResponse();
  return descriptor.value;
}

async function readBoundedResponseText(response: Response): Promise<string> {
  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null) {
    const length = Number(declaredLength);
    if (Number.isFinite(length) && length > MAX_RESPONSE_BYTES) {
      throw new GatewayCliAutomationRuntimeManifestRequestError(
        "automation_runtime_manifest_response_too_large",
      );
    }
  }
  if (response.body === null) return "";

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let output = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new GatewayCliAutomationRuntimeManifestRequestError(
          "automation_runtime_manifest_response_too_large",
        );
      }
      output += decoder.decode(chunk.value, { stream: true });
    }
    output += decoder.decode();
    return output;
  } catch (error) {
    if (error instanceof GatewayCliAutomationRuntimeManifestRequestError) {
      throw error;
    }
    throw new GatewayCliAutomationRuntimeManifestRequestError(
      "automation_runtime_manifest_request_failed",
    );
  } finally {
    reader.releaseLock();
  }
}

function invalidResponse(): never {
  throw new TypeError("Invalid automation runtime manifest response");
}

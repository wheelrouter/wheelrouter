import { types as nodeUtilTypes } from "node:util";

export const GATEWAY_CLI_AUTOMATION_NEXT_INPUT_PATH =
  "/api/billing/support-tickets?format=next-input" as const;

const EXPECTED_CONTENT_TYPE =
  "application/vnd.ai-gateway.automation-next-input+json";
const MAX_API_KEY_LENGTH = 4_096;
const MAX_ARRAY_LENGTH = 256;
const MAX_BODY_BYTES = 1024 * 1024;
const MAX_DEPTH = 16;
const MAX_OBJECT_PROPERTIES = 256;
const MAX_STRING_LENGTH = 16_384;
const MAX_VISITED_VALUES = 25_000;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;
const ISO_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const AUTOMATION_ID = "openrouter";
const AUTOMATION_CADENCE = "FREQ=MINUTELY;INTERVAL=15";
const AUTOMATION_WORK_MODE = "full_15_minute_product_slice";
const MINIMUM_MEANINGFUL_ITEMS = 50;

const ENVELOPE_KEYS = [
  "object",
  "automation_id",
  "cadence",
  "generated_at",
  "account_user_id",
  "minimum_meaningful_items",
  "work_mode",
  "commercial_feature_focus",
  "priority_queue",
  "next_action",
  "next_full_slice",
  "next_entrypoint_href",
  "entrypoints",
  "work_item_summary",
  "required_work_items",
  "ready_work_items",
  "blocked_work_items",
  "task_queue",
  "verification",
  "risks",
  "next_candidate_slices",
  "structured_handoff",
] as const;

export const GATEWAY_CLI_AUTOMATION_NEXT_INPUT_ENTRYPOINT_IDENTIFIERS =
  Object.freeze([
    "manifest",
    "warning_manifest",
    "runbook",
    "runtime_manifest",
    "runtime_blockers",
    "runtime_blockers_markdown",
    "runtime_blockers_csv",
    "runtime_remediation_plan",
    "runtime_remediation_plan_markdown",
    "runtime_remediation_plan_csv",
    "work_order",
    "next_input",
    "next_input_markdown",
    "next_input_csv",
    "operator_checklist",
    "operator_checklist_ready",
    "operator_checklist_blocked",
    "operator_checklist_markdown",
    "operator_checklist_jsonl",
    "operator_checklist_csv",
    "operator_dispatch",
    "operator_dispatch_markdown",
    "operator_dispatch_jsonl",
    "operator_dispatch_csv",
    "operator_dispatch_report",
    "operator_dispatch_report_markdown",
    "operator_dispatch_report_csv",
    "operator_brief",
    "operator_brief_markdown",
    "operator_brief_csv",
    "operator_ready_pack",
    "operator_ready_pack_markdown",
    "operator_ready_pack_csv",
    "csv",
    "ticket",
    "investigation",
    "support_page",
  ] as const);

const ENTRYPOINT_KEYS =
  GATEWAY_CLI_AUTOMATION_NEXT_INPUT_ENTRYPOINT_IDENTIFIERS.map(
    (identifier) => `${identifier}_href`,
  );

const WORK_ITEM_KEYS = [
  "rank",
  "status",
  "status_reason",
  "category",
  "item",
  "evidence_href",
  "expected_output",
  "operator_action",
  "owner_hint",
  "verification_command",
  "required",
  "can_execute_now",
] as const;

export type GatewayCliAutomationNextInput = Readonly<{
  entrypoint_identifiers: typeof GATEWAY_CLI_AUTOMATION_NEXT_INPUT_ENTRYPOINT_IDENTIFIERS;
  object: "billing_support_automation_next_input.summary";
  queue_counts: Readonly<{
    blocked_items: number;
    done_items: number;
    priority_queues: number;
    ready_items: number;
    required_work_items: number;
    task_queues: number;
    total_items: number;
  }>;
  scheduling: Readonly<{
    automation_id: "openrouter";
    cadence: "FREQ=MINUTELY;INTERVAL=15";
    generated_at: string;
    minimum_meaningful_items: 50;
    work_mode: "full_15_minute_product_slice";
  }>;
}>;

export type GatewayCliAutomationNextInputClientInput = Readonly<{
  apiKey: string;
  baseUrl: string;
  fetchImpl: typeof fetch;
  signal?: AbortSignal;
}>;

export type GatewayCliAutomationNextInputErrorCode =
  | "gateway_response_error"
  | "invalid_client_config"
  | "invalid_gateway_response"
  | "request_failed"
  | "response_too_large";

export class GatewayCliAutomationNextInputError extends Error {
  override readonly name = "GatewayCliAutomationNextInputError";

  constructor(readonly code: GatewayCliAutomationNextInputErrorCode) {
    super(
      {
        gateway_response_error:
          "Automation next-input endpoint returned an error.",
        invalid_client_config:
          "Invalid automation next-input client configuration.",
        invalid_gateway_response: "Invalid automation next-input response.",
        request_failed: "Automation next-input request failed.",
        response_too_large: "Automation next-input response is too large.",
      }[code],
    );
  }
}

export function buildGatewayCliAutomationNextInputPath(): typeof GATEWAY_CLI_AUTOMATION_NEXT_INPUT_PATH {
  return GATEWAY_CLI_AUTOMATION_NEXT_INPUT_PATH;
}

export function buildGatewayCliAutomationNextInputUrl(baseUrl: string): string {
  const url = readBaseUrl(baseUrl);
  url.pathname = "/api/billing/support-tickets";
  url.search = "format=next-input";
  url.hash = "";
  return url.toString();
}

export async function fetchGatewayCliAutomationNextInput(
  input: GatewayCliAutomationNextInputClientInput,
): Promise<GatewayCliAutomationNextInput> {
  const apiKey = readApiKey(input.apiKey);
  if (typeof input.fetchImpl !== "function") invalidConfig();
  const url = buildGatewayCliAutomationNextInputUrl(input.baseUrl);

  let response: Response;
  try {
    response = await input.fetchImpl(url, {
      cache: "no-store",
      credentials: "omit",
      headers: {
        accept: EXPECTED_CONTENT_TYPE,
        authorization: `Bearer ${apiKey}`,
      },
      method: "GET",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: input.signal,
    });
  } catch {
    throw new GatewayCliAutomationNextInputError("request_failed");
  }

  if (!response.ok) {
    throw new GatewayCliAutomationNextInputError("gateway_response_error");
  }
  const contentType = response.headers
    .get("content-type")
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
  return parseGatewayCliAutomationNextInputResponse(payload);
}

export const queryGatewayCliAutomationNextInput =
  fetchGatewayCliAutomationNextInput;

export async function runGatewayCliAutomationNextInput(
  input: GatewayCliAutomationNextInputClientInput,
): Promise<string> {
  return formatGatewayCliAutomationNextInput(
    await fetchGatewayCliAutomationNextInput(input),
  );
}

export function parseGatewayCliAutomationNextInputResponse(
  input: unknown,
): GatewayCliAutomationNextInput {
  try {
    assertBoundedPlainData(input);
    const envelope = readPlainObject(input);
    assertExactKeys(envelope, ENVELOPE_KEYS);
    if (
      readValue(envelope, "object") !==
        "billing_support_automation_next_input" ||
      readValue(envelope, "automation_id") !== AUTOMATION_ID ||
      readValue(envelope, "cadence") !== AUTOMATION_CADENCE ||
      readValue(envelope, "work_mode") !== AUTOMATION_WORK_MODE ||
      readValue(envelope, "minimum_meaningful_items") !==
        MINIMUM_MEANINGFUL_ITEMS ||
      readValue(envelope, "commercial_feature_focus") !==
        "api_key_risk_support_closeout_replay_audit_ticket_export"
    ) {
      invalidResponse();
    }

    readText(readValue(envelope, "account_user_id"));
    readText(readValue(envelope, "next_action"));
    readText(readValue(envelope, "next_full_slice"));
    readSafeRelativeHref(readValue(envelope, "next_entrypoint_href"));
    readText(readValue(envelope, "structured_handoff"));

    const entrypoints = readPlainObject(readValue(envelope, "entrypoints"));
    assertExactKeys(entrypoints, ENTRYPOINT_KEYS);
    for (const key of ENTRYPOINT_KEYS) {
      readSafeRelativeHref(readValue(entrypoints, key));
    }

    const summary = readPlainObject(readValue(envelope, "work_item_summary"));
    assertExactKeys(summary, [
      "total_items",
      "ready_items",
      "blocked_items",
      "done_items",
      "minimum_meaningful_items",
    ]);
    const totalItems = readCount(readValue(summary, "total_items"));
    const readyItems = readCount(readValue(summary, "ready_items"));
    const blockedItems = readCount(readValue(summary, "blocked_items"));
    const doneItems = readCount(readValue(summary, "done_items"));
    if (
      readValue(summary, "minimum_meaningful_items") !==
        MINIMUM_MEANINGFUL_ITEMS ||
      totalItems < MINIMUM_MEANINGFUL_ITEMS ||
      readyItems + blockedItems + doneItems !== totalItems
    ) {
      invalidResponse();
    }

    const requiredWorkItems = readArray(
      readValue(envelope, "required_work_items"),
      MAX_ARRAY_LENGTH,
    );
    for (const item of requiredWorkItems) readText(item);
    if (requiredWorkItems.length !== totalItems) invalidResponse();

    const readyWorkItems = readWorkItems(
      readValue(envelope, "ready_work_items"),
      "ready",
      true,
    );
    const blockedWorkItems = readWorkItems(
      readValue(envelope, "blocked_work_items"),
      "blocked",
      false,
    );
    const workItemRanks = new Set([...readyWorkItems, ...blockedWorkItems]);
    if (
      readyWorkItems.length !== readyItems ||
      blockedWorkItems.length !== blockedItems ||
      workItemRanks.size !== readyItems + blockedItems ||
      [...workItemRanks].some((rank) => rank > totalItems)
    ) {
      invalidResponse();
    }

    const taskQueues = readRankedArray(readValue(envelope, "task_queue"));
    const priorityQueue = readValue(envelope, "priority_queue");
    const priorityQueues = priorityQueue === null ? 0 : 1;
    if (priorityQueue !== null) readPlainObject(priorityQueue);
    if ((taskQueues.length === 0) !== (priorityQueues === 0)) invalidResponse();

    readStringArray(readValue(envelope, "risks"));
    readArray(readValue(envelope, "next_candidate_slices"), MAX_ARRAY_LENGTH);
    const verification = readPlainObject(readValue(envelope, "verification"));
    assertExactKeys(verification, ["commands", "expected_signal"]);
    readStringArray(readValue(verification, "commands"));
    readText(readValue(verification, "expected_signal"));

    return Object.freeze({
      entrypoint_identifiers:
        GATEWAY_CLI_AUTOMATION_NEXT_INPUT_ENTRYPOINT_IDENTIFIERS,
      object: "billing_support_automation_next_input.summary" as const,
      queue_counts: Object.freeze({
        blocked_items: blockedItems,
        done_items: doneItems,
        priority_queues: priorityQueues,
        ready_items: readyItems,
        required_work_items: requiredWorkItems.length,
        task_queues: taskQueues.length,
        total_items: totalItems,
      }),
      scheduling: Object.freeze({
        automation_id: AUTOMATION_ID,
        cadence: AUTOMATION_CADENCE,
        generated_at: readTimestamp(readValue(envelope, "generated_at")),
        minimum_meaningful_items: MINIMUM_MEANINGFUL_ITEMS,
        work_mode: AUTOMATION_WORK_MODE,
      }),
    });
  } catch (error) {
    if (error instanceof GatewayCliAutomationNextInputError) throw error;
    return invalidResponse();
  }
}

export function formatGatewayCliAutomationNextInput(input: unknown): string {
  const projected = readProjectedNextInput(input);
  return [
    "Automation next input",
    `Generated: ${projected.scheduling.generated_at}`,
    `Cadence: ${projected.scheduling.cadence}`,
    `Work items: ${projected.queue_counts.total_items} total, ${projected.queue_counts.ready_items} ready, ${projected.queue_counts.blocked_items} blocked, ${projected.queue_counts.done_items} done`,
    `Queues: ${projected.queue_counts.priority_queues} priority, ${projected.queue_counts.task_queues} task`,
    `Entrypoints: ${projected.entrypoint_identifiers.length}`,
  ].join("\n");
}

function readWorkItems(
  input: unknown,
  expectedStatus: "ready" | "blocked",
  expectedExecutable: boolean,
): readonly number[] {
  const items = readArray(input, MAX_ARRAY_LENGTH);
  const ranks = new Set<number>();
  for (const item of items) {
    const value = readPlainObject(item);
    assertExactKeys(value, WORK_ITEM_KEYS);
    const rank = readPositiveCount(readValue(value, "rank"));
    if (ranks.has(rank)) invalidResponse();
    ranks.add(rank);
    if (
      readValue(value, "status") !== expectedStatus ||
      readValue(value, "can_execute_now") !== expectedExecutable ||
      typeof readValue(value, "required") !== "boolean"
    ) {
      invalidResponse();
    }
    readText(readValue(value, "status_reason"));
    readText(readValue(value, "category"));
    readText(readValue(value, "item"));
    readSafeRelativeHref(readValue(value, "evidence_href"));
    readText(readValue(value, "expected_output"));
    readText(readValue(value, "operator_action"));
    readText(readValue(value, "owner_hint"));
    readText(readValue(value, "verification_command"));
  }
  return Object.freeze([...ranks]);
}

function readRankedArray(input: unknown): readonly unknown[] {
  const items = readArray(input, MINIMUM_MEANINGFUL_ITEMS);
  for (let index = 0; index < items.length; index += 1) {
    const value = readPlainObject(items[index]);
    if (readValue(value, "rank") !== index + 1) invalidResponse();
  }
  return items;
}

function readStringArray(input: unknown): readonly unknown[] {
  const items = readArray(input, MAX_ARRAY_LENGTH);
  for (const item of items) readText(item);
  return items;
}

function readProjectedNextInput(input: unknown): GatewayCliAutomationNextInput {
  if (
    typeof input !== "object" ||
    input === null ||
    nodeUtilTypes.isProxy(input) ||
    !Object.isFrozen(input)
  ) {
    invalidResponse();
  }
  const value = readPlainObject(input);
  assertExactKeys(value, [
    "entrypoint_identifiers",
    "object",
    "queue_counts",
    "scheduling",
  ]);
  const entrypoints = readValue(value, "entrypoint_identifiers");
  const countsValue = readValue(value, "queue_counts");
  const schedulingValue = readValue(value, "scheduling");
  if (
    readValue(value, "object") !==
      "billing_support_automation_next_input.summary" ||
    entrypoints !== GATEWAY_CLI_AUTOMATION_NEXT_INPUT_ENTRYPOINT_IDENTIFIERS ||
    typeof countsValue !== "object" ||
    countsValue === null ||
    !Object.isFrozen(countsValue) ||
    typeof schedulingValue !== "object" ||
    schedulingValue === null ||
    !Object.isFrozen(schedulingValue)
  ) {
    invalidResponse();
  }
  const counts = readPlainObject(countsValue);
  assertExactKeys(counts, [
    "blocked_items",
    "done_items",
    "priority_queues",
    "ready_items",
    "required_work_items",
    "task_queues",
    "total_items",
  ]);
  const blockedItems = readCount(readValue(counts, "blocked_items"));
  const doneItems = readCount(readValue(counts, "done_items"));
  const priorityQueues = readCount(readValue(counts, "priority_queues"));
  const readyItems = readCount(readValue(counts, "ready_items"));
  const requiredWorkItems = readCount(readValue(counts, "required_work_items"));
  const taskQueues = readCount(readValue(counts, "task_queues"));
  const totalItems = readCount(readValue(counts, "total_items"));
  if (
    priorityQueues > 1 ||
    totalItems < MINIMUM_MEANINGFUL_ITEMS ||
    requiredWorkItems !== totalItems ||
    blockedItems + doneItems + readyItems !== totalItems ||
    (taskQueues === 0) !== (priorityQueues === 0)
  ) {
    invalidResponse();
  }

  const scheduling = readPlainObject(schedulingValue);
  assertExactKeys(scheduling, [
    "automation_id",
    "cadence",
    "generated_at",
    "minimum_meaningful_items",
    "work_mode",
  ]);
  if (
    readValue(scheduling, "automation_id") !== AUTOMATION_ID ||
    readValue(scheduling, "cadence") !== AUTOMATION_CADENCE ||
    readValue(scheduling, "minimum_meaningful_items") !==
      MINIMUM_MEANINGFUL_ITEMS ||
    readValue(scheduling, "work_mode") !== AUTOMATION_WORK_MODE
  ) {
    invalidResponse();
  }
  readTimestamp(readValue(scheduling, "generated_at"));
  return input as GatewayCliAutomationNextInput;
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

function assertExactKeys(
  descriptors: PropertyDescriptorMap,
  expectedKeys: readonly string[],
): void {
  const keys = Object.keys(descriptors);
  if (
    keys.length !== expectedKeys.length ||
    expectedKeys.some((key) => !Object.hasOwn(descriptors, key))
  ) {
    invalidResponse();
  }
}

function readValue(descriptors: PropertyDescriptorMap, key: string): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) invalidResponse();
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

function readSafeRelativeHref(value: unknown): string {
  const href = readText(value);
  if (!href.startsWith("/") && !href.startsWith(".")) invalidResponse();
  if (/([?&])(token|key|secret|user_id|account_user_id)=/i.test(href)) {
    invalidResponse();
  }
  return href;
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
  return (
    octets.length === 4 &&
    octets[0] === "127" &&
    octets.every((octet) => /^\d{1,3}$/.test(octet) && Number(octet) <= 255)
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
    throw new GatewayCliAutomationNextInputError("response_too_large");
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
        throw new GatewayCliAutomationNextInputError("response_too_large");
      }
      output += decoder.decode(chunk.value, { stream: true });
    }
    output += decoder.decode();
    return output;
  } catch (error) {
    if (error instanceof GatewayCliAutomationNextInputError) throw error;
    throw new GatewayCliAutomationNextInputError("request_failed");
  } finally {
    reader.releaseLock();
  }
}

function invalidConfig(): never {
  throw new GatewayCliAutomationNextInputError("invalid_client_config");
}

function invalidResponse(): never {
  throw new GatewayCliAutomationNextInputError("invalid_gateway_response");
}

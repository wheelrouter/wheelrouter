import { types as nodeUtilTypes } from "node:util";

export const GATEWAY_CLI_AUTOMATION_WORK_ORDER_PATH =
  "/api/billing/support-tickets?format=work-order" as const;

const RESPONSE_MEDIA_TYPE =
  "application/vnd.ai-gateway.automation-work-order+json";
const MAX_RESPONSE_BYTES = 512 * 1024;
const MAX_API_KEY_LENGTH = 4_096;
const MAX_ARRAY_LENGTH = 512;
const MAX_OBJECT_KEYS = 128;
const MAX_STRING_LENGTH = 4_096;
const MAX_DEPTH = 12;
const MAX_VISITED_VALUES = 20_000;
const ISO_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

const WORK_ITEM_CATEGORIES = [
  "diagnosis",
  "product_behavior",
  "api_contract",
  "automation_manifest",
  "support_export",
  "openapi",
  "source_contract",
  "smoke",
  "typescript",
  "handoff",
] as const;
const WORK_ITEM_STATUSES = ["ready", "blocked", "done"] as const;
const BLOCKERS = [
  "local_dev_server_unavailable",
  "database_unavailable",
  "vite_rolldown_native_binding_failure",
] as const;
const VERIFICATION_COMMANDS = [
  "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
  "./node_modules/.bin/tsx scripts/check-public-discovery-contract.ts",
  "git diff --check -- src/routes/api/billing/support-tickets.ts src/lib/openapi-contract.server.ts scripts/check-openapi-contract.ts src/routes/support.tsx src/lib/i18n.tsx scripts/check-public-discovery-contract.ts",
  './node_modules/.bin/tsc --noEmit --pretty false 2>&1 | rg "(src/routes/api/billing/support-tickets\\.ts|src/lib/openapi-contract\\.server\\.ts|scripts/check-openapi-contract\\.ts|src/routes/support\\.tsx|src/lib/i18n\\.tsx|scripts/check-public-discovery-contract\\.ts)"',
] as const;
const WORK_ITEM_VERIFICATION_COMMANDS = [
  ...VERIFICATION_COMMANDS,
  "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
  "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts",
  "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
  './node_modules/.bin/tsc --noEmit --pretty false 2>&1 | rg "(support-tickets|operator-checklist|work_item_status)"',
] as const;

type WorkItemStatus = (typeof WORK_ITEM_STATUSES)[number];
type AutomationBlocker = (typeof BLOCKERS)[number];

export type GatewayCliAutomationWorkOrder = Readonly<{
  blockerTaxonomy: readonly Readonly<{
    blocker: AutomationBlocker;
    severity: "blocking";
  }>[];
  counts: Readonly<{
    actualItems: number;
    minimumItems: number;
    recentEvents: number;
    requiredItems: number;
    taskQueueItems: number;
  }>;
  generatedAt: string;
  object: "billing_support_automation_work_order.summary";
  statusCounts: Readonly<Record<WorkItemStatus, number>>;
  verification: Readonly<{
    commandCount: number;
    uniqueWorkItemCommandCount: number;
    workItemCommandCount: number;
  }>;
}>;

export type GatewayCliAutomationWorkOrderClientInput = Readonly<{
  apiKey: string;
  baseUrl: string;
  fetchImpl: typeof fetch;
  signal?: AbortSignal;
}>;

export type GatewayCliAutomationWorkOrderErrorCode =
  | "gateway_response_error"
  | "invalid_client_config"
  | "invalid_gateway_response"
  | "request_failed"
  | "response_too_large";

export class GatewayCliAutomationWorkOrderError extends Error {
  override readonly name = "GatewayCliAutomationWorkOrderError";

  constructor(readonly code: GatewayCliAutomationWorkOrderErrorCode) {
    super(
      {
        gateway_response_error:
          "Automation work order endpoint returned an error.",
        invalid_client_config:
          "Invalid automation work order client configuration.",
        invalid_gateway_response: "Invalid automation work order response.",
        request_failed: "Automation work order request failed.",
        response_too_large: "Automation work order response is too large.",
      }[code],
    );
  }
}

const validatedSummaries = new WeakSet<object>();

export function buildGatewayCliAutomationWorkOrderPath(): typeof GATEWAY_CLI_AUTOMATION_WORK_ORDER_PATH {
  return GATEWAY_CLI_AUTOMATION_WORK_ORDER_PATH;
}

export function buildGatewayCliAutomationWorkOrderUrl(baseUrl: string): string {
  const url = readBaseUrl(baseUrl);
  url.pathname = "/api/billing/support-tickets";
  url.search = "format=work-order";
  url.hash = "";
  return url.toString();
}

export async function fetchGatewayCliAutomationWorkOrder(
  input: GatewayCliAutomationWorkOrderClientInput,
): Promise<GatewayCliAutomationWorkOrder> {
  const apiKey = readApiKey(input.apiKey);
  if (typeof input.fetchImpl !== "function") invalidConfig();
  const url = buildGatewayCliAutomationWorkOrderUrl(input.baseUrl);

  let response: Response;
  try {
    response = await input.fetchImpl(url, {
      cache: "no-store",
      credentials: "omit",
      headers: {
        accept: RESPONSE_MEDIA_TYPE,
        authorization: `Bearer ${apiKey}`,
      },
      method: "GET",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: input.signal,
    });
  } catch {
    throw new GatewayCliAutomationWorkOrderError("request_failed");
  }

  if (!response.ok) {
    throw new GatewayCliAutomationWorkOrderError("gateway_response_error");
  }
  if (
    readMediaType(response.headers.get("content-type")) !== RESPONSE_MEDIA_TYPE
  ) {
    invalidResponse();
  }

  const text = await readBoundedResponseText(response);
  let payload: unknown;
  try {
    payload = JSON.parse(text) as unknown;
  } catch {
    return invalidResponse();
  }
  return parseGatewayCliAutomationWorkOrderResponse(payload);
}

export const queryGatewayCliAutomationWorkOrder =
  fetchGatewayCliAutomationWorkOrder;
export const runGatewayCliAutomationWorkOrder =
  fetchGatewayCliAutomationWorkOrder;

export function parseGatewayCliAutomationWorkOrderResponse(
  input: unknown,
): GatewayCliAutomationWorkOrder {
  try {
    assertBoundedPlainData(input);
    const envelope = readObject(input, [
      "object",
      "automation_id",
      "cadence",
      "generated_at",
      "account_user_id",
      "auth_type",
      "work_mode",
      "minimum_meaningful_items",
      "filters",
      "primary_objective",
      "entrypoints",
      "work_items",
      "task_queue",
      "recent_events",
      "blocker_taxonomy",
      "verification",
      "acceptance_report",
      "next_heartbeat_input",
    ]);
    if (
      read(envelope, "object") !== "billing_support_automation_work_order" ||
      read(envelope, "automation_id") !== "openrouter" ||
      read(envelope, "cadence") !== "FREQ=MINUTELY;INTERVAL=15" ||
      read(envelope, "work_mode") !== "full_15_minute_product_slice"
    ) {
      invalidResponse();
    }

    readNonEmptyString(read(envelope, "account_user_id"));
    readNonEmptyString(read(envelope, "auth_type"));
    readNonEmptyString(read(envelope, "primary_objective"));
    readDefaultFilters(read(envelope, "filters"));
    readEntrypoints(read(envelope, "entrypoints"));

    const generatedAt = readTimestamp(read(envelope, "generated_at"));
    const minimumItems = readInteger(
      read(envelope, "minimum_meaningful_items"),
      50,
      MAX_ARRAY_LENGTH,
    );
    const workItems = readWorkItems(read(envelope, "work_items"));
    const acceptance = readAcceptanceReport(
      read(envelope, "acceptance_report"),
    );
    if (
      minimumItems !== acceptance.minimumItems ||
      acceptance.actualItems !== workItems.length ||
      workItems.length < minimumItems
    ) {
      invalidResponse();
    }

    const blockers = readBlockerTaxonomy(read(envelope, "blocker_taxonomy"));
    const commandCount = readVerification(read(envelope, "verification"));
    readNextHeartbeat(read(envelope, "next_heartbeat_input"), commandCount);
    const taskQueueItems = readArray(read(envelope, "task_queue")).length;
    const recentEvents = readArray(read(envelope, "recent_events")).length;
    const statusCounts = Object.freeze({
      blocked: workItems.filter((item) => item.status === "blocked").length,
      done: workItems.filter((item) => item.status === "done").length,
      ready: workItems.filter((item) => item.status === "ready").length,
    });
    const uniqueCommands = new Set(workItems.map((item) => item.command));

    const result = Object.freeze({
      blockerTaxonomy: blockers,
      counts: Object.freeze({
        actualItems: workItems.length,
        minimumItems,
        recentEvents,
        requiredItems: workItems.filter((item) => item.required).length,
        taskQueueItems,
      }),
      generatedAt,
      object: "billing_support_automation_work_order.summary" as const,
      statusCounts,
      verification: Object.freeze({
        commandCount,
        uniqueWorkItemCommandCount: uniqueCommands.size,
        workItemCommandCount: workItems.length,
      }),
    });
    validatedSummaries.add(result);
    return result;
  } catch (error) {
    if (error instanceof GatewayCliAutomationWorkOrderError) throw error;
    return invalidResponse();
  }
}

export function formatGatewayCliAutomationWorkOrder(
  value: GatewayCliAutomationWorkOrder,
): string {
  const summary = parseProjectedSummary(value);
  return [
    "Automation work order",
    `Generated: ${summary.generatedAt}`,
    `Items: ${summary.counts.actualItems} (${summary.statusCounts.ready} ready, ${summary.statusCounts.blocked} blocked, ${summary.statusCounts.done} done)`,
    `Required: ${summary.counts.requiredItems}`,
    `Queue entries: ${summary.counts.taskQueueItems}`,
    `Recent events: ${summary.counts.recentEvents}`,
    `Blocker types: ${summary.blockerTaxonomy.length}`,
    `Verification: ${summary.verification.commandCount} commands, ${summary.verification.uniqueWorkItemCommandCount} work-item command types`,
  ].join("\n");
}

type ParsedWorkItem = Readonly<{
  command: (typeof WORK_ITEM_VERIFICATION_COMMANDS)[number];
  required: boolean;
  status: WorkItemStatus;
}>;

function readWorkItems(input: unknown): readonly ParsedWorkItem[] {
  const values = readArray(input);
  if (values.length < 50) invalidResponse();
  const items = values.map((candidate, index) => {
    const item = readObject(candidate, [
      "rank",
      "category",
      "item",
      "evidence_href",
      "expected_output",
      "status",
      "status_reason",
      "operator_action",
      "owner_hint",
      "verification_command",
      "required",
    ]);
    if (readInteger(read(item, "rank"), 1, MAX_ARRAY_LENGTH) !== index + 1) {
      invalidResponse();
    }
    readEnum(read(item, "category"), WORK_ITEM_CATEGORIES);
    readNonEmptyString(read(item, "item"));
    readNullableString(read(item, "evidence_href"));
    readNonEmptyString(read(item, "expected_output"));
    readNonEmptyString(read(item, "status_reason"));
    readNonEmptyString(read(item, "operator_action"));
    readNonEmptyString(read(item, "owner_hint"));
    return Object.freeze({
      command: readEnum(
        read(item, "verification_command"),
        WORK_ITEM_VERIFICATION_COMMANDS,
      ),
      required: readBoolean(read(item, "required")),
      status: readEnum(read(item, "status"), WORK_ITEM_STATUSES),
    });
  });
  return Object.freeze(items);
}

function readDefaultFilters(input: unknown): void {
  const filters = readObject(input, ["category", "severity", "support_action"]);
  if (
    read(filters, "category") !== "all" ||
    read(filters, "severity") !== "all" ||
    read(filters, "support_action") !== "all"
  ) {
    invalidResponse();
  }
}

function readBlockerTaxonomy(
  input: unknown,
): GatewayCliAutomationWorkOrder["blockerTaxonomy"] {
  const values = readArray(input);
  if (values.length !== BLOCKERS.length) invalidResponse();
  return Object.freeze(
    values.map((candidate, index) => {
      const item = readObject(candidate, [
        "blocker",
        "detection",
        "next_action",
        "severity",
      ]);
      const blocker = readEnum(read(item, "blocker"), BLOCKERS);
      if (
        blocker !== BLOCKERS[index] ||
        read(item, "severity") !== "blocking"
      ) {
        invalidResponse();
      }
      readNonEmptyString(read(item, "detection"));
      readNonEmptyString(read(item, "next_action"));
      return Object.freeze({ blocker, severity: "blocking" as const });
    }),
  );
}

function readVerification(input: unknown): number {
  const value = readObject(input, ["commands", "expected_signal"]);
  const commands = readArray(read(value, "commands"));
  if (
    commands.length !== VERIFICATION_COMMANDS.length ||
    commands.some((command, index) => command !== VERIFICATION_COMMANDS[index])
  ) {
    invalidResponse();
  }
  readNonEmptyString(read(value, "expected_signal"));
  return commands.length;
}

function readAcceptanceReport(input: unknown) {
  const value = readObject(input, [
    "minimum_items",
    "actual_items",
    "rejects_padding",
    "expected_closeout",
  ]);
  readNonEmptyString(read(value, "rejects_padding"));
  readNonEmptyString(read(value, "expected_closeout"));
  return Object.freeze({
    actualItems: readInteger(read(value, "actual_items"), 50, MAX_ARRAY_LENGTH),
    minimumItems: readInteger(
      read(value, "minimum_items"),
      50,
      MAX_ARRAY_LENGTH,
    ),
  });
}

function readNextHeartbeat(input: unknown, commandCount: number): void {
  const value = readObject(input, [
    "priority_queue",
    "next_entrypoint_url",
    "next_api",
    "verification_commands",
    "current_risks",
    "next_full_slice",
  ]);
  readStringArray(read(value, "priority_queue"));
  if (read(value, "next_entrypoint_url") !== "/support") invalidResponse();
  readNonEmptyString(read(value, "next_api"));
  const commands = readArray(read(value, "verification_commands"));
  if (
    commands.length !== commandCount ||
    commands.some((command, index) => command !== VERIFICATION_COMMANDS[index])
  ) {
    invalidResponse();
  }
  readStringArray(read(value, "current_risks"));
  readNonEmptyString(read(value, "next_full_slice"));
}

function readEntrypoints(input: unknown): void {
  const value = readPlainObject(input);
  if (read(value, "support_page") !== "/support") invalidResponse();
  const workOrderHref = read(value, "work_order_href");
  if (workOrderHref !== GATEWAY_CLI_AUTOMATION_WORK_ORDER_PATH) {
    invalidResponse();
  }
}

function parseProjectedSummary(input: unknown): GatewayCliAutomationWorkOrder {
  if (
    typeof input !== "object" ||
    input === null ||
    !validatedSummaries.has(input)
  ) {
    invalidResponse();
  }
  return input as GatewayCliAutomationWorkOrder;
}

function readBaseUrl(value: unknown): URL {
  if (typeof value !== "string" || value.length === 0 || value.length > 2_048) {
    invalidConfig();
  }
  try {
    const url = new URL(value);
    const loopback =
      url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      (url.protocol !== "https:" && !(url.protocol === "http:" && loopback))
    ) {
      invalidConfig();
    }
    return url;
  } catch (error) {
    if (error instanceof GatewayCliAutomationWorkOrderError) throw error;
    return invalidConfig();
  }
}

function readApiKey(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_API_KEY_LENGTH ||
    /[\s\u0000-\u001f\u007f]/.test(value)
  ) {
    invalidConfig();
  }
  return value;
}

async function readBoundedResponseText(response: Response): Promise<string> {
  const declared = response.headers.get("content-length");
  if (
    declared !== null &&
    (!/^\d+$/.test(declared) || Number(declared) > MAX_RESPONSE_BYTES)
  ) {
    throw new GatewayCliAutomationWorkOrderError("response_too_large");
  }
  if (!response.body) invalidResponse();

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let byteLength = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      byteLength += value.byteLength;
      if (byteLength > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new GatewayCliAutomationWorkOrderError("response_too_large");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return text;
  } catch (error) {
    if (error instanceof GatewayCliAutomationWorkOrderError) throw error;
    return invalidResponse();
  } finally {
    reader.releaseLock();
  }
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
    if (keys.some((key) => typeof key !== "string")) invalidResponse();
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
          value: read(descriptors, String(index)),
        });
      }
      continue;
    }
    if (
      keys.length > MAX_OBJECT_KEYS ||
      (Object.getPrototypeOf(value) !== Object.prototype &&
        Object.getPrototypeOf(value) !== null)
    ) {
      invalidResponse();
    }
    for (const key of keys) {
      pending.push({
        depth: current.depth + 1,
        value: read(descriptors, String(key)),
      });
    }
  }
}

function readObject(input: unknown, expectedKeys: readonly string[]) {
  const descriptors = readPlainObject(input);
  const keys = Object.keys(descriptors).sort();
  const expected = [...expectedKeys].sort();
  if (
    keys.length !== expected.length ||
    keys.some((key, index) => key !== expected[index])
  ) {
    invalidResponse();
  }
  return descriptors;
}

function readPlainObject(input: unknown): PropertyDescriptorMap {
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input) ||
    nodeUtilTypes.isProxy(input) ||
    (Object.getPrototypeOf(input) !== Object.prototype &&
      Object.getPrototypeOf(input) !== null)
  ) {
    invalidResponse();
  }
  return readDataDescriptors(input);
}

function readArray(input: unknown): readonly unknown[] {
  if (!Array.isArray(input) || nodeUtilTypes.isProxy(input)) invalidResponse();
  const descriptors = readDataDescriptors(input);
  const length = descriptors.length?.value;
  if (
    Object.getPrototypeOf(input) !== Array.prototype ||
    !Number.isSafeInteger(length) ||
    length < 0 ||
    length > MAX_ARRAY_LENGTH ||
    Reflect.ownKeys(input).length !== length + 1
  ) {
    invalidResponse();
  }
  const values: unknown[] = [];
  for (let index = 0; index < length; index += 1) {
    values.push(read(descriptors, String(index)));
  }
  return Object.freeze(values);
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

function read(descriptors: PropertyDescriptorMap, key: string): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) invalidResponse();
  return descriptor.value;
}

function readStringArray(input: unknown): readonly string[] {
  return Object.freeze(readArray(input).map(readNonEmptyString));
}

function readNonEmptyString(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_STRING_LENGTH ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)
  ) {
    invalidResponse();
  }
  return value;
}

function readNullableString(value: unknown): string | null {
  return value === null ? null : readNonEmptyString(value);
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

function readInteger(value: unknown, minimum: number, maximum: number): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0) ||
    value < minimum ||
    value > maximum
  ) {
    invalidResponse();
  }
  return value;
}

function readBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") invalidResponse();
  return value;
}

function readEnum<const Values extends readonly string[]>(
  value: unknown,
  allowed: Values,
): Values[number] {
  if (typeof value !== "string" || !allowed.includes(value)) invalidResponse();
  return value as Values[number];
}

function readMediaType(value: string | null): string | null {
  return value?.split(";", 1)[0]?.trim().toLowerCase() ?? null;
}

function invalidConfig(): never {
  throw new GatewayCliAutomationWorkOrderError("invalid_client_config");
}

function invalidResponse(): never {
  throw new GatewayCliAutomationWorkOrderError("invalid_gateway_response");
}

import { types as nodeUtilTypes } from "node:util";

const RESPONSE_MEDIA_TYPE =
  "application/vnd.ai-gateway.runtime-remediation-plan+json";
const MAX_RESPONSE_BYTES = 1_000_000;
const MAX_DEPTH = 12;
const MAX_ARRAY_LENGTH = 1_000;
const MAX_OBJECT_KEYS = 128;
const MAX_STRING_LENGTH = 4_096;
const MAX_VISITED_VALUES = 20_000;
const MIN_REMEDIATION_ITEMS = 50;
const MAX_REMEDIATION_ITEMS = 1_000;
const SAFE_NAME_PATTERN = /^[a-z0-9][a-z0-9_:-]{0,127}$/;

const PHASES = [
  "environment",
  "runtime",
  "automation",
  "verification",
] as const;
const SEVERITIES = ["critical", "warning"] as const;

type RemediationPhase = (typeof PHASES)[number];
type RemediationSeverity = (typeof SEVERITIES)[number];

export type GatewayCliAutomationRemediationPlan = Readonly<{
  automationId: "openrouter";
  generatedAt: string;
  nextHeartbeat: Readonly<{
    blockedWorkItemCount: number;
    priorityCount: number;
    readyWorkItemCount: number;
    verificationCommandCount: number;
  }>;
  object: "automation_runtime_remediation_plan";
  summary: Readonly<{
    blockerCount: number;
    criticalCount: number;
    offlineExecutableItems: number;
    offlineWorkOrderReady: boolean;
    phaseCounts: Readonly<Record<RemediationPhase, number>>;
    remediationItemCount: number;
    runtimeRequiredItems: number;
    severityCounts: Readonly<Record<RemediationSeverity, number>>;
    warningCount: number;
  }>;
  supportTicket: Readonly<{
    queue: "automation_runtime_remediation";
    severity: RemediationSeverity;
  }>;
}>;

export type RunGatewayCliAutomationRemediationPlanInput = Readonly<{
  apiKey: string;
  baseUrl: string;
  fetchImpl?: typeof fetch;
}>;

export type GatewayCliAutomationRemediationPlanErrorCode =
  | "invalid_configuration"
  | "invalid_gateway_response"
  | "request_failed"
  | "response_too_large";

export class GatewayCliAutomationRemediationPlanError extends Error {
  override readonly name = "GatewayCliAutomationRemediationPlanError";

  constructor(readonly code: GatewayCliAutomationRemediationPlanErrorCode) {
    super(errorMessage(code));
  }
}

const validatedPlans = new WeakSet<object>();

export function buildGatewayCliAutomationRemediationPlanPath(): "/api/billing/support-tickets?severity=warning&format=runtime-remediation-plan" {
  return "/api/billing/support-tickets?severity=warning&format=runtime-remediation-plan";
}

export function parseGatewayCliAutomationRemediationPlanResponse(
  input: unknown,
): GatewayCliAutomationRemediationPlan {
  assertBoundedPlainData(input);

  const envelope = readObject(input, [
    "object",
    "automation_id",
    "generated_at",
    "source_artifact",
    "base_url",
    "summary",
    "remediation_items",
    "support_ticket",
    "entrypoints",
    "next_heartbeat_input",
  ]);
  if (
    read(envelope, "object") !== "automation_runtime_remediation_plan" ||
    read(envelope, "automation_id") !== "openrouter" ||
    readString(read(envelope, "source_artifact")) !==
      ".artifacts/automation/openrouter-runtime-blockers.json"
  ) {
    invalidResponse();
  }
  readSafeBaseUrl(read(envelope, "base_url"));

  const summary = readSummary(read(envelope, "summary"));
  const items = readRemediationItems(read(envelope, "remediation_items"));
  if (
    summary.remediationItemCount !== items.length ||
    summary.blockerCount !== summary.criticalCount + summary.warningCount
  ) {
    invalidResponse();
  }

  const supportTicket = readSupportTicket(
    read(envelope, "support_ticket"),
    summary.criticalCount,
  );
  readEntrypoints(read(envelope, "entrypoints"));
  const nextHeartbeat = readNextHeartbeat(
    read(envelope, "next_heartbeat_input"),
    items,
  );

  const phaseCounts = countValues(items, "phase", PHASES);
  const severityCounts = countValues(items, "severity", SEVERITIES);
  const offlineExecutableItems = items.filter(
    (item) => item.canExecuteOffline,
  ).length;
  const plan = Object.freeze({
    automationId: "openrouter" as const,
    generatedAt: readTimestamp(read(envelope, "generated_at")),
    nextHeartbeat,
    object: "automation_runtime_remediation_plan" as const,
    summary: Object.freeze({
      blockerCount: summary.blockerCount,
      criticalCount: summary.criticalCount,
      offlineExecutableItems,
      offlineWorkOrderReady: summary.offlineWorkOrderReady,
      phaseCounts,
      remediationItemCount: summary.remediationItemCount,
      runtimeRequiredItems: items.length - offlineExecutableItems,
      severityCounts,
      warningCount: summary.warningCount,
    }),
    supportTicket,
  });
  validatedPlans.add(plan);
  return plan;
}

export async function runGatewayCliAutomationRemediationPlan(
  input: RunGatewayCliAutomationRemediationPlanInput,
): Promise<GatewayCliAutomationRemediationPlan> {
  const configuration = readConfiguration(input.baseUrl, input.apiKey);
  const fetchImpl = input.fetchImpl ?? fetch;

  try {
    const response = await fetchImpl(
      new URL(
        buildGatewayCliAutomationRemediationPlanPath(),
        configuration.origin,
      ),
      {
        cache: "no-store",
        credentials: "omit",
        headers: {
          accept: RESPONSE_MEDIA_TYPE,
          authorization: `Bearer ${configuration.apiKey}`,
        },
        method: "GET",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!response.ok) {
      throw new GatewayCliAutomationRemediationPlanError("request_failed");
    }
    if (
      readMediaType(response.headers.get("content-type")) !==
      RESPONSE_MEDIA_TYPE
    ) {
      throw new GatewayCliAutomationRemediationPlanError(
        "invalid_gateway_response",
      );
    }

    const body = await readBoundedJson(response);
    try {
      return parseGatewayCliAutomationRemediationPlanResponse(body);
    } catch {
      throw new GatewayCliAutomationRemediationPlanError(
        "invalid_gateway_response",
      );
    }
  } catch (error) {
    if (error instanceof GatewayCliAutomationRemediationPlanError) throw error;
    throw new GatewayCliAutomationRemediationPlanError("request_failed");
  }
}

export function formatGatewayCliAutomationRemediationPlan(
  plan: GatewayCliAutomationRemediationPlan,
): string {
  if (typeof plan !== "object" || plan === null || !validatedPlans.has(plan)) {
    throw new GatewayCliAutomationRemediationPlanError(
      "invalid_gateway_response",
    );
  }

  return [
    `Runtime remediation plan: ${plan.supportTicket.severity.toUpperCase()}`,
    `Generated: ${plan.generatedAt}`,
    `Blockers: ${plan.summary.blockerCount} (${plan.summary.criticalCount} critical, ${plan.summary.warningCount} warning)`,
    `Remediation items: ${plan.summary.remediationItemCount} (${plan.summary.offlineExecutableItems} offline, ${plan.summary.runtimeRequiredItems} runtime-required)`,
    `Phases: ${plan.summary.phaseCounts.environment} environment, ${plan.summary.phaseCounts.runtime} runtime, ${plan.summary.phaseCounts.automation} automation, ${plan.summary.phaseCounts.verification} verification`,
    `Next heartbeat: ${plan.nextHeartbeat.priorityCount} priorities, ${plan.nextHeartbeat.readyWorkItemCount} ready, ${plan.nextHeartbeat.blockedWorkItemCount} blocked, ${plan.nextHeartbeat.verificationCommandCount} verification commands`,
    `Offline work order ready: ${plan.summary.offlineWorkOrderReady ? "yes" : "no"}`,
  ]
    .join("\n")
    .concat("\n");
}

type ParsedItem = Readonly<{
  canExecuteOffline: boolean;
  checkName: string;
  phase: RemediationPhase;
  rank: number;
  severity: RemediationSeverity;
  verificationCommand: string;
}>;

function readSummary(input: unknown) {
  const value = readObject(input, [
    "blocker_count",
    "critical_count",
    "warning_count",
    "remediation_item_count",
    "offline_work_order_ready",
  ]);
  return Object.freeze({
    blockerCount: readCount(read(value, "blocker_count")),
    criticalCount: readCount(read(value, "critical_count")),
    offlineWorkOrderReady: readBoolean(read(value, "offline_work_order_ready")),
    remediationItemCount: readInteger(
      read(value, "remediation_item_count"),
      MIN_REMEDIATION_ITEMS,
      MAX_REMEDIATION_ITEMS,
    ),
    warningCount: readCount(read(value, "warning_count")),
  });
}

function readRemediationItems(input: unknown): readonly ParsedItem[] {
  const values = readArray(input, MIN_REMEDIATION_ITEMS, MAX_REMEDIATION_ITEMS);
  const items = values.map((candidate, index) => {
    const value = readObject(candidate, [
      "object",
      "rank",
      "phase",
      "blocker_type",
      "check_name",
      "severity",
      "action",
      "expected_signal",
      "verification_command",
      "evidence_href",
      "can_execute_offline",
    ]);
    const rank = readInteger(read(value, "rank"), 1, MAX_REMEDIATION_ITEMS);
    if (
      read(value, "object") !== "automation_runtime_remediation_item" ||
      rank !== index + 1
    ) {
      invalidResponse();
    }
    readSafeName(read(value, "blocker_type"));
    readNonEmptyString(read(value, "action"));
    readNonEmptyString(read(value, "expected_signal"));
    readNonEmptyString(read(value, "evidence_href"));

    return Object.freeze({
      canExecuteOffline: readBoolean(read(value, "can_execute_offline")),
      checkName: readSafeName(read(value, "check_name")),
      phase: readEnum(read(value, "phase"), PHASES),
      rank,
      severity: readEnum(read(value, "severity"), SEVERITIES),
      verificationCommand: readNonEmptyString(
        read(value, "verification_command"),
      ),
    });
  });
  return Object.freeze(items);
}

function readSupportTicket(input: unknown, criticalCount: number) {
  const value = readObject(input, [
    "title",
    "severity",
    "queue",
    "evidence_hrefs",
    "next_action",
  ]);
  readNonEmptyString(read(value, "title"));
  readNonEmptyString(read(value, "next_action"));
  const evidence = readStringArray(read(value, "evidence_hrefs"), 1, 16);
  if (
    read(value, "queue") !== "automation_runtime_remediation" ||
    evidence.some((item) => item.length === 0)
  ) {
    invalidResponse();
  }
  const severity = readEnum(read(value, "severity"), SEVERITIES);
  if (severity !== (criticalCount > 0 ? "critical" : "warning")) {
    invalidResponse();
  }
  return Object.freeze({
    queue: "automation_runtime_remediation" as const,
    severity,
  });
}

function readEntrypoints(input: unknown): void {
  const value = readObject(input, [
    "blockers_json_href",
    "blockers_markdown_href",
    "blockers_csv_href",
    "remediation_plan_href",
    "remediation_plan_markdown_href",
    "remediation_plan_csv_href",
    "support_page_href",
  ]);
  const expected = {
    blockers_csv_href:
      "/api/billing/support-tickets?format=runtime-blockers-csv",
    blockers_json_href: "/api/billing/support-tickets?format=runtime-blockers",
    blockers_markdown_href:
      "/api/billing/support-tickets?format=runtime-blockers-markdown",
    remediation_plan_csv_href:
      "/api/billing/support-tickets?format=runtime-remediation-plan-csv",
    remediation_plan_href:
      "/api/billing/support-tickets?format=runtime-remediation-plan",
    remediation_plan_markdown_href:
      "/api/billing/support-tickets?format=runtime-remediation-plan-markdown",
    support_page_href: "/support",
  } as const;
  for (const [key, expectedValue] of Object.entries(expected)) {
    if (read(value, key) !== expectedValue) invalidResponse();
  }
}

function readNextHeartbeat(input: unknown, items: readonly ParsedItem[]) {
  const value = readObject(input, [
    "priority_queue",
    "ready_work_items",
    "blocked_work_items",
    "verification_commands",
    "next_full_slice",
  ]);
  const priorities = readStringArray(read(value, "priority_queue"), 0, 50);
  const ready = readRecordArray(read(value, "ready_work_items"));
  const blocked = readRecordArray(read(value, "blocked_work_items"));
  const commands = readStringArray(read(value, "verification_commands"), 0, 50);
  readNonEmptyString(read(value, "next_full_slice"));

  if (
    priorities.some(
      (priority, index) =>
        priority !==
        `${items[index]?.rank}:${items[index]?.phase}:${items[index]?.checkName}`,
    ) ||
    new Set(commands).size !== commands.length ||
    commands.some(
      (command) => !items.some((item) => item.verificationCommand === command),
    )
  ) {
    invalidResponse();
  }

  return Object.freeze({
    blockedWorkItemCount: blocked.length,
    priorityCount: priorities.length,
    readyWorkItemCount: ready.length,
    verificationCommandCount: commands.length,
  });
}

function readConfiguration(baseUrl: string, apiKey: string) {
  if (
    typeof baseUrl !== "string" ||
    typeof apiKey !== "string" ||
    apiKey.length === 0 ||
    apiKey.length > 4_096 ||
    /[\s\u0000-\u001f\u007f]/.test(apiKey)
  ) {
    throw new GatewayCliAutomationRemediationPlanError("invalid_configuration");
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
    throw new GatewayCliAutomationRemediationPlanError("invalid_configuration");
  }
}

async function readBoundedJson(response: Response): Promise<unknown> {
  const contentLength = response.headers.get("content-length");
  if (
    contentLength !== null &&
    (!/^\d+$/.test(contentLength) || Number(contentLength) > MAX_RESPONSE_BYTES)
  ) {
    throw new GatewayCliAutomationRemediationPlanError("response_too_large");
  }
  if (!response.body) {
    throw new GatewayCliAutomationRemediationPlanError(
      "invalid_gateway_response",
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new GatewayCliAutomationRemediationPlanError(
          "response_too_large",
        );
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return JSON.parse(text) as unknown;
  } catch (error) {
    if (error instanceof GatewayCliAutomationRemediationPlanError) throw error;
    throw new GatewayCliAutomationRemediationPlanError(
      "invalid_gateway_response",
    );
  } finally {
    reader.releaseLock();
  }
}

function assertBoundedPlainData(root: unknown): void {
  const pending = [{ depth: 0, value: root }];
  const seen = new WeakSet<object>();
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
    if (seen.has(value)) invalidResponse();
    seen.add(value);

    const prototype = Object.getPrototypeOf(value);
    if (
      prototype !== Object.prototype &&
      prototype !== null &&
      prototype !== Array.prototype
    ) {
      invalidResponse();
    }
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const ownKeys = Reflect.ownKeys(descriptors);
    if (ownKeys.some((key) => typeof key !== "string")) invalidResponse();
    const keys = Object.keys(descriptors);
    if (Array.isArray(value)) {
      if (value.length > MAX_ARRAY_LENGTH) invalidResponse();
      const expectedKeys = new Set([
        ...Array.from({ length: value.length }, (_, index) => String(index)),
        "length",
      ]);
      if (
        keys.length !== expectedKeys.size ||
        keys.some((key) => !expectedKeys.has(String(key)))
      ) {
        invalidResponse();
      }
    } else if (keys.length > MAX_OBJECT_KEYS) {
      invalidResponse();
    }
    for (const key of keys) {
      const descriptor = descriptors[key];
      if (!descriptor || !("value" in descriptor)) invalidResponse();
      if (key !== "length") {
        pending.push({ depth: current.depth + 1, value: descriptor.value });
      }
    }
  }
}

function readObject(
  input: unknown,
  expectedKeys?: readonly string[],
): Record<string, PropertyDescriptor> {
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
  const descriptors = Object.getOwnPropertyDescriptors(input);
  if (expectedKeys) {
    const keys = Object.keys(descriptors);
    if (
      keys.length !== expectedKeys.length ||
      expectedKeys.some((key) => !Object.hasOwn(descriptors, key))
    ) {
      invalidResponse();
    }
  }
  return descriptors;
}

function read(
  descriptors: Record<string, PropertyDescriptor>,
  key: string,
): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) invalidResponse();
  return descriptor.value;
}

function readArray(
  input: unknown,
  minimum: number,
  maximum: number,
): readonly unknown[] {
  if (
    !Array.isArray(input) ||
    input.length < minimum ||
    input.length > maximum
  ) {
    invalidResponse();
  }
  return input;
}

function readRecordArray(input: unknown): readonly unknown[] {
  const values = readArray(input, 0, MAX_ARRAY_LENGTH);
  for (const value of values) readObject(value);
  return values;
}

function readStringArray(
  input: unknown,
  minimum: number,
  maximum: number,
): readonly string[] {
  return readArray(input, minimum, maximum).map(readString);
}

function readString(input: unknown): string {
  if (typeof input !== "string") invalidResponse();
  return input;
}

function readNonEmptyString(input: unknown): string {
  const value = readString(input);
  if (
    value.length === 0 ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)
  ) {
    invalidResponse();
  }
  return value;
}

function readSafeName(input: unknown): string {
  const value = readString(input);
  if (!SAFE_NAME_PATTERN.test(value)) invalidResponse();
  return value;
}

function readBoolean(input: unknown): boolean {
  if (typeof input !== "boolean") invalidResponse();
  return input;
}

function readCount(input: unknown): number {
  return readInteger(input, 0, Number.MAX_SAFE_INTEGER);
}

function readInteger(input: unknown, minimum: number, maximum: number): number {
  if (
    typeof input !== "number" ||
    !Number.isSafeInteger(input) ||
    input < minimum ||
    input > maximum
  ) {
    invalidResponse();
  }
  return input;
}

function readEnum<const T extends readonly string[]>(
  input: unknown,
  allowed: T,
): T[number] {
  if (typeof input !== "string" || !allowed.includes(input)) invalidResponse();
  return input as T[number];
}

function readTimestamp(input: unknown): string {
  const value = readString(input);
  const timestamp = new Date(value);
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) ||
    Number.isNaN(timestamp.valueOf()) ||
    timestamp.toISOString() !== value
  ) {
    invalidResponse();
  }
  return value;
}

function readSafeBaseUrl(input: unknown): void {
  const value = readString(input);
  try {
    const url = new URL(value);
    const loopback =
      url.hostname === "127.0.0.1" || url.hostname === "localhost";
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      (url.protocol !== "https:" && !(url.protocol === "http:" && loopback))
    ) {
      invalidResponse();
    }
  } catch {
    invalidResponse();
  }
}

function countValues<const T extends readonly string[]>(
  items: readonly ParsedItem[],
  key: "phase" | "severity",
  values: T,
): Readonly<Record<T[number], number>> {
  const counts = Object.fromEntries(
    values.map((value) => [value, 0]),
  ) as Record<T[number], number>;
  for (const item of items) counts[item[key] as T[number]] += 1;
  return Object.freeze(counts);
}

function readMediaType(contentType: string | null): string | null {
  return contentType?.split(";", 1)[0]?.trim().toLowerCase() ?? null;
}

function invalidResponse(): never {
  throw new TypeError("Invalid automation remediation plan response");
}

function errorMessage(
  code: GatewayCliAutomationRemediationPlanErrorCode,
): string {
  switch (code) {
    case "invalid_configuration":
      return "Invalid automation remediation plan configuration.";
    case "invalid_gateway_response":
      return "Gateway returned an invalid automation remediation plan response.";
    case "request_failed":
      return "Automation remediation plan request failed.";
    case "response_too_large":
      return "Automation remediation plan response is too large.";
  }
}

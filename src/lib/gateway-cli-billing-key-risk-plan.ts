import { types as nodeUtilTypes } from "node:util";

export const GATEWAY_CLI_BILLING_KEY_RISK_PLAN_ENDPOINT =
  "/api/billing/key-risk-remediation" as const;

const MAX_RESPONSE_BYTES = 512 * 1024;
const MAX_DEPTH = 12;
const MAX_ARRAY_LENGTH = 1_000;
const MAX_OBJECT_KEYS = 128;
const MAX_STRING_LENGTH = 4_096;
const MAX_VISITED_VALUES = 20_000;
const MAX_PATCHES = 25;
const REQUEST_TIMEOUT_MS = 10_000;

const KEY_RISKS = [
  "all",
  "budget_exhausted",
  "missing_monthly_budget",
  "rate_limit_exhausted",
] as const;
const SUPPORT_ACTIONS = [
  "all",
  "api_key_limit_readiness_review",
  "review_budget",
  "review_limit",
] as const;

export type GatewayCliBillingKeyRiskPlan = Readonly<{
  counts: Readonly<{
    budget_patches: number;
    patch_requests: number;
    plan_safety_checks: number;
    rate_limit_patches: number;
    required_work_items: number;
    review_items: number;
    review_safety_checks: number;
    verification_commands: number;
  }>;
  dry_run: true;
  object: "billing.key_risk_remediation_plan_preview";
  readiness: "no_matching_patches" | "review_required";
  selected_queue: boolean;
}>;

export type GatewayCliBillingKeyRiskPlanClientInput = Readonly<{
  apiKey: string;
  baseUrl: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}>;

export type GatewayCliBillingKeyRiskPlanErrorCode =
  | "invalid_configuration"
  | "invalid_gateway_response"
  | "request_failed"
  | "response_too_large";

export class GatewayCliBillingKeyRiskPlanError extends Error {
  override readonly name = "GatewayCliBillingKeyRiskPlanError";

  constructor(readonly code: GatewayCliBillingKeyRiskPlanErrorCode) {
    super(
      {
        invalid_configuration: "Invalid billing key-risk plan configuration.",
        invalid_gateway_response: "Invalid billing key-risk plan response.",
        request_failed: "Billing key-risk plan request failed.",
        response_too_large: "Billing key-risk plan response is too large.",
      }[code],
    );
  }
}

type ParsedPatch = Readonly<{
  budget: boolean;
  id: string;
  monthlyBudgetUsd: number | null;
  rateLimit: boolean;
  requestsPerMinute: number | null;
}>;

const validatedPlans = new WeakSet<object>();

export function buildGatewayCliBillingKeyRiskPlanPath(): typeof GATEWAY_CLI_BILLING_KEY_RISK_PLAN_ENDPOINT {
  return GATEWAY_CLI_BILLING_KEY_RISK_PLAN_ENDPOINT;
}

export function buildGatewayCliBillingKeyRiskPlanUrl(baseUrl: string): string {
  const configuration = readConfiguration(baseUrl, "validation-only");
  return new URL(
    GATEWAY_CLI_BILLING_KEY_RISK_PLAN_ENDPOINT,
    configuration.origin,
  ).toString();
}

export function parseGatewayCliBillingKeyRiskPlanResponse(
  input: unknown,
): GatewayCliBillingKeyRiskPlan {
  assertBoundedPlainData(input);

  const envelope = readObject(input, [
    "object",
    "auth_type",
    "actor_api_key_id",
    "account_user_id",
    "key_risk",
    "support_action",
    "selected_queue",
    "source_handoff",
    "requested",
    "remediation_plan",
    "dry_run_request",
    "apply_request",
    "automation_next_input",
    "links",
    "next_action",
  ]);
  if (
    read(envelope, "object") !== "billing.key_risk_remediation_plan_preview"
  ) {
    invalidResponse();
  }
  readEnum(read(envelope, "auth_type"), ["management_key", "session"]);
  readNullableNonEmptyString(read(envelope, "actor_api_key_id"));
  const accountUserId = readNonEmptyString(read(envelope, "account_user_id"));
  const keyRisk = readEnum(read(envelope, "key_risk"), KEY_RISKS);
  const supportAction = readEnum(
    read(envelope, "support_action"),
    SUPPORT_ACTIONS,
  );
  const selectedQueue = readBoolean(read(envelope, "selected_queue"));
  const requested = readCount(read(envelope, "requested"), MAX_PATCHES);

  readSourceHandoff(
    read(envelope, "source_handoff"),
    keyRisk,
    supportAction,
    requested,
  );
  const plan = readPlan(
    read(envelope, "remediation_plan"),
    keyRisk,
    supportAction,
  );
  if (requested !== plan.patches.length) invalidResponse();

  readRequestTemplate(
    read(envelope, "dry_run_request"),
    true,
    keyRisk,
    supportAction,
    plan.patches,
  );
  readRequestTemplate(
    read(envelope, "apply_request"),
    false,
    keyRisk,
    supportAction,
    plan.patches,
  );
  const automation = readAutomation(
    read(envelope, "automation_next_input"),
    accountUserId,
    selectedQueue,
    requested,
  );
  readLinkMap(read(envelope, "links"));
  readNonEmptyString(read(envelope, "next_action"));

  const requiresReview = requested > 0;
  if (plan.requiresReview !== requiresReview) invalidResponse();

  const result = Object.freeze({
    counts: Object.freeze({
      budget_patches: plan.budgetPatchCount,
      patch_requests: requested,
      plan_safety_checks: plan.planSafetyCheckCount,
      rate_limit_patches: plan.rateLimitPatchCount,
      required_work_items: automation.requiredWorkItemCount,
      review_items: plan.reviewItemCount,
      review_safety_checks: plan.reviewSafetyCheckCount,
      verification_commands: automation.verificationCommandCount,
    }),
    dry_run: true as const,
    object: "billing.key_risk_remediation_plan_preview" as const,
    readiness: requiresReview
      ? ("review_required" as const)
      : ("no_matching_patches" as const),
    selected_queue: selectedQueue,
  });
  validatedPlans.add(result);
  return result;
}

export async function fetchGatewayCliBillingKeyRiskPlan(
  input: GatewayCliBillingKeyRiskPlanClientInput,
): Promise<GatewayCliBillingKeyRiskPlan> {
  const configuration = readConfiguration(input.baseUrl, input.apiKey);
  const fetchImpl = input.fetchImpl ?? fetch;
  if (typeof fetchImpl !== "function") {
    throw new GatewayCliBillingKeyRiskPlanError("invalid_configuration");
  }
  const signal = input.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetchImpl(
      new URL(GATEWAY_CLI_BILLING_KEY_RISK_PLAN_ENDPOINT, configuration.origin),
      {
        cache: "no-store",
        credentials: "omit",
        headers: {
          accept: "application/json",
          authorization: `Bearer ${configuration.apiKey}`,
        },
        method: "GET",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal,
      },
    );
  } catch {
    throw new GatewayCliBillingKeyRiskPlanError("request_failed");
  }

  if (!response.ok) {
    throw new GatewayCliBillingKeyRiskPlanError("request_failed");
  }
  if (
    readMediaType(response.headers.get("content-type")) !== "application/json"
  ) {
    throw new GatewayCliBillingKeyRiskPlanError("invalid_gateway_response");
  }

  const body = await readBoundedJson(response);
  try {
    return parseGatewayCliBillingKeyRiskPlanResponse(body);
  } catch {
    throw new GatewayCliBillingKeyRiskPlanError("invalid_gateway_response");
  }
}

export const runGatewayCliBillingKeyRiskPlan =
  fetchGatewayCliBillingKeyRiskPlan;
export const queryGatewayCliBillingKeyRiskPlan =
  fetchGatewayCliBillingKeyRiskPlan;

export function formatGatewayCliBillingKeyRiskPlan(
  input: GatewayCliBillingKeyRiskPlan,
): string {
  if (
    typeof input !== "object" ||
    input === null ||
    !validatedPlans.has(input)
  ) {
    throw new GatewayCliBillingKeyRiskPlanError("invalid_gateway_response");
  }
  const plan = input;
  return [
    `Billing key-risk plan: ${plan.readiness}`,
    "Dry run: yes",
    `Selected queue: ${plan.selected_queue ? "yes" : "no"}`,
    `Patches: ${plan.counts.patch_requests} (${plan.counts.budget_patches} budget, ${plan.counts.rate_limit_patches} rate-limit)`,
    `Review items: ${plan.counts.review_items}`,
    `Safety checks: ${plan.counts.plan_safety_checks} plan, ${plan.counts.review_safety_checks} item`,
    `Automation checks: ${plan.counts.required_work_items} work items, ${plan.counts.verification_commands} verification commands`,
  ].join("\n");
}

function readPlan(input: unknown, keyRisk: string, outerSupportAction: string) {
  const value = readObject(input, [
    "object",
    "key_risk",
    "support_action",
    "dry_run",
    "management_patch_href",
    "dashboard_patch_href",
    "review_summary",
    "review_items",
    "patch_requests",
    "resolution_notes",
  ]);
  if (
    read(value, "object") !== "billing.key_risk_remediation_plan" ||
    read(value, "key_risk") !== keyRisk ||
    read(value, "dry_run") !== true ||
    read(value, "management_patch_href") !==
      GATEWAY_CLI_BILLING_KEY_RISK_PLAN_ENDPOINT ||
    read(value, "dashboard_patch_href") !== "/api/keys"
  ) {
    invalidResponse();
  }
  const planSupportAction = readEnum(read(value, "support_action"), [
    "all",
    "review_budget",
    "review_limit",
  ] as const);
  if (
    outerSupportAction !== "api_key_limit_readiness_review" &&
    planSupportAction !== outerSupportAction
  ) {
    invalidResponse();
  }

  const patches = readArray(read(value, "patch_requests"), MAX_PATCHES).map(
    readPatch,
  );
  const summary = readReviewSummary(read(value, "review_summary"));
  const review = readReviewItems(read(value, "review_items"), patches);
  const notes = readStringArray(read(value, "resolution_notes"), MAX_PATCHES);
  if (
    notes.length !== patches.length ||
    review.count !== patches.length ||
    summary.patchCount !== patches.length ||
    summary.budgetPatchCount !==
      patches.filter((patch) => patch.budget).length ||
    summary.rateLimitPatchCount !==
      patches.filter((patch) => patch.rateLimit).length
  ) {
    invalidResponse();
  }
  return {
    budgetPatchCount: summary.budgetPatchCount,
    patches,
    planSafetyCheckCount: summary.safetyCheckCount,
    rateLimitPatchCount: summary.rateLimitPatchCount,
    requiresReview: summary.requiresReview,
    reviewItemCount: review.count,
    reviewSafetyCheckCount: review.safetyCheckCount,
  };
}

function readReviewSummary(input: unknown) {
  const value = readObject(input, [
    "object",
    "patch_count",
    "budget_patch_count",
    "rate_limit_patch_count",
    "requires_review",
    "audit_evidence_href",
    "support_ticket_manifest_href",
    "safety_checks",
  ]);
  if (read(value, "object") !== "billing.key_risk_remediation_review_summary") {
    invalidResponse();
  }
  readNonEmptyString(read(value, "audit_evidence_href"));
  readNonEmptyString(read(value, "support_ticket_manifest_href"));
  const patchCount = readCount(read(value, "patch_count"), MAX_PATCHES);
  return {
    budgetPatchCount: readCount(read(value, "budget_patch_count"), MAX_PATCHES),
    patchCount,
    rateLimitPatchCount: readCount(
      read(value, "rate_limit_patch_count"),
      MAX_PATCHES,
    ),
    requiresReview: readBoolean(read(value, "requires_review")),
    safetyCheckCount: readStringArray(read(value, "safety_checks"), 32).length,
  };
}

function readReviewItems(input: unknown, patches: readonly ParsedPatch[]) {
  const items = readArray(input, MAX_PATCHES);
  let safetyCheckCount = 0;
  for (let index = 0; index < items.length; index += 1) {
    const value = readObject(items[index], [
      "object",
      "rank",
      "key_id",
      "key_name",
      "key_risk",
      "support_action",
      "reason",
      "approval_status",
      "risk_level",
      "patch_request",
      "current_controls",
      "recommended_change",
      "evidence_hrefs",
      "safety_checks",
      "operator_note",
    ]);
    if (
      read(value, "object") !== "billing.key_risk_remediation_review_item" ||
      readCount(read(value, "rank"), MAX_PATCHES) !== index + 1 ||
      read(value, "approval_status") !== "requires_review"
    ) {
      invalidResponse();
    }
    const keyId = readNonEmptyString(read(value, "key_id"));
    readNonEmptyString(read(value, "key_name"));
    readEnum(read(value, "key_risk"), KEY_RISKS);
    readEnum(read(value, "support_action"), SUPPORT_ACTIONS);
    readEnum(read(value, "reason"), KEY_RISKS.slice(1));
    readEnum(read(value, "risk_level"), ["info", "warning"] as const);
    const patch = readPatch(read(value, "patch_request"));
    if (keyId !== patch.id || !samePatch(patch, patches[index])) {
      invalidResponse();
    }
    readPlainRecord(read(value, "current_controls"));
    readPlainRecord(read(value, "recommended_change"));
    readLinkMap(read(value, "evidence_hrefs"));
    safetyCheckCount += readStringArray(
      read(value, "safety_checks"),
      32,
    ).length;
    readNonEmptyString(read(value, "operator_note"));
  }
  return { count: items.length, safetyCheckCount };
}

function readPatch(input: unknown): ParsedPatch {
  const value = readObject(input);
  const keys = Object.keys(value);
  if (
    !keys.includes("id") ||
    keys.some(
      (key) =>
        key !== "id" &&
        key !== "monthlyBudgetUsd" &&
        key !== "requestsPerMinute",
    )
  ) {
    invalidResponse();
  }
  const id = readNonEmptyString(read(value, "id"));
  const budgetValue = readOptional(value, "monthlyBudgetUsd");
  const rateLimitValue = readOptional(value, "requestsPerMinute");
  const monthlyBudgetUsd =
    budgetValue === undefined ? null : readNonnegativeFiniteNumber(budgetValue);
  const requestsPerMinute =
    rateLimitValue === undefined
      ? null
      : readInteger(rateLimitValue, 1, 1_000_000);
  return Object.freeze({
    budget: budgetValue !== undefined,
    id,
    monthlyBudgetUsd,
    rateLimit: rateLimitValue !== undefined,
    requestsPerMinute,
  });
}

function readRequestTemplate(
  input: unknown,
  dryRun: boolean,
  keyRisk: string,
  supportAction: string,
  patches: readonly ParsedPatch[],
): void {
  const request = readObject(input, ["body", "href", "method"]);
  if (
    read(request, "href") !== GATEWAY_CLI_BILLING_KEY_RISK_PLAN_ENDPOINT ||
    read(request, "method") !== "POST"
  ) {
    invalidResponse();
  }
  const body = readObject(read(request, "body"), [
    "dry_run",
    "key_risk",
    "operator_approval",
    "patch_requests",
    "support_action",
  ]);
  if (
    read(body, "dry_run") !== dryRun ||
    read(body, "key_risk") !== keyRisk ||
    read(body, "support_action") !== supportAction
  ) {
    invalidResponse();
  }
  const bodyPatches = readArray(read(body, "patch_requests"), MAX_PATCHES).map(
    readPatch,
  );
  if (
    bodyPatches.length !== patches.length ||
    bodyPatches.some((patch, index) => !samePatch(patch, patches[index]))
  ) {
    invalidResponse();
  }
  const approval = readObject(read(body, "operator_approval"), [
    "approved",
    "approved_at",
    "approval_note",
    "approved_patch_ids",
    "reviewer",
  ]);
  if (
    read(approval, "approved") !== false ||
    read(approval, "approved_at") !== null ||
    read(approval, "approval_note") !== null ||
    read(approval, "reviewer") !== null
  ) {
    invalidResponse();
  }
  const ids = readStringArray(
    read(approval, "approved_patch_ids"),
    MAX_PATCHES,
  );
  if (
    ids.length !== patches.length ||
    ids.some((id, index) => id !== patches[index]?.id)
  ) {
    invalidResponse();
  }
}

function readSourceHandoff(
  input: unknown,
  keyRisk: string,
  supportAction: string,
  requested: number,
): void {
  const value = readObject(input, [
    "object",
    "source",
    "support_action",
    "key_risk",
    "requested_patch_count",
    "readiness_review_pack_href",
    "readiness_review_markdown_href",
    "remediation_preview_href",
    "remediation_audit_href",
    "operator_step",
  ]);
  if (
    read(value, "object") !== "billing.key_risk_remediation_source_handoff" ||
    read(value, "support_action") !== supportAction ||
    read(value, "key_risk") !== keyRisk ||
    read(value, "requested_patch_count") !== requested
  ) {
    invalidResponse();
  }
  const source = readEnum(read(value, "source"), [
    "direct_key_risk_queue",
    "support_action_log_limit_readiness_review",
  ] as const);
  const pack = readNullableNonEmptyString(
    read(value, "readiness_review_pack_href"),
  );
  const markdown = readNullableNonEmptyString(
    read(value, "readiness_review_markdown_href"),
  );
  if (
    (source === "direct_key_risk_queue") !==
    (pack === null && markdown === null)
  ) {
    invalidResponse();
  }
  readNonEmptyString(read(value, "remediation_preview_href"));
  readNonEmptyString(read(value, "remediation_audit_href"));
  readNonEmptyString(read(value, "operator_step"));
}

function readAutomation(
  input: unknown,
  accountUserId: string,
  selectedQueue: boolean,
  requested: number,
) {
  const value = readObject(input, [
    "object",
    "automation_id",
    "account_user_id",
    "minimum_meaningful_items",
    "work_mode",
    "priority",
    "selected_queue",
    "next_entrypoint_href",
    "operator_review_href",
    "dry_run_request",
    "reviewed_apply_request",
    "review_package",
    "required_work_items",
    "verification",
    "links",
    "source_handoff",
    "risks",
    "next_candidate_slices",
    "structured_handoff",
  ]);
  if (
    read(value, "object") !==
      "billing.key_risk_remediation_automation_next_input" ||
    read(value, "automation_id") !== "openrouter" ||
    read(value, "account_user_id") !== accountUserId ||
    read(value, "selected_queue") !== selectedQueue ||
    read(value, "work_mode") !== "full_30_minute_product_slice"
  ) {
    invalidResponse();
  }
  const minimum = readInteger(
    read(value, "minimum_meaningful_items"),
    50,
    MAX_ARRAY_LENGTH,
  );
  const workItems = readStringArray(
    read(value, "required_work_items"),
    MAX_ARRAY_LENGTH,
  );
  if (workItems.length < minimum) invalidResponse();
  readNonEmptyString(read(value, "priority"));
  readNonEmptyString(read(value, "next_entrypoint_href"));
  readNonEmptyString(read(value, "operator_review_href"));
  readPlainRecord(read(value, "dry_run_request"));
  readPlainRecord(read(value, "reviewed_apply_request"));
  const reviewPackage = readPlainRecord(read(value, "review_package"));
  if (
    readCount(read(reviewPackage, "patch_count"), MAX_PATCHES) !== requested
  ) {
    invalidResponse();
  }
  const verification = readPlainRecord(read(value, "verification"));
  const commands = readStringArray(
    read(verification, "commands"),
    MAX_ARRAY_LENGTH,
  );
  readNonEmptyString(read(verification, "expected_signal"));
  readLinkMap(read(value, "links"));
  readPlainRecord(read(value, "source_handoff"));
  readStringArray(read(value, "risks"), 64);
  readArray(read(value, "next_candidate_slices"), 64);
  readNonEmptyString(read(value, "structured_handoff"));
  return {
    requiredWorkItemCount: workItems.length,
    verificationCommandCount: commands.length,
  };
}

function samePatch(left: ParsedPatch, right: ParsedPatch | undefined): boolean {
  return (
    right !== undefined &&
    left.id === right.id &&
    left.budget === right.budget &&
    left.monthlyBudgetUsd === right.monthlyBudgetUsd &&
    left.rateLimit === right.rateLimit &&
    left.requestsPerMinute === right.requestsPerMinute
  );
}

function readConfiguration(baseUrl: unknown, apiKey: unknown) {
  if (
    typeof baseUrl !== "string" ||
    typeof apiKey !== "string" ||
    apiKey.length === 0 ||
    apiKey.length > 4_096 ||
    /[\s\u0000-\u001f\u007f]/.test(apiKey)
  ) {
    throw new GatewayCliBillingKeyRiskPlanError("invalid_configuration");
  }
  try {
    const url = new URL(baseUrl);
    const loopback =
      url.hostname === "127.0.0.1" ||
      url.hostname === "localhost" ||
      url.hostname === "[::1]";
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
    throw new GatewayCliBillingKeyRiskPlanError("invalid_configuration");
  }
}

async function readBoundedJson(response: Response): Promise<unknown> {
  const contentLength = response.headers.get("content-length");
  if (
    contentLength !== null &&
    (!/^\d+$/.test(contentLength) || Number(contentLength) > MAX_RESPONSE_BYTES)
  ) {
    throw new GatewayCliBillingKeyRiskPlanError("response_too_large");
  }
  if (!response.body) {
    throw new GatewayCliBillingKeyRiskPlanError("invalid_gateway_response");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new GatewayCliBillingKeyRiskPlanError("response_too_large");
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    text += decoder.decode();
    return JSON.parse(text) as unknown;
  } catch (error) {
    if (error instanceof GatewayCliBillingKeyRiskPlanError) throw error;
    throw new GatewayCliBillingKeyRiskPlanError("invalid_gateway_response");
  } finally {
    reader.releaseLock();
  }
}

function assertBoundedPlainData(root: unknown): void {
  const pending = [{ depth: 0, value: root }];
  let visited = 0;
  while (pending.length > 0) {
    const current = pending.pop();
    if (!current) break;
    visited += 1;
    if (visited > MAX_VISITED_VALUES || current.depth > MAX_DEPTH)
      invalidResponse();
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
    const prototype = Object.getPrototypeOf(value);
    if (
      prototype !== Object.prototype &&
      prototype !== null &&
      prototype !== Array.prototype
    ) {
      invalidResponse();
    }
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const keys = Reflect.ownKeys(descriptors);
    if (keys.some((key) => typeof key !== "string")) invalidResponse();
    if (Array.isArray(value)) {
      if (value.length > MAX_ARRAY_LENGTH) invalidResponse();
      const expected = new Set([
        ...Array.from({ length: value.length }, (_, index) => String(index)),
        "length",
      ]);
      if (
        keys.length !== expected.size ||
        keys.some((key) => !expected.has(String(key)))
      ) {
        invalidResponse();
      }
    } else if (keys.length > MAX_OBJECT_KEYS) {
      invalidResponse();
    }
    for (const key of keys) {
      const descriptor = descriptors[String(key)];
      if (!descriptor || !("value" in descriptor)) invalidResponse();
      if (key !== "length")
        pending.push({ depth: current.depth + 1, value: descriptor.value });
    }
  }
}

function readObject(
  input: unknown,
  expectedKeys?: readonly string[],
): PropertyDescriptorMap {
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input) ||
    nodeUtilTypes.isProxy(input)
  ) {
    invalidResponse();
  }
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

function readPlainRecord(input: unknown): PropertyDescriptorMap {
  return readObject(input);
}

function read(descriptors: PropertyDescriptorMap, key: string): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) invalidResponse();
  return descriptor.value;
}

function readOptional(
  descriptors: PropertyDescriptorMap,
  key: string,
): unknown {
  const descriptor = descriptors[key];
  if (!descriptor) return undefined;
  if (!("value" in descriptor)) invalidResponse();
  return descriptor.value;
}

function readArray(input: unknown, maximum: number): readonly unknown[] {
  if (!Array.isArray(input) || input.length > maximum) invalidResponse();
  return input;
}

function readStringArray(input: unknown, maximum: number): readonly string[] {
  return readArray(input, maximum).map(readNonEmptyString);
}

function readNonEmptyString(input: unknown): string {
  if (
    typeof input !== "string" ||
    input.length === 0 ||
    input.length > MAX_STRING_LENGTH
  )
    invalidResponse();
  return input;
}

function readNullableNonEmptyString(input: unknown): string | null {
  return input === null ? null : readNonEmptyString(input);
}

function readBoolean(input: unknown): boolean {
  if (typeof input !== "boolean") invalidResponse();
  return input;
}

function readCount(input: unknown, maximum: number): number {
  return readInteger(input, 0, maximum);
}

function readInteger(input: unknown, minimum: number, maximum: number): number {
  if (
    typeof input !== "number" ||
    !Number.isSafeInteger(input) ||
    input < minimum ||
    input > maximum ||
    Object.is(input, -0)
  ) {
    invalidResponse();
  }
  return input;
}

function readNonnegativeFiniteNumber(input: unknown): number {
  if (
    typeof input !== "number" ||
    !Number.isFinite(input) ||
    input < 0 ||
    Object.is(input, -0)
  )
    invalidResponse();
  return input;
}

function readEnum<const T extends readonly string[]>(
  input: unknown,
  allowed: T,
): T[number] {
  if (typeof input !== "string" || !allowed.includes(input)) invalidResponse();
  return input as T[number];
}

function readLinkMap(input: unknown): void {
  const value = readPlainRecord(input);
  const keys = Object.keys(value);
  if (
    keys.length === 0 ||
    keys.some((key) => typeof read(value, key) !== "string")
  )
    invalidResponse();
}

function readMediaType(contentType: string | null): string | null {
  return contentType?.split(";", 1)[0]?.trim().toLowerCase() ?? null;
}

function invalidResponse(): never {
  throw new TypeError("Invalid billing key-risk plan response");
}

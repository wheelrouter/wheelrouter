import { deleteFixtureUsers } from "../lib/delete-fixture-users";
import { randomUUID } from "node:crypto";

import { and, count, eq } from "drizzle-orm";

import { db } from "../../src/db/index.ts";
import {
  apiKey,
  creditLedger,
  creditWallet,
  usageEvent,
} from "../../src/db/schema.ts";
import {
  buildFirstCallRecoveryItems,
  classifyFirstCallFailure,
  type FirstCallRecoveryCopy,
} from "../../src/lib/first-call-recovery.ts";
import { grantCredits } from "../../src/lib/credits.server.ts";
import { getAuthCookie } from "./auth.ts";
import { baseUrl } from "./http.ts";

type Assertion = { name: string; passed: boolean; value?: unknown };

const emitJson = process.argv.includes("--json");
const fakeProviderOrigin = process.env.SMOKE_FAKE_PROVIDER_ORIGIN;
const assertions: Array<Assertion> = [];
const model = "openai/gpt-4.1-mini";
let cookie = "";
let userId = "";
let keyLocator = "";
let plaintextKey = "";
const recoveryCopy: FirstCallRecoveryCopy = {
  actionNeeded: "Action needed",
  autoTopUpNeedsAction: "Review auto top-up",
  autoTopUpReady: "Auto top-up ready",
  autoTopUpTitle: "Auto top-up",
  budgetNeedsAction: "Review budget",
  budgetReady: "Budget ready",
  budgetTitle: "Budget",
  creditsNeedsAction: "Add credits",
  creditsReady: "Credits ready",
  creditsTitle: "Credits",
  modelNeedsAction: "Select a model",
  modelReady: "Model ready",
  modelTitle: "Model",
  ready: "Ready",
};

try {
  assert(Boolean(fakeProviderOrigin), "billing_recovery_fake_provider_ready");
  if (!fakeProviderOrigin) throw new Error("fake provider origin unavailable");

  cookie = await getAuthCookie({});
  userId = await readSessionUserId(cookie);
  const readiness = await fetchJson("/api/keys", { headers: { cookie } });
  const workspaceId = readString(
    readRecord(readiness.body.default_workspace).id,
  );
  assert(
    readiness.response.ok && Boolean(workspaceId),
    "billing_recovery_workspace_ready",
    {
      status: readiness.response.status,
      workspace_id: workspaceId,
    },
  );
  if (!workspaceId) throw new Error("default workspace unavailable");

  const created = await fetchJson("/api/keys", {
    body: JSON.stringify({
      allowedModels: model,
      name: `Billing recovery runtime ${Date.now()}`,
      requestsPerMinute: 60,
      workspaceId,
    }),
    headers: { cookie, "content-type": "application/json" },
    method: "POST",
  });
  keyLocator = readString(readRecord(created.body.created_key).id);
  plaintextKey = readString(created.body.plaintextKey);
  assert(
    created.response.ok &&
      Boolean(keyLocator) &&
      plaintextKey.startsWith("sk-agw"),
    "billing_recovery_scoped_key_created",
    { status: created.response.status },
  );
  if (!keyLocator || !plaintextKey) throw new Error("API key creation failed");

  const [keyRow] = await db
    .select({ id: apiKey.id })
    .from(apiKey)
    .where(and(eq(apiKey.userId, userId), eq(apiKey.keyHash, keyLocator)))
    .limit(1);
  assert(Boolean(keyRow?.id), "billing_recovery_key_resolves_db_fact");

  const introspection = await fetch(`${baseUrl}/api/v1/key`, {
    headers: { authorization: `Bearer ${plaintextKey}` },
  });
  assert(introspection.ok, "billing_recovery_wallet_initialized", {
    status: introspection.status,
  });
  await db
    .update(creditWallet)
    .set({ balanceMicroUsd: 0, updatedAt: new Date() })
    .where(eq(creditWallet.userId, userId));

  await fetch(`${fakeProviderOrigin}/__fixture/reset`, { method: "POST" });
  const before = await readFacts();
  const rejected = await requestCompletion();
  const rejectedBody = readRecord(await rejected.response.json());
  const rejectedError = readRecord(rejectedBody.error);
  const afterRejected = await readFacts();
  const recoveryKind = classifyFirstCallFailure({
    errorCode: readString(rejectedError.code),
    errorType: readString(rejectedError.type),
    httpStatus: rejected.response.status,
    message: readString(rejectedError.message),
  });
  const recoveryItems = buildFirstCallRecoveryItems({
    balanceMicroUsd: 0,
    copy: recoveryCopy,
    costEstimateMicroUsd: 1,
    recoveryKind,
  });
  const creditsRecovery = recoveryItems.find((item) => item.key === "credits");

  assert(
    rejected.response.status === 402 &&
      rejectedError.code === "insufficient_credits" &&
      rejectedError.type === "billing_error" &&
      rejected.response.headers.get("x-credits-balance-micro-usd") === "0",
    "billing_recovery_zero_balance_returns_402",
    { code: rejectedError.code, status: rejected.response.status },
  );
  assert(
    recoveryKind === "credits" &&
      creditsRecovery?.href === "/dashboard#billing" &&
      creditsRecovery.ready === false,
    "billing_recovery_402_routes_to_dashboard_billing",
    { href: creditsRecovery?.href, recovery_kind: recoveryKind },
  );
  assert(
    !rejected.generationId &&
      afterRejected.dispatches === before.dispatches &&
      afterRejected.debits === before.debits &&
      afterRejected.usageEvents === before.usageEvents,
    "billing_recovery_rejection_precedes_provider_usage_and_debit",
    {
      debit_delta: afterRejected.debits - before.debits,
      dispatch_delta: afterRejected.dispatches - before.dispatches,
      usage_delta: afterRejected.usageEvents - before.usageEvents,
    },
  );

  await grantCredits({
    amountMicroUsd: 1_000_000,
    description: "Controlled billing recovery top-up",
    externalId: `smoke_billing_recovery_${randomUUID()}`,
    userId,
  });
  const recovered = await requestCompletion();
  const recoveredBody = readRecord(await recovered.response.json());
  const afterRecovered = await readFacts();
  const [debit] = recovered.generationId
    ? await db
        .select({
          amountMicroUsd: creditLedger.amountMicroUsd,
          usageEventId: creditLedger.usageEventId,
        })
        .from(creditLedger)
        .where(eq(creditLedger.usageEventId, recovered.generationId))
        .limit(1)
    : [];
  const [wallet] = await db
    .select({ balanceMicroUsd: creditWallet.balanceMicroUsd })
    .from(creditWallet)
    .where(eq(creditWallet.userId, userId))
    .limit(1);

  assert(
    recovered.response.ok &&
      recoveredBody.object === "chat.completion" &&
      Boolean(recovered.generationId),
    "billing_recovery_top_up_allows_same_request",
    {
      generation_id: recovered.generationId,
      status: recovered.response.status,
    },
  );
  assert(
    afterRecovered.dispatches - afterRejected.dispatches === 1 &&
      afterRecovered.usageEvents - afterRejected.usageEvents === 1 &&
      afterRecovered.debits - afterRejected.debits === 1 &&
      debit?.usageEventId === recovered.generationId &&
      typeof debit.amountMicroUsd === "number" &&
      debit.amountMicroUsd < 0 &&
      wallet?.balanceMicroUsd === 1_000_000 + debit.amountMicroUsd,
    "billing_recovery_success_creates_one_generation_and_debit",
    {
      balance_micro_usd: wallet?.balanceMicroUsd,
      debit_micro_usd: debit?.amountMicroUsd,
      dispatch_delta: afterRecovered.dispatches - afterRejected.dispatches,
    },
  );
} catch (error) {
  assert(false, "billing_recovery_runtime_unhandled_error", {
    message: error instanceof Error ? error.message : String(error),
  });
} finally {
  if (cookie && keyLocator) {
    await fetch(`${baseUrl}/api/keys`, {
      body: JSON.stringify({ id: keyLocator }),
      headers: { cookie, "content-type": "application/json" },
      method: "DELETE",
    }).catch(() => undefined);
  }
  if (userId) {
    await deleteFixtureUsers([userId])
      .catch(() => undefined);
  }
  const [remainingWallet] = userId
    ? await db
        .select({ id: creditWallet.id })
        .from(creditWallet)
        .where(eq(creditWallet.userId, userId))
        .limit(1)
    : [];
  assert(!remainingWallet, "billing_recovery_runtime_rows_are_removed");
}

const failed = assertions.filter((assertion) => !assertion.passed);
const result = {
  assertions,
  object: "billing_recovery_runtime_smoke",
  ready: failed.length === 0,
  status: failed.length === 0 ? "passed" : "failed",
  summary: {
    failed_assertions: failed.length,
    passed_assertions: assertions.length - failed.length,
    total_assertions: assertions.length,
  },
};
process.stdout.write(
  `${emitJson ? JSON.stringify(result, null, 2) : result.status}\n`,
);
if (failed.length > 0) process.exitCode = 1;

function assert(passed: boolean, name: string, value?: unknown) {
  assertions.push({ name, passed, ...(value === undefined ? {} : { value }) });
}

async function requestCompletion() {
  const response = await fetch(`${baseUrl}/v1/chat/completions`, {
    body: JSON.stringify({
      messages: [{ content: "Verify billing recovery.", role: "user" }],
      model,
      stream: false,
    }),
    headers: {
      authorization: `Bearer ${plaintextKey}`,
      "content-type": "application/json",
    },
    method: "POST",
  });
  return {
    generationId: response.headers.get("x-generation-id"),
    response,
  };
}

async function readFacts() {
  const [[debits], [events], dispatches] = await Promise.all([
    db
      .select({ value: count() })
      .from(creditLedger)
      .where(
        and(eq(creditLedger.userId, userId), eq(creditLedger.type, "debit")),
      ),
    db
      .select({ value: count() })
      .from(usageEvent)
      .where(eq(usageEvent.userId, userId)),
    readProviderDispatches(),
  ]);
  return {
    debits: debits?.value ?? 0,
    dispatches,
    usageEvents: events?.value ?? 0,
  };
}

async function readProviderDispatches() {
  const response = await fetch(`${fakeProviderOrigin}/__fixture/stats`);
  return Number(
    readRecord(await response.json()).chat_completion_dispatches ?? 0,
  );
}

async function readSessionUserId(authCookie: string) {
  const session = await fetchJson("/api/auth/get-session", {
    headers: { cookie: authCookie },
  });
  const id = readString(readRecord(session.body.user).id);
  if (!session.response.ok || !id) throw new Error("session user unavailable");
  return id;
}

async function fetchJson(path: string, init?: RequestInit) {
  const response = await fetch(`${baseUrl}${path}`, init);
  const body = readRecord(await response.json());
  return { body, response };
}

function readRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readString(value: unknown) {
  return typeof value === "string" ? value : "";
}

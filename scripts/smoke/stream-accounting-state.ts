import { deleteFixtureUsers } from "../lib/delete-fixture-users";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

import { and, count, eq, or } from "drizzle-orm";

loadLocalEnvDefaults([".env.local", ".env"]);

if (process.env.NODE_ENV === "production") {
  throw new Error("Stream accounting state smoke refuses production.");
}
if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL is required for stream accounting state smoke.",
  );
}

const { db } = await import("#/db");
const { creditLedger, creditWallet, usageEvent, user } =
  await import("#/db/schema");
const { debitCredits, finalizeStreamingUsageBilling } =
  await import("#/lib/credits.server");
const { logUsageEvent } = await import("#/lib/usage.server");

const suffix = randomUUID();
const userId = `usr_stream_state_${suffix}`;
const walletId = `wallet_stream_state_${suffix}`;
const initialBalance = 7_000_000;
const assertions: Array<{ name: string; passed: boolean; value?: unknown }> =
  [];
const legacyEventIds = {
  finalized: `usage_stream_legacy_finalized_${suffix}`,
  nonstream: `usage_stream_legacy_nonstream_${suffix}`,
  pending: `usage_stream_legacy_pending_${suffix}`,
};
let pendingUsageEventId = "";
let quarantinedUsageEventId = "";

await cleanup();
try {
  const now = new Date();
  await db.insert(user).values({
    createdAt: now,
    email: `stream-state-${suffix}@example.test`,
    emailVerified: true,
    id: userId,
    name: "Stream accounting state smoke",
    updatedAt: now,
  });
  await db.insert(creditWallet).values({
    balanceMicroUsd: initialBalance,
    id: walletId,
    userId,
  });

  await db.insert(usageEvent).values([
    {
      errorMessage: "stream_accounting_pending",
      id: legacyEventIds.pending,
      model: "openai/gpt-4.1-mini",
      provider: "openai",
      statusCode: "200",
      streamed: true,
      streamAccountingState: null,
      userId,
    },
    {
      errorMessage: null,
      id: legacyEventIds.finalized,
      model: "openai/gpt-4.1-mini",
      provider: "openai",
      statusCode: "200",
      streamed: true,
      streamAccountingState: null,
      userId,
    },
    {
      errorMessage: null,
      id: legacyEventIds.nonstream,
      model: "openai/gpt-4.1-mini",
      provider: "openai",
      statusCode: "200",
      streamed: false,
      streamAccountingState: null,
      userId,
    },
  ]);
  const migration = spawnSync(
    process.execPath,
    ["scripts/apply-sql-migrations.mjs"],
    {
      cwd: process.cwd(),
      encoding: "utf8",
      env: {
        ...process.env,
        MIGRATION_FILES: "0067_stream_accounting_state.sql",
      },
    },
  );
  const legacyRows = await db
    .select({
      id: usageEvent.id,
      state: usageEvent.streamAccountingState,
    })
    .from(usageEvent)
    .where(
      or(
        eq(usageEvent.id, legacyEventIds.pending),
        eq(usageEvent.id, legacyEventIds.finalized),
        eq(usageEvent.id, legacyEventIds.nonstream),
      ),
    );
  record(
    "legacy_backfill_migrates_historical_rows",
    migration.status === 0 &&
      legacyRows.find((row) => row.id === legacyEventIds.pending)?.state ===
        "pending" &&
      legacyRows.find((row) => row.id === legacyEventIds.finalized)?.state ===
        "finalized" &&
      legacyRows.find((row) => row.id === legacyEventIds.nonstream)?.state ===
        null,
    {
      migrationStatus: migration.status,
      rows: legacyRows,
      stderr: migration.stderr.trim() || null,
    },
  );

  pendingUsageEventId = (
    await logUsageEvent({
      errorMessage: null,
      isByok: false,
      model: "openai/gpt-4.1-mini",
      provider: "openai",
      statusCode: 200,
      streamed: true,
      streamAccountingState: "pending",
      userId,
    })
  ).id;
  const pending = await readUsage(pendingUsageEventId);
  record(
    "pending_state_is_a_server_fact",
    pending?.streamAccountingState === "pending" &&
      pending.errorMessage === null &&
      pending.streamAccountingClosedAt === null,
    pending,
  );

  const beforeGenericDebit = await readMoneyFacts(pendingUsageEventId);
  const pendingDebitError = await captureError(() =>
    debitCredits({
      amountMicroUsd: 11,
      description: "Generic pending stream debit",
      usageEventId: pendingUsageEventId,
      userId,
    }),
  );
  const afterGenericDebit = await readMoneyFacts(pendingUsageEventId);
  record(
    "generic_debit_cannot_bypass_pending_state",
    pendingDebitError ===
      "Streaming usage must be settled by the streaming finalizer." &&
      sameMoneyFacts(beforeGenericDebit, afterGenericDebit),
    { error: pendingDebitError, facts: afterGenericDebit },
  );

  const finalizerInput = {
    completionTokens: 3,
    costMicroUsd: 11,
    errorMessage: null,
    finishReason: "stop",
    isByok: false,
    latencyMs: 10,
    promptTokens: 5,
    statusCode: 200,
    totalTokens: 8,
    usageEventId: pendingUsageEventId,
    userId,
  };
  const settlements = await Promise.all(
    Array.from({ length: 8 }, () =>
      finalizeStreamingUsageBilling(finalizerInput),
    ),
  );
  const debited = settlements.filter((settlement) => settlement.debited);
  const replayed = settlements.filter((settlement) => !settlement.debited);
  const finalizedFacts = await readMoneyFacts(pendingUsageEventId);
  record(
    "concurrent_finalizers_debit_exactly_once",
    debited.length === 1 &&
      replayed.length === 7 &&
      finalizedFacts.debitCount === 1 &&
      finalizedFacts.balanceMicroUsd === initialBalance - 11,
    { debited: debited.length, replayed: replayed.length, finalizedFacts },
  );

  const finalized = await readUsage(pendingUsageEventId);
  record(
    "finalized_state_closes_with_exact_usage",
    finalized?.streamAccountingState === "finalized" &&
      finalized.streamAccountingClosedAt instanceof Date &&
      finalized.errorMessage === null &&
      finalized.promptTokens === 5 &&
      finalized.completionTokens === 3 &&
      finalized.totalTokens === 8 &&
      finalized.costMicroUsd === 11 &&
      finalized.finishReason === "stop" &&
      finalizedFacts.ledgerAmountMicroUsd === -11 &&
      finalizedFacts.ledgerBalanceAfterMicroUsd === initialBalance - 11,
    { finalized, finalizedFacts },
  );

  const beforeReplay = await readMoneyFacts(pendingUsageEventId);
  const replay = await finalizeStreamingUsageBilling(finalizerInput);
  const afterReplay = await readMoneyFacts(pendingUsageEventId);
  record(
    "replay_is_idempotent",
    replay.debited === false && sameMoneyFacts(beforeReplay, afterReplay),
    { afterReplay, replay },
  );
  const finalizedDebitError = await captureError(() =>
    debitCredits({
      amountMicroUsd: 11,
      description: "Generic finalized stream debit",
      usageEventId: pendingUsageEventId,
      userId,
    }),
  );
  const afterFinalizedDebit = await readMoneyFacts(pendingUsageEventId);
  record(
    "finalized_stream_rejects_generic_debit",
    finalizedDebitError ===
      "Streaming usage must be settled by the streaming finalizer." &&
      sameMoneyFacts(afterReplay, afterFinalizedDebit),
    { error: finalizedDebitError, facts: afterFinalizedDebit },
  );

  quarantinedUsageEventId = `usage_stream_quarantined_${suffix}`;
  await db.insert(usageEvent).values({
    errorMessage: null,
    id: quarantinedUsageEventId,
    model: "openai/gpt-4.1-mini",
    provider: "openai",
    statusCode: "200",
    streamed: true,
    streamAccountingState: "quarantined",
    userId,
  });
  const quarantineBefore = await readMoneyFacts(quarantinedUsageEventId);
  const quarantinedDebitError = await captureError(() =>
    debitCredits({
      amountMicroUsd: 11,
      description: "Generic quarantined stream debit",
      usageEventId: quarantinedUsageEventId,
      userId,
    }),
  );
  const quarantinedFinalizerError = await captureError(() =>
    finalizeStreamingUsageBilling({
      ...finalizerInput,
      usageEventId: quarantinedUsageEventId,
    }),
  );
  const quarantineAfter = await readMoneyFacts(quarantinedUsageEventId);
  record(
    "quarantined_stream_cannot_be_debited_or_finalized",
    quarantinedDebitError ===
      "Quarantined streaming usage cannot be debited." &&
      quarantinedFinalizerError ===
        "Quarantined streaming usage cannot be finalized." &&
      sameMoneyFacts(quarantineBefore, quarantineAfter),
    {
      debitError: quarantinedDebitError,
      finalizerError: quarantinedFinalizerError,
      facts: quarantineAfter,
    },
  );

  const failed = assertions.filter((assertion) => !assertion.passed);
  console.log(
    JSON.stringify(
      {
        assertions,
        object: "stream_accounting_state_smoke",
        status: failed.length === 0 ? "passed" : "failed",
      },
      null,
      process.argv.includes("--json") ? 2 : 0,
    ),
  );
  if (failed.length > 0) process.exitCode = 1;
} finally {
  await cleanup();
}

async function readUsage(id: string) {
  const [row] = await db
    .select({
      completionTokens: usageEvent.completionTokens,
      costMicroUsd: usageEvent.costMicroUsd,
      errorMessage: usageEvent.errorMessage,
      finishReason: usageEvent.finishReason,
      promptTokens: usageEvent.promptTokens,
      streamAccountingClosedAt: usageEvent.streamAccountingClosedAt,
      streamAccountingState: usageEvent.streamAccountingState,
      totalTokens: usageEvent.totalTokens,
    })
    .from(usageEvent)
    .where(eq(usageEvent.id, id))
    .limit(1);
  return row;
}

async function readMoneyFacts(usageEventId: string) {
  const [wallet] = await db
    .select({ balanceMicroUsd: creditWallet.balanceMicroUsd })
    .from(creditWallet)
    .where(eq(creditWallet.userId, userId))
    .limit(1);
  const [debitCount] = await db
    .select({ value: count() })
    .from(creditLedger)
    .where(
      and(
        eq(creditLedger.usageEventId, usageEventId),
        eq(creditLedger.type, "debit"),
      ),
    );
  const [ledger] = await db
    .select({
      amountMicroUsd: creditLedger.amountMicroUsd,
      balanceAfterMicroUsd: creditLedger.balanceAfterMicroUsd,
    })
    .from(creditLedger)
    .where(
      and(
        eq(creditLedger.usageEventId, usageEventId),
        eq(creditLedger.type, "debit"),
      ),
    )
    .limit(1);
  return {
    balanceMicroUsd: wallet?.balanceMicroUsd ?? null,
    debitCount: debitCount?.value ?? 0,
    ledgerAmountMicroUsd: ledger?.amountMicroUsd ?? null,
    ledgerBalanceAfterMicroUsd: ledger?.balanceAfterMicroUsd ?? null,
  };
}

function sameMoneyFacts(
  first: Awaited<ReturnType<typeof readMoneyFacts>>,
  second: Awaited<ReturnType<typeof readMoneyFacts>>,
) {
  return JSON.stringify(first) === JSON.stringify(second);
}

async function captureError(operation: () => Promise<unknown>) {
  try {
    await operation();
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

async function cleanup() {
  await deleteFixtureUsers([userId]);
}

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, value });
}

function loadLocalEnvDefaults(files: Array<string>) {
  for (const file of files) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) {
        continue;
      }
      const separator = trimmed.indexOf("=");
      const key = trimmed.slice(0, separator).trim();
      let value = trimmed.slice(separator + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = value;
    }
  }
}

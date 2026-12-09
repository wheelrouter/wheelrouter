import { deleteFixtureUsers } from "../lib/delete-fixture-users";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

import { count, eq, inArray } from "drizzle-orm";

loadLocalEnvDefaults([".env.local", ".env"]);

if (process.env.NODE_ENV === "production") {
  throw new Error("Stream accounting audit smoke refuses production.");
}

const { db } = await import("#/db");
const { creditLedger, creditWallet, usageEvent, user } =
  await import("#/db/schema");
const { auditOldPendingStreamingUsage } =
  await import("#/lib/stream-accounting-audit.server");

const suffix = randomUUID();
const userId = `usr_stream_audit_${suffix}`;
const eventIds = {
  finalized: `usage_stream_finalized_${suffix}`,
  legacy: `usage_stream_legacy_${suffix}`,
  recent: `usage_stream_recent_${suffix}`,
  old: `usage_stream_old_${suffix}`,
};
const initialBalance = 7_000_000;
const assertions: Array<{ name: string; passed: boolean; value?: unknown }> =
  [];

await cleanup();
try {
  const now = new Date();
  const oldAt = new Date(now.getTime() - 60 * 60_000);
  await db.insert(user).values({
    createdAt: now,
    email: `stream-audit-${suffix}@example.test`,
    emailVerified: true,
    id: userId,
    name: "Stream accounting audit smoke",
    updatedAt: now,
  });
  await db.insert(creditWallet).values({
    balanceMicroUsd: initialBalance,
    id: `wallet_stream_audit_${suffix}`,
    userId,
  });
  await db.insert(usageEvent).values([
    pendingEvent(eventIds.old, oldAt),
    pendingEvent(eventIds.recent, now),
    {
      ...pendingEvent(eventIds.legacy, oldAt),
      errorMessage: "stream_accounting_pending",
      streamAccountingState: null,
    },
    {
      ...pendingEvent(eventIds.finalized, oldAt),
      completionTokens: 3,
      costMicroUsd: 11,
      errorMessage: null,
      finishReason: "stop",
      promptTokens: 5,
      totalTokens: 8,
      streamAccountingState: "finalized",
    },
  ]);

  const beforeRows = await usageRows();
  const ledgerBefore = await ledgerCount();
  const cutoff = new Date(now.getTime() - 15 * 60_000);
  const [first, replay] = await Promise.all([
    auditOldPendingStreamingUsage({ before: cutoff }),
    auditOldPendingStreamingUsage({ before: cutoff }),
  ]);
  const afterRows = await usageRows();
  const [wallet] = await db
    .select({ balanceMicroUsd: creditWallet.balanceMicroUsd })
    .from(creditWallet)
    .where(eq(creditWallet.userId, userId))
    .limit(1);
  const ledgerAfter = await ledgerCount();

  record(
    "old_pending_is_reported_as_candidate",
    first.candidates.some((candidate) => candidate.id === eventIds.old),
  );
  record(
    "legacy_pending_is_reported_during_rolling_deploy",
    first.candidates.some((candidate) => candidate.id === eventIds.legacy),
  );
  record(
    "recent_pending_is_not_reported",
    !first.candidates.some((candidate) => candidate.id === eventIds.recent),
  );
  record(
    "finalized_stream_is_not_reported",
    !first.candidates.some((candidate) => candidate.id === eventIds.finalized),
  );
  record(
    "audit_replay_is_deterministic",
    JSON.stringify(first) === JSON.stringify(replay),
  );
  record(
    "audit_never_changes_usage_facts",
    JSON.stringify(beforeRows) === JSON.stringify(afterRows),
  );
  record(
    "audit_never_changes_wallet_or_ledger",
    wallet?.balanceMicroUsd === initialBalance && ledgerAfter === ledgerBefore,
    {
      ledger_delta: ledgerAfter - ledgerBefore,
      wallet_balance: wallet?.balanceMicroUsd ?? null,
    },
  );

  const failed = assertions.filter((assertion) => !assertion.passed);
  console.log(
    JSON.stringify(
      {
        assertions,
        object: "stream_accounting_audit_smoke",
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

function pendingEvent(id: string, createdAt: Date) {
  return {
    createdAt,
    errorMessage: null,
    id,
    model: "openai/gpt-4.1-mini",
    provider: "openai",
    statusCode: "200",
    streamed: true,
    streamAccountingState: "pending",
    userId,
  };
}

async function usageRows() {
  return db
    .select()
    .from(usageEvent)
    .where(inArray(usageEvent.id, Object.values(eventIds)))
    .orderBy(usageEvent.id);
}

async function ledgerCount() {
  const [row] = await db
    .select({ value: count() })
    .from(creditLedger)
    .where(eq(creditLedger.userId, userId));
  return row?.value ?? 0;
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
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("="))
        continue;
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

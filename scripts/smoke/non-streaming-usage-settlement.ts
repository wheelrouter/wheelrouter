import { deleteFixtureUsers } from "../lib/delete-fixture-users";
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";

import { db } from "../../src/db/index.ts";
import {
  creditLedger,
  creditWallet,
  usageEvent,
  user,
} from "../../src/db/schema.ts";
import { settleNonStreamingUsageBilling } from "../../src/lib/credits.server.ts";

type Assertion = { name: string; passed: boolean; value?: unknown };

const suffix = randomUUID();
const billedUserId = `non_stream_settlement_${suffix}`;
const rollbackUserId = `non_stream_rollback_${suffix}`;
const billedUsageId = `non_stream_usage_${suffix}`;
const rollbackUsageId = `non_stream_rollback_usage_${suffix}`;
const initialBalanceMicroUsd = 5_000_000;
const costMicroUsd = 321;
const assertions: Assertion[] = [];

await cleanup();
try {
  const now = new Date();
  await db.insert(user).values([
    {
      createdAt: now,
      email: `${billedUserId}@example.test`,
      emailVerified: true,
      id: billedUserId,
      name: "Non-streaming settlement smoke",
      updatedAt: now,
    },
    {
      createdAt: now,
      email: `${rollbackUserId}@example.test`,
      emailVerified: true,
      id: rollbackUserId,
      name: "Non-streaming rollback smoke",
      updatedAt: now,
    },
  ]);
  await db.insert(creditWallet).values({
    balanceMicroUsd: initialBalanceMicroUsd,
    id: `wallet_${suffix}`,
    userId: billedUserId,
  });

  const usage = {
    completionTokens: 3,
    costMicroUsd,
    id: billedUsageId,
    isByok: false,
    model: "smoke/non-streaming",
    promptTokens: 5,
    provider: "smoke",
    statusCode: 200,
    streamed: false,
    totalTokens: 8,
    userId: billedUserId,
  } as const;
  await settleNonStreamingUsageBilling({
    amountMicroUsd: costMicroUsd,
    description: "Non-streaming settlement smoke",
    usage,
  });
  const first = await readFacts(billedUserId, billedUsageId);
  assert(
    first.usageCount === 1 &&
      first.debitCount === 1 &&
      first.debitAmountMicroUsd === -costMicroUsd &&
      first.walletBalanceMicroUsd === initialBalanceMicroUsd - costMicroUsd,
    "first_settlement_commits_usage_wallet_and_debit",
    first,
  );

  await settleNonStreamingUsageBilling({
    amountMicroUsd: costMicroUsd,
    description: "Non-streaming settlement replay",
    usage,
  });
  const replay = await readFacts(billedUserId, billedUsageId);
  assert(
    JSON.stringify(replay) === JSON.stringify(first),
    "matching_replay_is_idempotent",
    replay,
  );

  let mutationError = "";
  try {
    await settleNonStreamingUsageBilling({
      amountMicroUsd: costMicroUsd + 1,
      description: "Non-streaming settlement mutated replay",
      usage: { ...usage, costMicroUsd: costMicroUsd + 1 },
    });
  } catch (error) {
    mutationError = error instanceof Error ? error.message : String(error);
  }
  const afterMutation = await readFacts(billedUserId, billedUsageId);
  assert(
    mutationError === "Non-streaming settlement replay does not match usage." &&
      JSON.stringify(afterMutation) === JSON.stringify(first),
    "mutated_replay_is_rejected_without_fact_changes",
    { facts: afterMutation, mutationError },
  );

  let ownershipReplayError = "";
  try {
    await settleNonStreamingUsageBilling({
      amountMicroUsd: costMicroUsd,
      description: "Non-streaming settlement ownership mutation",
      usage: { ...usage, workspaceId: "different-workspace" },
    });
  } catch (error) {
    ownershipReplayError = error instanceof Error ? error.message : String(error);
  }
  const afterOwnershipMutation = await readFacts(billedUserId, billedUsageId);
  assert(
    ownershipReplayError ===
      "Non-streaming settlement replay does not match usage." &&
      JSON.stringify(afterOwnershipMutation) === JSON.stringify(first),
    "ownership_mutated_replay_is_rejected_without_fact_changes",
    { facts: afterOwnershipMutation, ownershipReplayError },
  );

  let rollbackError = "";
  try {
    await settleNonStreamingUsageBilling({
      amountMicroUsd: 77,
      description: "Non-streaming settlement rollback",
      usage: {
        ...usage,
        costMicroUsd: 77,
        id: rollbackUsageId,
        userId: rollbackUserId,
      },
    });
  } catch (error) {
    rollbackError = error instanceof Error ? error.message : String(error);
  }
  const rolledBack = await readFacts(rollbackUserId, rollbackUsageId);
  assert(
    rollbackError === "Credit wallet does not exist." &&
      rolledBack.usageCount === 0 &&
      rolledBack.debitCount === 0 &&
      rolledBack.walletBalanceMicroUsd === null,
    "missing_wallet_rolls_back_usage_and_debit",
    { facts: rolledBack, rollbackError },
  );
} finally {
  await cleanup();
}

const failed = assertions.filter((assertion) => !assertion.passed);
console.log(
  JSON.stringify(
    {
      assertions,
      object: "non_streaming_usage_settlement_smoke",
      ready: failed.length === 0,
      summary: {
        failed: failed.length,
        passed: assertions.length - failed.length,
        total: assertions.length,
      },
    },
    null,
    2,
  ),
);
if (failed.length > 0) process.exitCode = 1;

function assert(passed: boolean, name: string, value?: unknown) {
  assertions.push({ name, passed, value });
}

async function cleanup() {
  await deleteFixtureUsers([billedUserId, rollbackUserId]);
}

async function readFacts(userId: string, usageEventId: string) {
  const usageRows = await db
    .select({ id: usageEvent.id })
    .from(usageEvent)
    .where(eq(usageEvent.id, usageEventId));
  const debitRows = await db
    .select({ amountMicroUsd: creditLedger.amountMicroUsd })
    .from(creditLedger)
    .where(
      and(
        eq(creditLedger.userId, userId),
        eq(creditLedger.usageEventId, usageEventId),
        eq(creditLedger.type, "debit"),
      ),
    );
  const [wallet] = await db
    .select({ balanceMicroUsd: creditWallet.balanceMicroUsd })
    .from(creditWallet)
    .where(eq(creditWallet.userId, userId))
    .limit(1);

  return {
    debitAmountMicroUsd: debitRows[0]?.amountMicroUsd ?? null,
    debitCount: debitRows.length,
    usageCount: usageRows.length,
    walletBalanceMicroUsd: wallet?.balanceMicroUsd ?? null,
  };
}

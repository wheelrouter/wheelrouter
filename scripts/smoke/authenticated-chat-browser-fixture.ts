import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";

const databaseUrl = process.env.AUTHENTICATED_CHAT_BROWSER_DATABASE_URL?.trim() ||
  "postgresql://postgres@127.0.0.1:55479/wheelrouter_local_preview";
const action = process.env.AUTHENTICATED_CHAT_BROWSER_FIXTURE_ACTION;
const email = process.env.AUTHENTICATED_CHAT_BROWSER_FIXTURE_EMAIL?.trim();
const userId = process.env.AUTHENTICATED_CHAT_BROWSER_FIXTURE_USER_ID?.trim();
const password = process.env.AUTHENTICATED_CHAT_BROWSER_FIXTURE_PASSWORD;

assertLocalTestDatabase(databaseUrl);
process.env.DATABASE_URL = databaseUrl;

const [{ db }, { account, creditLedger, usageEvent, user }, { deleteFixtureUsers }, { hashPassword }] =
  await Promise.all([
    import("#/db"),
    import("#/db/schema"),
    import("../lib/delete-fixture-users"),
    import("better-auth/crypto"),
  ]);

if (action === "create") {
  if (!email || !userId || !password) {
    throw new Error("Creating the browser fixture requires email, user ID, and password.");
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(user).values({
      createdAt: now,
      email,
      emailVerified: true,
      id: userId,
      name: "Authenticated Chat Browser E2E",
      updatedAt: now,
    });
    await tx.insert(account).values({
      accountId: userId,
      createdAt: now,
      id: randomUUID(),
      password: await hashPassword(password),
      providerId: "credential",
      updatedAt: now,
      userId,
    });
  });

  process.stdout.write(`${JSON.stringify({ action, email, user_id: userId })}\n`);
} else if (action === "snapshot") {
  if (!userId) {
    throw new Error("Reading the browser fixture snapshot requires a user ID.");
  }
  const usageRows = await db
    .select({
      costMicroUsd: usageEvent.costMicroUsd,
      id: usageEvent.id,
      statusCode: usageEvent.statusCode,
      totalTokens: usageEvent.totalTokens,
    })
    .from(usageEvent)
    .where(eq(usageEvent.userId, userId));
  const ledgerRows = await db
    .select({
      amountMicroUsd: creditLedger.amountMicroUsd,
      type: creditLedger.type,
      usageEventId: creditLedger.usageEventId,
    })
    .from(creditLedger)
    .where(eq(creditLedger.userId, userId));
  process.stdout.write(`${JSON.stringify({
    action,
    debit_rows: ledgerRows.filter((row) => row.type === "debit"),
    usage_rows: usageRows,
    user_id: userId,
  })}\n`);
} else if (action === "cleanup") {
  if (!userId) {
    throw new Error("Cleaning the browser fixture requires a user ID.");
  }

  await deleteFixtureUsers([userId]);
  const remaining = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (remaining.length > 0) {
    throw new Error("Authenticated Chat browser fixture cleanup left a user row behind.");
  }
  process.stdout.write(`${JSON.stringify({ action, removed: true, user_id: userId })}\n`);
} else {
  throw new Error("Set AUTHENTICATED_CHAT_BROWSER_FIXTURE_ACTION to create, snapshot, or cleanup.");
}

// This helper is launched synchronously by the browser smoke. Close the
// process-local pool so each snapshot returns immediately instead of waiting
// for node-postgres' idle timeout on every polling attempt.
await (globalThis as typeof globalThis & {
  pool?: { end: () => Promise<void> };
}).pool?.end();

function assertLocalTestDatabase(value: string) {
  const url = new URL(value);
  const databaseName = url.pathname.slice(1).toLowerCase();
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "::1"].includes(url.hostname) ||
    (!databaseName.includes("test") && !databaseName.includes("preview"))
  ) {
    throw new Error(
      "Authenticated Chat browser fixture requires a loopback PostgreSQL test or preview database.",
    );
  }
}

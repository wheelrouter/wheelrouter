import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";

const databaseUrl =
  process.env.BILLING_RECOVERY_BROWSER_DATABASE_URL?.trim() ??
  "postgresql://postgres@127.0.0.1:55479/wheelrouter_local_preview";
const action = process.env.BILLING_RECOVERY_BROWSER_FIXTURE_ACTION;
const email = process.env.BILLING_RECOVERY_BROWSER_FIXTURE_EMAIL?.trim();
const password = process.env.BILLING_RECOVERY_BROWSER_FIXTURE_PASSWORD;
const userId = process.env.BILLING_RECOVERY_BROWSER_FIXTURE_USER_ID?.trim();

assertDisposableDatabase(databaseUrl);
process.env.DATABASE_URL = databaseUrl;

const [
  { db },
  { account, creditWallet, user },
  { deleteFixtureUsers },
  { hashPassword },
] = await Promise.all([
  import("#/db"),
  import("#/db/schema"),
  import("../lib/delete-fixture-users"),
  import("better-auth/crypto"),
]);

if (action === "create") {
  if (!email || !password || !userId) {
    throw new Error(
      "Creating the billing browser fixture requires email, password, and user ID.",
    );
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(user).values({
      createdAt: now,
      email,
      emailVerified: true,
      id: userId,
      name: "Billing Recovery Browser E2E",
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
    await tx.insert(creditWallet).values({
      autoTopUpAmountMicroUsd: 25_000_000,
      autoTopUpEnabled: true,
      balanceMicroUsd: 250_000,
      id: randomUUID(),
      lowBalanceAlertMicroUsd: 2_000_000,
      testBalanceMicroUsd: 250_000,
      userId,
    });
  });

  process.stdout.write(
    `${JSON.stringify({ action, email, user_id: userId })}\n`,
  );
} else if (action === "cleanup") {
  if (!userId) {
    throw new Error("Cleaning the billing browser fixture requires a user ID.");
  }

  await deleteFixtureUsers([userId]);
  const remaining = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (remaining.length > 0) {
    throw new Error("Billing browser fixture cleanup left a user row behind.");
  }
  process.stdout.write(
    `${JSON.stringify({ action, removed: true, user_id: userId })}\n`,
  );
} else {
  throw new Error(
    "Set BILLING_RECOVERY_BROWSER_FIXTURE_ACTION to create or cleanup.",
  );
}

function assertDisposableDatabase(value: string) {
  const url = new URL(value);
  const databaseName = decodeURIComponent(url.pathname.slice(1)).toLowerCase();
  const allowedName =
    databaseName === "wheelrouter_local_preview" ||
    /^(?:wheelrouter|agw|ai_gateway)[a-z0-9_-]*(?:_test|_preview)$/.test(databaseName);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "::1"].includes(url.hostname) ||
    url.search.length > 0 ||
    !allowedName
  ) {
    throw new Error(
      "Billing browser fixture requires a loopback PostgreSQL database explicitly named as an AI Gateway test or preview database.",
    );
  }
}

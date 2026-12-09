import { deleteFixtureUsers } from "../lib/delete-fixture-users";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

import { count, eq, inArray } from "drizzle-orm";

loadLocalEnvDefaults([".env.local", ".env"]);

if (process.env.NODE_ENV === "production") {
  throw new Error(
    "Generation billing ownership smoke refuses to run with NODE_ENV=production.",
  );
}

const { db } = await import("#/db");
const {
  apiKey,
  creditLedger,
  generationFeedback,
  usageEvent,
  user,
  workspace,
} = await import("#/db/schema");
const { handleGenerationFeedbackRequest } =
  await import("#/lib/ai/generation-feedback-api.server");
const { handleGenerationMetadataRequest } =
  await import("#/lib/ai/generation-metadata.server");
const { listCreditLedgerPageForRequest } = await import("#/lib/credits.server");

const suffix = randomUUID();
const fixture = {
  generationId: `gen_billing_ownership_${suffix}`,
  ledgerId: `ledger_billing_ownership_${suffix}`,
  unknownGenerationId: `gen_billing_unknown_${suffix}`,
  users: [
    {
      apiKeyId: `key_billing_owner_${suffix}`,
      plaintextKey: `sk-agw_billing_owner_${suffix}`,
      userId: `usr_billing_owner_${suffix}`,
      workspaceId: `ws_billing_owner_${suffix}`,
    },
    {
      apiKeyId: `key_billing_other_${suffix}`,
      plaintextKey: `sk-agw_billing_other_${suffix}`,
      userId: `usr_billing_other_${suffix}`,
      workspaceId: `ws_billing_other_${suffix}`,
    },
  ] as const,
};
const assertions: Array<{ name: string; passed: boolean }> = [];
const routeAttempts = [
  {
    model: "openai/gpt-4.1-mini",
    provider: "openai",
    reason: "rate_limited",
    status: 429,
  },
  {
    model: "openai/gpt-4.1-mini",
    provider: "openai-fallback",
    reason: "selected",
    status: 200,
  },
] as const;

await cleanup();
let cleanupError: unknown = null;

try {
  await seed();

  const [owner, other] = fixture.users;
  const missingAuth = await handleGenerationMetadataRequest(
    generationRequest(null, fixture.generationId),
  );
  record("generation_metadata_requires_bearer_key", missingAuth.status === 401);

  const ownerResponse = await handleGenerationMetadataRequest(
    generationRequest(owner.plaintextKey, fixture.generationId),
  );
  const ownerBody = (await ownerResponse.json()) as {
    data?: {
      id?: string;
      provider_responses?: Array<{
        model_permaslug?: string;
        provider_name?: string;
        status?: number;
      }> | null;
      route_attempts?: Array<{
        model?: string;
        provider?: string;
        reason?: string;
        status?: number;
      }>;
      total_cost_micro_usd?: number;
      workspace_id?: string | null;
    };
  };
  record(
    "owner_reads_exact_generation_metadata",
    ownerResponse.status === 200 &&
      ownerBody.data?.id === fixture.generationId &&
      ownerBody.data.workspace_id === owner.workspaceId &&
      ownerBody.data.total_cost_micro_usd === 123,
  );
  record(
    "generation_metadata_preserves_sanitized_route_attempt_order",
    JSON.stringify(ownerBody.data?.route_attempts) ===
      JSON.stringify(routeAttempts) &&
      JSON.stringify(ownerBody.data?.provider_responses) ===
        JSON.stringify([
          {
            model_permaslug: routeAttempts[0].model,
            provider_name: routeAttempts[0].provider,
            status: routeAttempts[0].status,
          },
          {
            model_permaslug: routeAttempts[1].model,
            provider_name: routeAttempts[1].provider,
            status: routeAttempts[1].status,
          },
        ]),
  );

  const otherResponse = await handleGenerationMetadataRequest(
    generationRequest(other.plaintextKey, fixture.generationId),
  );
  const otherBody = (await otherResponse.json()) as {
    error?: { code?: string };
  };
  record(
    "other_account_cannot_read_generation_metadata",
    otherResponse.status === 404 &&
      otherBody.error?.code === "generation_not_found",
  );

  const unknownResponse = await handleGenerationMetadataRequest(
    generationRequest(owner.plaintextKey, fixture.unknownGenerationId),
  );
  record(
    "unknown_generation_metadata_returns_404",
    unknownResponse.status === 404,
  );

  const feedbackResponse = await handleGenerationFeedbackRequest(
    feedbackRequest(owner.plaintextKey, fixture.generationId, {
      category: "incorrect_response",
      comment: "  Expected a source citation.  ",
    }),
  );
  const feedbackBody = (await feedbackResponse.json()) as {
    data?: { success?: boolean };
  };
  const [feedbackRow] = await db
    .select({
      apiKeyId: generationFeedback.apiKeyId,
      category: generationFeedback.category,
      comment: generationFeedback.comment,
      generationId: generationFeedback.generationId,
      userId: generationFeedback.userId,
    })
    .from(generationFeedback)
    .where(eq(generationFeedback.generationId, fixture.generationId));
  record(
    "management_key_persists_account_scoped_generation_feedback",
    feedbackResponse.status === 200 &&
      feedbackBody.data?.success === true &&
      feedbackRow?.apiKeyId === owner.apiKeyId &&
      feedbackRow?.category === "incorrect_response" &&
      feedbackRow?.comment === "Expected a source citation." &&
      feedbackRow?.generationId === fixture.generationId &&
      feedbackRow?.userId === owner.userId,
  );

  const crossAccountFeedbackResponse = await handleGenerationFeedbackRequest(
    feedbackRequest(other.plaintextKey, fixture.generationId, {
      category: "other",
    }),
  );
  const crossAccountFeedbackBody =
    (await crossAccountFeedbackResponse.json()) as {
      error?: { code?: number; message?: string };
    };
  record(
    "other_account_cannot_submit_generation_feedback",
    crossAccountFeedbackResponse.status === 404 &&
      crossAccountFeedbackBody.error?.code === 404 &&
      crossAccountFeedbackBody.error.message === "Generation not found.",
  );

  await db
    .update(apiKey)
    .set({ canManageKeys: false })
    .where(eq(apiKey.id, owner.apiKeyId));
  const inferenceKeyFeedbackResponse = await handleGenerationFeedbackRequest(
    feedbackRequest(owner.plaintextKey, fixture.generationId, {
      category: "latency",
    }),
  );
  const inferenceKeyFeedbackBody =
    (await inferenceKeyFeedbackResponse.json()) as {
      error?: { code?: number; message?: string };
    };
  record(
    "inference_key_cannot_submit_generation_feedback",
    inferenceKeyFeedbackResponse.status === 401 &&
      inferenceKeyFeedbackBody.error?.code === 401 &&
      inferenceKeyFeedbackBody.error.message ===
        "Only management keys can submit generation feedback.",
  );
  await db
    .update(apiKey)
    .set({ canManageKeys: true })
    .where(eq(apiKey.id, owner.apiKeyId));

  const ownerLedger = await listCreditLedgerPageForRequest(
    billingRequest(owner.plaintextKey),
    ledgerInput(fixture.generationId),
  );
  record(
    "owner_reads_exact_generation_debit",
    !(ownerLedger instanceof Response) &&
      ownerLedger.auth_type === "management_key" &&
      ownerLedger.account_user_id === owner.userId &&
      ownerLedger.data.length === 1 &&
      ownerLedger.data[0]?.id === fixture.ledgerId &&
      ownerLedger.data[0].usage_event_id === fixture.generationId &&
      ownerLedger.data[0].amount_micro_usd === -123,
  );

  const otherLedger = await listCreditLedgerPageForRequest(
    billingRequest(other.plaintextKey),
    ledgerInput(fixture.generationId),
  );
  record(
    "other_account_cannot_read_generation_debit",
    !(otherLedger instanceof Response) &&
      otherLedger.account_user_id === other.userId &&
      otherLedger.data.length === 0 &&
      otherLedger.total === 0,
  );

  const unknownLedger = await listCreditLedgerPageForRequest(
    billingRequest(owner.plaintextKey),
    ledgerInput(fixture.unknownGenerationId),
  );
  record(
    "unknown_generation_has_no_debit_evidence",
    !(unknownLedger instanceof Response) &&
      unknownLedger.data.length === 0 &&
      unknownLedger.total === 0,
  );
} finally {
  try {
    await cleanup();
  } catch (error) {
    cleanupError = error;
  }
}

record(
  "fixture_rows_are_removed",
  cleanupError === null && (await fixtureRowCount()) === 0,
);

const failures = assertions.filter((assertion) => !assertion.passed);
process.stdout.write(
  `${JSON.stringify({
    assertions,
    object: "generation_billing_ownership_smoke",
    status: failures.length === 0 ? "passed" : "failed",
    summary: {
      failed: failures.length,
      passed: assertions.length - failures.length,
      total: assertions.length,
    },
  })}\n`,
);
if (failures.length > 0) process.exitCode = 1;

async function seed() {
  const now = new Date();
  await db.insert(user).values(
    fixture.users.map((entry, index) => ({
      createdAt: now,
      email: `${entry.userId}@example.com`,
      emailVerified: true,
      id: entry.userId,
      image: null,
      name: index === 0 ? "Billing Owner Fixture" : "Billing Other Fixture",
      updatedAt: now,
    })),
  );
  await db.insert(workspace).values(
    fixture.users.map((entry, index) => ({
      createdAt: now,
      createdBy: entry.userId,
      id: entry.workspaceId,
      name: index === 0 ? "Billing Owner" : "Billing Other",
      slug: `billing-ownership-${index}-${suffix}`,
      userId: entry.userId,
    })),
  );
  await db.insert(apiKey).values(
    fixture.users.map((entry, index) => ({
      canManageKeys: true,
      id: entry.apiKeyId,
      keyHash: createHash("sha256").update(entry.plaintextKey).digest("hex"),
      keyLast4: entry.plaintextKey.slice(-4),
      keyPrefix: entry.plaintextKey.slice(0, 12),
      name: index === 0 ? "Billing owner key" : "Billing other key",
      userId: entry.userId,
      workspaceId: entry.workspaceId,
    })),
  );

  const owner = fixture.users[0];
  await db.insert(usageEvent).values({
    apiKeyId: owner.apiKeyId,
    completionTokens: 8,
    costMicroUsd: 123,
    createdAt: now,
    id: fixture.generationId,
    latencyMs: 42,
    model: "openai/gpt-4.1-mini",
    promptTokens: 4,
    provider: "openai",
    routeAttempts: JSON.stringify(routeAttempts),
    statusCode: "200",
    totalTokens: 12,
    userId: owner.userId,
    workspaceId: owner.workspaceId,
  });
  await db.insert(creditLedger).values({
    amountMicroUsd: -123,
    balanceAfterMicroUsd: 999_877,
    createdAt: now,
    description: "Generation billing ownership fixture",
    id: fixture.ledgerId,
    type: "debit",
    usageEventId: fixture.generationId,
    userId: owner.userId,
  });
}

function generationRequest(key: string | null, generationId: string) {
  const headers = key ? { authorization: `Bearer ${key}` } : undefined;
  return new Request(
    `https://gateway.example/api/v1/generation?id=${encodeURIComponent(generationId)}`,
    { headers },
  );
}

function feedbackRequest(
  key: string,
  generationId: string,
  input: { category: string; comment?: string },
) {
  return new Request("https://gateway.example/api/v1/generation/feedback", {
    body: JSON.stringify({
      category: input.category,
      comment: input.comment,
      generation_id: generationId,
    }),
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
    },
    method: "POST",
  });
}

function billingRequest(key: string) {
  return new Request("https://gateway.example/api/billing/ledger", {
    headers: { authorization: `Bearer ${key}` },
  });
}

function ledgerInput(generation: string) {
  return { generation, limit: 10, offset: 0, type: "debit" };
}

async function cleanup() {
  await deleteFixtureUsers(fixture.users.map((entry) => entry.userId));
}

async function fixtureRowCount() {
  const userIds = fixture.users.map((entry) => entry.userId);
  const [
    [users],
    [workspaces],
    [keys],
    [events],
    [ledgerRows],
    [feedbackRows],
  ] = await Promise.all([
    db.select({ value: count() }).from(user).where(inArray(user.id, userIds)),
    db
      .select({ value: count() })
      .from(workspace)
      .where(inArray(workspace.userId, userIds)),
    db
      .select({ value: count() })
      .from(apiKey)
      .where(inArray(apiKey.userId, userIds)),
    db
      .select({ value: count() })
      .from(usageEvent)
      .where(inArray(usageEvent.userId, userIds)),
    db
      .select({ value: count() })
      .from(creditLedger)
      .where(inArray(creditLedger.userId, userIds)),
    db
      .select({ value: count() })
      .from(generationFeedback)
      .where(inArray(generationFeedback.userId, userIds)),
  ]);

  return [users, workspaces, keys, events, ledgerRows, feedbackRows].reduce(
    (total, row) => total + (row?.value ?? 0),
    0,
  );
}

function record(name: string, passed: boolean) {
  assertions.push({ name, passed });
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

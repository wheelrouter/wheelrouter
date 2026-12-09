import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";

const baseUrl =
  process.env.GUARDRAIL_RUNTIME_ACCEPTANCE_BASE_URL?.trim() ||
  "http://127.0.0.1:3000";
const fakeProviderOrigin =
  process.env.GUARDRAIL_RUNTIME_ACCEPTANCE_FAKE_PROVIDER_ORIGIN?.trim() ||
  "http://127.0.0.1:3011";
const fixtureDatabaseUrl =
  process.env.GUARDRAIL_RUNTIME_ACCEPTANCE_DATABASE_URL?.trim() ||
  "postgresql://postgres@127.0.0.1:55479/wheelrouter_local_preview";

assertLoopbackUrl(baseUrl, "app");
assertLoopbackUrl(fakeProviderOrigin, "fake provider");
assertLocalTestDatabase(fixtureDatabaseUrl);
process.env.SMOKE_BASE_URL = baseUrl;
process.env.DATABASE_URL = fixtureDatabaseUrl;

const [
  { getAuthCookie },
  { db },
  {
    account,
    guardrail,
    guardrailMemberAssignment,
    usageEvent,
    user,
    workspace,
  },
  { deleteFixtureUsers },
  { hashPassword },
] = await Promise.all([
  import("./auth.ts"),
  import("#/db"),
  import("#/db/schema"),
  import("../lib/delete-fixture-users"),
  import("better-auth/crypto"),
]);

const suffix = randomUUID();
const fixture = {
  email: `guardrail-runtime-${suffix}@example.com`,
  guardrailId: `guardrail-runtime-${suffix}`,
  guardrailName: `Runtime provider block ${suffix}`,
  memberAssignmentId: `guardrail-member-${suffix}`,
  password: "!QAZ2wsx-Guardrail-Runtime",
  userId: `guardrail-user-${suffix}`,
};
const assertions: Assertion[] = [];
let generationId: string | null = null;
let runError: unknown = null;
let cleanupError: unknown = null;

try {
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(user).values({
      createdAt: now,
      email: fixture.email,
      emailVerified: true,
      id: fixture.userId,
      name: "Guardrail Runtime Acceptance",
      updatedAt: now,
    });
    await tx.insert(account).values({
      accountId: fixture.userId,
      createdAt: now,
      id: randomUUID(),
      password: await hashPassword(fixture.password),
      providerId: "credential",
      updatedAt: now,
      userId: fixture.userId,
    });
  });
  record("fixture_verified_account_created", true);

  const cookie = requireCookie(
    await getAuthCookie({
      authEmail: fixture.email,
      authPassword: fixture.password,
    }),
  );
  record("fixture_session_created", cookie.length > 0);

  // Reading the session-scoped catalog provisions the same default Workspace
  // and internal first-party key used by the real Chat UI.
  const catalogResponse = await fetch(`${baseUrl}/api/models/callable`, {
    headers: { cookie },
  });
  const catalogBody = asRecord(await readJsonOrText(catalogResponse));
  const callableModels = Array.isArray(catalogBody.data) ? catalogBody.data : [];
  record(
    "fixture_callable_model_ready",
    catalogResponse.ok &&
      callableModels.some(
        (value) => asRecord(value).id === "openai/gpt-4.1-mini",
      ),
    { count: callableModels.length, status: catalogResponse.status },
  );

  const [fixtureWorkspace] = await db
    .select({ id: workspace.id })
    .from(workspace)
    .where(eq(workspace.userId, fixture.userId))
    .limit(1);
  if (!fixtureWorkspace) {
    throw new Error("The authenticated fixture did not provision a Workspace.");
  }

  await db.transaction(async (tx) => {
    await tx.insert(guardrail).values({
      allowedProviders: JSON.stringify(["anthropic"]),
      createdAt: now,
      description: "Local-only runtime acceptance provider boundary.",
      id: fixture.guardrailId,
      name: fixture.guardrailName,
      userId: fixture.userId,
      workspaceId: fixtureWorkspace.id,
    });
    await tx.insert(guardrailMemberAssignment).values({
      assignedBy: fixture.userId,
      createdAt: now,
      guardrailId: fixture.guardrailId,
      id: fixture.memberAssignmentId,
      memberUserId: fixture.userId,
      userId: fixture.userId,
    });
  });
  record("guardrail_assigned_to_fixture_member", true, {
    guardrail_id: fixture.guardrailId,
    workspace_id: fixtureWorkspace.id,
  });

  const providerBefore = await readFakeProviderStats();
  const chatResponse = await fetch(`${baseUrl}/api/chat/completions`, {
    body: JSON.stringify({
      max_tokens: 16,
      messages: [{ content: "This request must stay local.", role: "user" }],
      model: "openai/gpt-4.1-mini",
      stream: false,
    }),
    headers: {
      "content-type": "application/json",
      cookie,
      origin: baseUrl,
    },
    method: "POST",
  });
  const chatBody = asRecord(await readJsonOrText(chatResponse));
  const errorBody = asRecord(chatBody.error);
  generationId = chatResponse.headers.get("x-generation-id")?.trim() || null;
  record(
    "assigned_guardrail_rejects_final_provider",
    chatResponse.status === 403 &&
      errorBody.code === "guardrail_provider_not_allowed",
    { code: errorBody.code ?? null, status: chatResponse.status },
  );
  record(
    "guardrail_response_exposes_policy_headers",
    chatResponse.headers.get("x-guardrail-id") === fixture.guardrailId &&
      chatResponse.headers.get("x-guardrail-name") === fixture.guardrailName,
    {
      guardrail_id: chatResponse.headers.get("x-guardrail-id"),
      guardrail_name: chatResponse.headers.get("x-guardrail-name"),
    },
  );
  record("guardrail_response_exposes_generation_id", Boolean(generationId), {
    generation_id: generationId,
  });
  if (!generationId) {
    throw new Error("The guardrail rejection did not expose x-generation-id.");
  }

  const { body: activityBody, response: activityResponse } = await pollJson(
    `${baseUrl}/api/activity/events?generation=${encodeURIComponent(generationId)}&limit=5&page=1`,
    cookie,
    (body) => Array.isArray(body.rows) && body.rows.length > 0,
  );
  const activityRows = Array.isArray(activityBody.rows) ? activityBody.rows : [];
  const activity = activityRows
    .map(asRecord)
    .find((row) => row.generationId === generationId);
  record(
    "activity_api_queries_guardrail_rejection",
    activityResponse.ok &&
      activity?.statusCode === "403" &&
      activity.errorMessage === "guardrail_provider_not_allowed" &&
      activity.totalTokens === 0 &&
      activity.costMicroUsd === 0,
    {
      cost_micro_usd: activity?.costMicroUsd ?? null,
      error: activity?.errorMessage ?? null,
      generation_id: activity?.generationId ?? null,
      status: activity?.statusCode ?? activityResponse.status,
      total_tokens: activity?.totalTokens ?? null,
    },
  );

  const [persistedRejection] = await db
    .select({
      costMicroUsd: usageEvent.costMicroUsd,
      errorMessage: usageEvent.errorMessage,
      id: usageEvent.id,
      statusCode: usageEvent.statusCode,
      totalTokens: usageEvent.totalTokens,
      userId: usageEvent.userId,
    })
    .from(usageEvent)
    .where(
      and(
        eq(usageEvent.id, generationId),
        eq(usageEvent.userId, fixture.userId),
      ),
    )
    .limit(1);
  record(
    "activity_rejection_is_persisted_for_fixture_user",
    persistedRejection?.statusCode === "403" &&
      persistedRejection.errorMessage === "guardrail_provider_not_allowed" &&
      persistedRejection.totalTokens === 0 &&
      persistedRejection.costMicroUsd === 0,
    persistedRejection ?? null,
  );

  const providerAfter = await readFakeProviderStats();
  record(
    "guardrail_rejection_prevents_fake_provider_dispatch",
    providerAfter.chatCompletionDispatches ===
      providerBefore.chatCompletionDispatches,
    {
      after: providerAfter.chatCompletionDispatches,
      before: providerBefore.chatCompletionDispatches,
    },
  );
} catch (error) {
  runError = error;
  record("runtime_path_completed", false, errorDiagnostic(error));
} finally {
  try {
    await deleteFixtureUsers([fixture.userId]);
  } catch (error) {
    cleanupError = error;
  }
}

const [[remainingUser], [remainingGuardrail], [remainingAssignment], remainingUsage] =
  await Promise.all([
    db.select({ id: user.id }).from(user).where(eq(user.id, fixture.userId)).limit(1),
    db
      .select({ id: guardrail.id })
      .from(guardrail)
      .where(eq(guardrail.id, fixture.guardrailId))
      .limit(1),
    db
      .select({ id: guardrailMemberAssignment.id })
      .from(guardrailMemberAssignment)
      .where(eq(guardrailMemberAssignment.id, fixture.memberAssignmentId))
      .limit(1),
    generationId
      ? db
          .select({ id: usageEvent.id })
          .from(usageEvent)
          .where(eq(usageEvent.id, generationId))
          .limit(1)
      : Promise.resolve([]),
  ]);
record(
  "all_runtime_fixtures_cleaned",
  !remainingUser &&
    !remainingGuardrail &&
    !remainingAssignment &&
    remainingUsage.length === 0 &&
    cleanupError === null,
  cleanupError
    ? errorDiagnostic(cleanupError)
    : {
        assignment: remainingAssignment?.id ?? null,
        guardrail: remainingGuardrail?.id ?? null,
        usage: remainingUsage[0]?.id ?? null,
        user: remainingUser?.id ?? null,
      },
);

const failures = assertions.filter((assertion) => !assertion.passed);
process.stdout.write(
  `${JSON.stringify({
    assertions,
    object: "guardrail_runtime_acceptance",
    runtime_error: runError ? errorDiagnostic(runError) : null,
    status: failures.length === 0 ? "passed" : "failed",
    summary: {
      failed: failures.length,
      passed: assertions.length - failures.length,
      total: assertions.length,
    },
  })}\n`,
);
if (failures.length > 0) process.exitCode = 1;

type Assertion = { name: string; passed: boolean; value?: unknown };

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, ...(value === undefined ? {} : { value }) });
}

function requireCookie(cookie: string | null): string {
  if (!cookie) throw new Error("Better Auth did not return a session cookie.");
  return cookie;
}

async function readFakeProviderStats() {
  const healthResponse = await fetch(`${fakeProviderOrigin}/health`);
  const healthBody = asRecord(await readJsonOrText(healthResponse));
  if (
    !healthResponse.ok ||
    healthBody.object !== "fake_openai_provider.health"
  ) {
    throw new Error("The configured provider is not the local fake OpenAI fixture.");
  }
  const response = await fetch(`${fakeProviderOrigin}/__fixture/stats`);
  const body = asRecord(await readJsonOrText(response));
  const chatCompletionDispatches = readNumber(body.chat_completion_dispatches);
  if (
    !response.ok ||
    body.object !== "fake_openai_provider.stats" ||
    chatCompletionDispatches === null
  ) {
    throw new Error("Could not read local fake provider dispatch statistics.");
  }
  return { chatCompletionDispatches };
}

async function pollJson(
  url: string,
  cookie: string,
  ready: (body: Record<string, unknown>) => boolean,
) {
  let response = new Response(null, { status: 503 });
  let body: Record<string, unknown> = {};
  for (let attempt = 0; attempt < 20; attempt += 1) {
    response = await fetch(url, { headers: { cookie } });
    body = asRecord(await readJsonOrText(response));
    if (response.ok && ready(body)) return { body, response };
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return { body, response };
}

async function readJsonOrText(response: Response): Promise<unknown> {
  const text = await response.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function assertLoopbackUrl(value: string, label: string) {
  const url = new URL(value);
  if (
    url.protocol !== "http:" ||
    !["localhost", "127.0.0.1", "::1"].includes(url.hostname)
  ) {
    throw new Error(
      `Guardrail runtime acceptance requires a plain-HTTP loopback ${label} URL.`,
    );
  }
}

function assertLocalTestDatabase(value: string) {
  const url = new URL(value);
  const databaseName = url.pathname.slice(1).toLowerCase();
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "::1"].includes(url.hostname) ||
    (!databaseName.includes("test") && !databaseName.includes("preview"))
  ) {
    throw new Error(
      "Guardrail runtime acceptance requires a loopback PostgreSQL test or preview database.",
    );
  }
}

function errorDiagnostic(error: unknown): Record<string, unknown> {
  return error instanceof Error
    ? { message: error.message, name: error.name }
    : { message: String(error) };
}

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";

const baseUrl = process.env.AUTHENTICATED_CHAT_E2E_BASE_URL?.trim() ||
  "http://127.0.0.1:3000";
const fakeProviderOrigin =
  process.env.AUTHENTICATED_CHAT_E2E_FAKE_PROVIDER_ORIGIN?.trim() ||
  "http://127.0.0.1:3011";
const fixtureDatabaseUrl =
  process.env.AUTHENTICATED_CHAT_E2E_DATABASE_URL?.trim() ||
  "postgresql://postgres@127.0.0.1:55479/wheelrouter_local_preview";

assertLoopbackUrl(baseUrl, "app");
assertLoopbackUrl(fakeProviderOrigin, "fake provider");
assertLocalTestDatabase(fixtureDatabaseUrl);
process.env.SMOKE_BASE_URL = baseUrl;
process.env.DATABASE_URL = fixtureDatabaseUrl;

const [
  { getAuthCookie },
  { db },
  { account, creditLedger, usageEvent, user },
  { deleteFixtureUsers },
  { hashPassword },
] =
  await Promise.all([
    import("./auth.ts"),
    import("#/db"),
    import("#/db/schema"),
    import("../lib/delete-fixture-users"),
    import("better-auth/crypto"),
  ]);

const suffix = randomUUID();
const email = `authenticated-chat-e2e-${suffix}@example.com`;
const assertions: Assertion[] = [];
let fixtureUserId: string | null = null;
let runError: unknown = null;
let cleanupError: unknown = null;

try {
  const providerBefore = await readFakeProviderStats();
  fixtureUserId = randomUUID();
  const password = "!QAZ2wsx-Authenticated-Chat-E2E";
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(user).values({
      createdAt: now,
      email,
      emailVerified: true,
      id: fixtureUserId!,
      name: "Authenticated Chat E2E",
      updatedAt: now,
    });
    await tx.insert(account).values({
      accountId: fixtureUserId!,
      createdAt: now,
      id: randomUUID(),
      password: await hashPassword(password),
      providerId: "credential",
      updatedAt: now,
      userId: fixtureUserId!,
    });
  });
  record("fixture_verified_account_created", true);

  const cookie = await getAuthCookie({
    authEmail: email,
    authPassword: password,
  });
  record("session_cookie_created", typeof cookie === "string" && cookie.length > 0);

  const [createdUser] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);
  fixtureUserId = createdUser?.id ?? null;
  record("fixture_session_user_persisted", Boolean(fixtureUserId));

  const sessionResponse = await fetch(`${baseUrl}/api/auth/get-session`, {
    headers: { cookie: requireCookie(cookie) },
  });
  const sessionBody = asRecord(await readJsonOrText(sessionResponse));
  record(
    "session_is_authenticated",
    sessionResponse.ok && asRecord(sessionBody.user).email === email,
    { status: sessionResponse.status },
  );

  const catalogResponse = await fetch(`${baseUrl}/api/models/callable`, {
    headers: { cookie: requireCookie(cookie) },
  });
  const catalogBody = asRecord(await readJsonOrText(catalogResponse));
  const callableModels = Array.isArray(catalogBody.data) ? catalogBody.data : [];
  const selectedModel = callableModels
    .map(asRecord)
    .find((model) => model.id === "openai/gpt-4.1-mini");
  record(
    "session_reads_callable_model",
    catalogResponse.ok && Boolean(selectedModel),
    {
      count: callableModels.length,
      source: catalogBody.source ?? null,
      status: catalogResponse.status,
    },
  );
  if (!selectedModel) {
    throw new Error("The local callable catalog does not expose openai/gpt-4.1-mini.");
  }

  const chatResponse = await fetch(`${baseUrl}/api/chat/completions`, {
    body: JSON.stringify({
      max_tokens: 32,
      messages: [
        {
          content: "Reply with one short local fixture greeting.",
          role: "user",
        },
      ],
      model: selectedModel.id,
      stream: true,
      stream_options: { include_usage: true },
    }),
    headers: {
      "content-type": "application/json",
      cookie: requireCookie(cookie),
      origin: baseUrl,
    },
    method: "POST",
  });
  const generationId = chatResponse.headers.get("x-generation-id");
  const streamText = await chatResponse.text();
  const stream = parseChatStream(streamText);
  record("session_chat_stream_status", chatResponse.ok, {
    status: chatResponse.status,
  });
  record(
    "session_chat_stream_content_type",
    chatResponse.headers.get("content-type")?.includes("text/event-stream") ===
      true,
  );
  record(
    "session_chat_stream_completed",
    stream.doneCount === 1 && stream.content.trim().length > 0,
    { content: stream.content, done_count: stream.doneCount },
  );
  record(
    "session_chat_stream_usage",
    stream.usage.prompt_tokens === 11 &&
      stream.usage.completion_tokens === 7 &&
      stream.usage.total_tokens === 18,
    { usage: stream.usage },
  );
  record("session_chat_generation_id", Boolean(generationId), {
    generation_id: generationId,
  });
  if (!generationId) {
    throw new Error("The streaming response did not include x-generation-id.");
  }

  const { response: activityResponse, body: activityBody } = await pollJson(
    `${baseUrl}/api/activity/events?generation=${encodeURIComponent(generationId)}&limit=5&page=1`,
    requireCookie(cookie),
    (body) => Array.isArray(body.rows) && body.rows.length > 0,
  );
  const activityRows = Array.isArray(activityBody.rows) ? activityBody.rows : [];
  const activity = activityRows.map(asRecord).find(
    (row) => row.generationId === generationId,
  );
  const [persistedUsage] = await db
    .select({ id: usageEvent.id, userId: usageEvent.userId })
    .from(usageEvent)
    .where(eq(usageEvent.id, generationId))
    .limit(1);
  record(
    "session_activity_links_streamed_usage",
    activityResponse.ok &&
      activity?.statusCode === "200" &&
      activity.totalTokens === 18,
    {
      generation_id: activity?.generationId ?? null,
      persisted_usage_user_matches: persistedUsage?.userId === fixtureUserId,
      status: activityResponse.status,
      total_tokens: activity?.totalTokens ?? null,
    },
  );

  const { response: ledgerResponse, body: ledgerBody } = await pollJson(
    `${baseUrl}/api/billing/ledger?type=debit&generation=${encodeURIComponent(generationId)}`,
    requireCookie(cookie),
    (body) => Array.isArray(body.data) && body.data.length > 0,
  );
  const ledgerRows = Array.isArray(ledgerBody.data) ? ledgerBody.data : [];
  const debit = asRecord(ledgerRows[0]);
  const [persistedDebit] = await db
    .select({ usageEventId: creditLedger.usageEventId })
    .from(creditLedger)
    .where(eq(creditLedger.usageEventId, generationId))
    .limit(1);
  const costMicroUsd = readNumber(activity?.costMicroUsd);
  record(
    "session_ledger_links_generation_cost",
    ledgerResponse.ok &&
      ledgerRows.length === 1 &&
      debit.usage_event_id === generationId &&
      debit.type === "debit" &&
      costMicroUsd !== null &&
      readNumber(debit.amount_micro_usd) === -costMicroUsd,
    {
      activity_cost_micro_usd: costMicroUsd,
      amount_micro_usd: readNumber(debit.amount_micro_usd),
      generation_id: debit.usage_event_id ?? null,
      persisted_debit: persistedDebit?.usageEventId ?? null,
      status: ledgerResponse.status,
    },
  );

  const providerAfter = await readFakeProviderStats();
  record(
    "stream_dispatched_once_to_local_fake_provider",
    providerAfter.chat_completion_dispatches ===
      providerBefore.chat_completion_dispatches + 1,
    {
      after: providerAfter.chat_completion_dispatches,
      before: providerBefore.chat_completion_dispatches,
    },
  );
} catch (error) {
  runError = error;
  record("runtime_path_completed", false, errorDiagnostic(error));
} finally {
  if (fixtureUserId) {
    try {
      await deleteFixtureUsers([fixtureUserId]);
    } catch (error) {
      cleanupError = error;
    }
  }
}

const [remainingUser] = await db
  .select({ id: user.id })
  .from(user)
  .where(eq(user.email, email))
  .limit(1);
record(
  "fixture_user_cleanup",
  !remainingUser && cleanupError === null,
  cleanupError
    ? errorDiagnostic(cleanupError)
    : { remaining_user_id: remainingUser?.id ?? null },
);

const failures = assertions.filter((assertion) => !assertion.passed);
process.stdout.write(
  `${JSON.stringify({
    assertions,
    object: "authenticated_chat_e2e_smoke",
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
  const health = await fetch(`${fakeProviderOrigin}/health`);
  const healthBody = asRecord(await readJsonOrText(health));
  if (!health.ok || healthBody.object !== "fake_openai_provider.health") {
    throw new Error("The configured provider is not the local fake OpenAI fixture.");
  }
  const response = await fetch(`${fakeProviderOrigin}/__fixture/stats`);
  const body = asRecord(await readJsonOrText(response));
  const dispatches = readNumber(body.chat_completion_dispatches);
  if (!response.ok || body.object !== "fake_openai_provider.stats" || dispatches === null) {
    throw new Error("Could not read local fake provider dispatch statistics.");
  }
  return { chat_completion_dispatches: dispatches };
}

function parseChatStream(text: string) {
  let content = "";
  let doneCount = 0;
  let usage: Record<string, unknown> = {};
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("data:")) continue;
    const payload = line.slice("data:".length).trim();
    if (payload === "[DONE]") {
      doneCount += 1;
      continue;
    }
    if (!payload) continue;
    try {
      const chunk = asRecord(JSON.parse(payload));
      for (const choice of Array.isArray(chunk.choices) ? chunk.choices : []) {
        const delta = asRecord(asRecord(choice).delta);
        if (typeof delta.content === "string") content += delta.content;
      }
      const candidateUsage = asRecord(chunk.usage);
      if (candidateUsage.total_tokens !== undefined) usage = candidateUsage;
    } catch {
      // Ignore SSE comments and non-JSON diagnostic lines.
    }
  }
  return { content, doneCount, usage };
}

async function readJsonOrText(response: Response): Promise<unknown> {
  const text = await response.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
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
  if (url.protocol !== "http:" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error(`Authenticated Chat smoke requires a plain-HTTP loopback ${label} URL.`);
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
      "Authenticated Chat smoke requires a loopback PostgreSQL test or preview database.",
    );
  }
}

function errorDiagnostic(error: unknown): Record<string, unknown> {
  return error instanceof Error
    ? { message: error.message, name: error.name }
    : { message: String(error) };
}

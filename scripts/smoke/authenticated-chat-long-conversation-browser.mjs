import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";

const baseUrl = (
  process.env.AUTHENTICATED_CHAT_BROWSER_BASE_URL ?? "http://127.0.0.1:3000"
).replace(/\/$/, "");
const fakeProviderOrigin = (
  process.env.AUTHENTICATED_CHAT_BROWSER_FAKE_PROVIDER_ORIGIN ??
  "http://127.0.0.1:3011"
).replace(/\/$/, "");
const databaseUrl =
  process.env.AUTHENTICATED_CHAT_BROWSER_DATABASE_URL ??
  "postgresql://postgres@127.0.0.1:55479/wheelrouter_local_preview";
const chromePath =
  process.env.PLAYWRIGHT_CHROME_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const playwrightPath = resolve(dirname(process.execPath), "..", "node_modules", "playwright");
const fixtureHelper = resolve("scripts/smoke/authenticated-chat-browser-fixture.ts");
const tsxPath = resolve("node_modules/.bin/tsx");
const modelId = "openai/gpt-4.1-mini";
const suffix = randomUUID();
const fixtureUserId = randomUUID();
const fixtureEmail = `authenticated-chat-long-${suffix}@example.com`;
const fixturePassword = "!QAZ2wsx-Authenticated-Chat-Long";
const prompts = [
  `Long conversation turn one ${suffix}`,
  `Long conversation turn two ${suffix}`,
  `Long conversation turn three ${suffix}`,
];

assertLoopbackUrl(baseUrl, "app");
assertLoopbackUrl(fakeProviderOrigin, "fake provider");
assertLocalTestDatabase(databaseUrl);
if (!existsSync(chromePath)) throw new Error(`Chrome executable not found: ${chromePath}`);
if (!existsSync(tsxPath)) throw new Error(`tsx executable not found: ${tsxPath}`);

const runtimeRequire = createRequire(import.meta.url);
const { chromium } = runtimeRequire(playwrightPath);
const assertions = [];
const requestMessages = [];
let roomsApiPath = "/api/chat/rooms";
let fixtureCreated = false;
let browser = null;
let runError = null;
let cleanupError = null;

try {
  runFixtureAction("create");
  fixtureCreated = true;
  record("verified_credential_fixture_created", true);

  const providerBefore = await readFakeProviderStats();
  browser = await chromium.launch({ executablePath: chromePath, headless: true });
  const context = await browser.newContext({ viewport: { height: 900, width: 1440 } });
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/api/chat/rooms") {
      roomsApiPath = `${url.pathname}${url.search}`;
    }
    if (request.method() !== "POST" || url.pathname !== "/api/chat/completions") return;
    try {
      const body = request.postDataJSON();
      requestMessages.push(Array.isArray(body?.messages) ? body.messages : []);
    } catch {
      requestMessages.push([]);
    }
  });

  await page.goto(`${baseUrl}/login?locale=en`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  await page.locator('input[name="email"]').fill(fixtureEmail);
  await page.locator('input[name="password"]').fill(fixturePassword);
  await page.locator('.auth-entry-form button[type="submit"]').click();
  await page.waitForURL((url) => url.pathname === "/workbench");
  record("browser_credential_login_reaches_workbench", true, page.url());

  await page.goto(`${baseUrl}/chat?locale=en`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  await page.locator('[data-chat-workbench="ready"]').waitFor();
  await waitForAccountSync(page);
  await selectModel(page);

  for (let index = 0; index < prompts.length; index += 1) {
    await page.locator('[data-chat-composer] textarea').fill(prompts[index]);
    await page.locator('button[data-chat-send]').click();
    await page.waitForFunction(
      (expected) => {
        const turns = document.querySelectorAll('[data-chat-message-role="assistant"]');
        if (turns.length < expected) return false;
        return !turns[turns.length - 1]?.querySelector('[data-chat-message-status="pending"]');
      },
      index + 1,
      { timeout: 60_000 },
    );
  }

  const beforeRefresh = await readTranscript(page);
  record(
    "browser_keeps_three_turns_in_order",
    transcriptMatches(beforeRefresh),
    beforeRefresh,
  );
  record(
    "later_requests_include_prior_conversation_context",
    requestMessages.length === 3 &&
      prompts.every((prompt, promptIndex) =>
        requestMessages[2].some(
          (message) => message?.role === "user" && message?.content === prompt,
        ) &&
        (promptIndex === 2 ||
          requestMessages[promptIndex + 1].some(
            (message) => message?.role === "assistant" &&
              typeof message?.content === "string" &&
              message.content.length > 0,
          )),
      ),
    requestMessages.map((messages) => messages.map((message) => message?.role)),
  );

  const serverRooms = await waitForPersistedConversation(page, roomsApiPath);
  const persistedRoom = serverRooms.body?.rooms?.find((room) =>
    prompts.every((prompt) => room?.messages?.some((message) => message?.content === prompt)),
  );
  record(
    "server_room_contains_complete_conversation",
    serverRooms.status === 200 &&
      persistedRoom?.messages?.length === 6 &&
      roomMessagesMatch(persistedRoom.messages),
    {
      message_count: persistedRoom?.messages?.length ?? null,
      room_id: persistedRoom?.id ?? null,
      status: serverRooms.status,
    },
  );

  const persistedRoomId = persistedRoom?.id;
  await page.reload({ timeout: 60_000, waitUntil: "domcontentloaded" });
  await page.locator('[data-chat-workbench="ready"]').waitFor();
  await waitForAccountSync(page);
  if (persistedRoomId) {
    const roomRow = page.locator(`[data-chat-room-row="${persistedRoomId}"] .chat-room-open`);
    await roomRow.waitFor();
    await roomRow.click();
  }
  const afterRefresh = await readTranscript(page);
  record(
    "refresh_restores_room_and_message_order",
    Boolean(persistedRoomId) && transcriptMatches(afterRefresh),
    { room_id: persistedRoomId ?? null, transcript: afterRefresh },
  );

  const providerAfter = await readFakeProviderStats();
  record(
    "three_turns_dispatch_only_to_local_fake_provider",
    providerAfter.chat_completion_dispatches ===
      providerBefore.chat_completion_dispatches + prompts.length,
    {
      after: providerAfter.chat_completion_dispatches,
      before: providerBefore.chat_completion_dispatches,
    },
  );
  await context.close();
} catch (error) {
  runError = error;
  record("browser_runtime_path_completed", false, errorDiagnostic(error));
} finally {
  if (browser) {
    await Promise.race([
      browser.close(),
      new Promise((resolveTimeout) => setTimeout(resolveTimeout, 5_000)),
    ]);
  }
  if (fixtureCreated) {
    try {
      runFixtureAction("cleanup");
    } catch (error) {
      cleanupError = error;
    }
  }
}

record(
  "fixture_user_cleanup",
  fixtureCreated && cleanupError === null,
  cleanupError ? errorDiagnostic(cleanupError) : undefined,
);

const failures = assertions.filter((assertion) => !assertion.passed);
process.stdout.write(`${JSON.stringify({
  assertions,
  object: "authenticated_chat_long_conversation_browser_smoke",
  runtime_error: runError ? errorDiagnostic(runError) : null,
  status: failures.length === 0 ? "passed" : "failed",
  summary: {
    failed: failures.length,
    passed: assertions.length - failures.length,
    total: assertions.length,
  },
}, null, 2)}\n`);
if (failures.length > 0) process.exitCode = 1;

async function selectModel(page) {
  const addModelButton = page.locator('[data-chat-add-model-tab="true"]');
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-chat-add-model-tab="true"]');
    return button instanceof HTMLButtonElement && !button.disabled;
  });
  await addModelButton.click();
  const picker = page.locator('[data-chat-model-picker="true"]');
  await picker.waitFor();
  await picker.locator('input[type="search"]').fill(modelId);
  await page.locator(`[data-chat-model-picker-option="${modelId}"]`).click();
  await page.locator(`.chat-model-chip-trigger[title="${modelId}"]`).waitFor();
  record("browser_selects_callable_model", true, modelId);
}

async function waitForAccountSync(page) {
  await page.waitForFunction(() => {
    const status = document
      .querySelector('[data-chat-room-server-sync]')
      ?.getAttribute("data-chat-room-server-sync");
    return Boolean(status && status !== "Local only" && status !== "Saving rooms...");
  });
}

async function readTranscript(page) {
  return page.locator('[data-chat-transcript="true"] > [data-chat-message-role]').evaluateAll(
    (nodes) => nodes.map((node) => ({
      role: node.getAttribute("data-chat-message-role"),
      text: node.textContent?.trim() ?? "",
    })),
  );
}

async function waitForPersistedConversation(page, apiPath) {
  const deadline = Date.now() + 15_000;
  let lastResult = null;
  while (Date.now() < deadline) {
    lastResult = await page.evaluate(async ({ expectedPrompts, roomsPath }) => {
      const response = await fetch(roomsPath);
      const body = await response.json();
      return {
        body,
        hasConversation: body?.rooms?.some((room) =>
          expectedPrompts.every((prompt) =>
            room?.messages?.some((message) => message?.content === prompt),
          ),
        ),
        status: response.status,
      };
    }, { expectedPrompts: prompts, roomsPath: apiPath });
    if (
      lastResult.status === 200 &&
      lastResult.hasConversation
    ) {
      return lastResult;
    }
    await page.waitForTimeout(250);
  }
  return lastResult ?? { body: {}, status: null };
}

function transcriptMatches(transcript) {
  if (transcript.length !== 6) return false;
  return prompts.every((prompt, index) => {
    const user = transcript[index * 2];
    const assistant = transcript[index * 2 + 1];
    return user?.role === "user" && user.text.includes(prompt) &&
      assistant?.role === "assistant" && assistant.text.length > 0;
  });
}

function roomMessagesMatch(messages) {
  if (!Array.isArray(messages) || messages.length !== 6) return false;
  return prompts.every((prompt, index) =>
    messages[index * 2]?.role === "user" &&
    messages[index * 2]?.content === prompt &&
    messages[index * 2 + 1]?.role === "assistant" &&
    typeof messages[index * 2 + 1]?.content === "string" &&
    messages[index * 2 + 1].content.length > 0,
  );
}

function runFixtureAction(action) {
  execFileSync(tsxPath, [fixtureHelper], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      AUTHENTICATED_CHAT_BROWSER_DATABASE_URL: databaseUrl,
      AUTHENTICATED_CHAT_BROWSER_FIXTURE_ACTION: action,
      AUTHENTICATED_CHAT_BROWSER_FIXTURE_EMAIL: fixtureEmail,
      AUTHENTICATED_CHAT_BROWSER_FIXTURE_PASSWORD: fixturePassword,
      AUTHENTICATED_CHAT_BROWSER_FIXTURE_USER_ID: fixtureUserId,
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
}

async function readFakeProviderStats() {
  const health = await fetch(`${fakeProviderOrigin}/health`);
  const healthBody = await health.json();
  if (!health.ok || healthBody.object !== "fake_openai_provider.health") {
    throw new Error("The configured provider is not the local fake OpenAI fixture.");
  }
  const response = await fetch(`${fakeProviderOrigin}/__fixture/stats`);
  const body = await response.json();
  if (!response.ok || body.object !== "fake_openai_provider.stats") {
    throw new Error("Could not read local fake provider dispatch statistics.");
  }
  return body;
}

function record(name, passed, value) {
  assertions.push({ name, passed, ...(value === undefined ? {} : { value }) });
}

function assertLoopbackUrl(value, label) {
  const url = new URL(value);
  if (url.protocol !== "http:" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error(`Long-conversation smoke requires a plain-HTTP loopback ${label} URL.`);
  }
}

function assertLocalTestDatabase(value) {
  const url = new URL(value);
  const databaseName = url.pathname.slice(1).toLowerCase();
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "::1"].includes(url.hostname) ||
    (!databaseName.includes("test") && !databaseName.includes("preview"))
  ) {
    throw new Error("Long-conversation smoke requires a loopback PostgreSQL test or preview database.");
  }
}

function errorDiagnostic(error) {
  return error instanceof Error
    ? { message: error.message, name: error.name }
    : { message: String(error) };
}

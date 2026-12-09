import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";

const baseUrl = (
  process.env.AUTHENTICATED_CHAT_MULTI_MODEL_BROWSER_BASE_URL ??
  "http://127.0.0.1:3000"
).replace(/\/$/, "");
const fakeProviderOrigin = (
  process.env.AUTHENTICATED_CHAT_MULTI_MODEL_BROWSER_FAKE_PROVIDER_ORIGIN ??
  "http://127.0.0.1:3011"
).replace(/\/$/, "");
const databaseUrl =
  process.env.AUTHENTICATED_CHAT_MULTI_MODEL_BROWSER_DATABASE_URL ??
  "postgresql://postgres@127.0.0.1:55479/wheelrouter_local_preview";
const chromePath =
  process.env.PLAYWRIGHT_CHROME_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const playwrightPath = resolve(
  dirname(process.execPath),
  "..",
  "node_modules",
  "playwright",
);
const fixtureHelper = resolve(
  "scripts/smoke/authenticated-chat-browser-fixture.ts",
);
const tsxPath = resolve("node_modules/.bin/tsx");
const modelIds = ["openai/gpt-4.1-mini", "openai/gpt-4.1"];
const suffix = randomUUID();
const fixtureUserId = randomUUID();
const fixtureEmail = `authenticated-chat-multi-model-${suffix}@example.com`;
const fixturePassword = "!QAZ2wsx-Authenticated-Chat-Multi-Model";

assertLoopbackUrl(baseUrl, "app");
assertLoopbackUrl(fakeProviderOrigin, "fake provider");
assertLocalTestDatabase(databaseUrl);
if (!existsSync(chromePath)) throw new Error(`Chrome executable not found: ${chromePath}`);
if (!existsSync(tsxPath)) throw new Error(`tsx executable not found: ${tsxPath}`);
if (!existsSync(fixtureHelper)) throw new Error(`Fixture helper not found: ${fixtureHelper}`);

const runtimeRequire = createRequire(import.meta.url);
const { chromium } = runtimeRequire(playwrightPath);
const assertions = [];
let fixtureCreated = false;
let browser = null;
let page = null;
let runError = null;
let cleanupError = null;
const browserConsoleErrors = [];
const chatResponses = [];

try {
  await verifyFakeProvider();
  runFixtureAction("create");
  fixtureCreated = true;
  record("disposable_credential_fixture_created", true);

  browser = await chromium.launch({ executablePath: chromePath, headless: true });
  const context = await browser.newContext({ viewport: { height: 900, width: 1440 } });
  page = await context.newPage();
  page.setDefaultTimeout(60_000);
  page.on("console", (message) => {
    if (message.type() === "error") browserConsoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => {
    browserConsoleErrors.push(error.stack ?? error.message);
  });
  page.on("response", (response) => {
    if (new URL(response.url()).pathname === "/api/chat/completions") {
      chatResponses.push({ status: response.status(), url: response.url() });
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
  record("credential_login_reaches_workbench", true, page.url());

  await page.goto(`${baseUrl}/chat?locale=en`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  await page.locator('[data-chat-workbench="ready"]').waitFor();
  await page.waitForFunction(() => {
    const status = document
      .querySelector('[data-chat-room-server-sync]')
      ?.getAttribute("data-chat-room-server-sync");
    return Boolean(status && status !== "Local only" && status !== "Saving rooms...");
  });

  for (const modelId of modelIds) {
    await selectModel(page, modelId);
  }

  const selectedTitles = await page
    .locator(".chat-model-chip-trigger")
    .evaluateAll((elements) => elements.map((element) => element.getAttribute("title")));
  record(
    "two_callable_text_models_selected",
    modelIds.every((modelId) => selectedTitles.includes(modelId)),
    selectedTitles,
  );
  await page.getByLabel("View mode").selectOption("columns");
  record("comparison_columns_view_selected", true);

  const providerPreflight = page.locator('[data-chat-provider-preflight="true"]');
  await providerPreflight.waitFor({ state: "attached" });
  await page.waitForFunction(() => {
    const status = document
      .querySelector('[data-chat-provider-preflight="true"]')
      ?.getAttribute("data-chat-provider-preflight-status");
    return status && status !== "checking";
  });
  const providerStatus = await providerPreflight.getAttribute(
    "data-chat-provider-preflight-status",
  );
  record(
    "local_provider_preflight_allows_dispatch",
    providerStatus === "ready" || providerStatus === "checking_skipped",
    providerStatus,
  );

  await page.evaluate(() => {
    window.__multiModelMaxPending = 0;
    const sample = () => {
      const pending = document.querySelectorAll(
        '[data-chat-compare-column-streaming="true"]',
      ).length;
      window.__multiModelMaxPending = Math.max(
        window.__multiModelMaxPending ?? 0,
        pending,
      );
    };
    const observer = new MutationObserver(sample);
    observer.observe(document.documentElement, {
      attributes: true,
      childList: true,
      subtree: true,
    });
    window.__multiModelObserver = observer;
    sample();
  });

  const prompt = `Parallel browser fixture greeting ${suffix}`;
  await page.locator('[data-chat-composer] textarea').fill(prompt);
  const sendButton = page.locator('button[data-chat-send]');
  await page.waitForFunction(() => {
    const button = document.querySelector('button[data-chat-send]');
    return button instanceof HTMLButtonElement && !button.disabled;
  });
  await sendButton.click();

  const columns = page.locator('[data-chat-compare-columns="multi"]');
  await columns.waitFor({ state: "visible" });
  await page.waitForFunction(
    (expected) => {
      const items = [...document.querySelectorAll("[data-chat-compare-column]")];
      return (
        items.length === expected &&
        items.every(
          (item) =>
            item.getAttribute("data-chat-compare-column-streaming") === "false" &&
            item.querySelector('[data-chat-message-role="assistant"]') &&
            !item.querySelector('[data-chat-message-status="pending"]') &&
            !item.querySelector('[data-chat-message-status="error"]'),
        )
      );
    },
    modelIds.length,
    { timeout: 60_000 },
  );

  const parallelEvidence = await page.evaluate(() => {
    window.__multiModelObserver?.disconnect();
    return window.__multiModelMaxPending ?? 0;
  });
  record(
    "one_send_starts_two_parallel_response_columns",
    parallelEvidence >= 2,
    parallelEvidence,
  );

  const columnEvidence = await page
    .locator("[data-chat-compare-column]")
    .evaluateAll((elements) =>
      elements.map((element) => ({
        assistantText:
          element
            .querySelector('[data-chat-message-role="assistant"] .chat-response-body')
            ?.textContent?.trim() ?? "",
        modelId:
          element
            .querySelector("[data-chat-compare-column-model]")
            ?.getAttribute("title") ?? null,
        streaming: element.getAttribute("data-chat-compare-column-streaming"),
      })),
    );
  record(
    "two_model_columns_each_complete_with_reply",
    modelIds.every((modelId) =>
      columnEvidence.some(
        (column) =>
          column.modelId === modelId &&
          column.streaming === "false" &&
          column.assistantText.length > 0,
      ),
    ),
    columnEvidence,
  );
  record(
    "multi_model_render_has_no_react_update_loop",
    !browserConsoleErrors.some((message) =>
      message.includes("Maximum update depth exceeded"),
    ),
    browserConsoleErrors,
  );

  const layout = await page.evaluate(() => {
    const compare = document.querySelector('[data-chat-compare-columns="multi"]');
    const rect = compare?.getBoundingClientRect();
    return {
      compareWithinViewport:
        Boolean(rect) && rect.left >= -1 && rect.right <= window.innerWidth + 1,
      documentOverflowX: document.documentElement.scrollWidth - window.innerWidth,
      internalScrollAvailable:
        compare instanceof HTMLElement && compare.scrollWidth >= compare.clientWidth,
    };
  });
  record(
    "multi_model_layout_has_no_page_level_horizontal_overflow",
    layout.compareWithinViewport && layout.documentOverflowX <= 1,
    layout,
  );
  record(
    "comparison_overflow_is_contained_by_columns",
    layout.internalScrollAvailable,
    layout,
  );

  await context.close();
} catch (error) {
  runError = error;
  const pageEvidence = page
    ? await page.evaluate(() => ({
        columns: [...document.querySelectorAll("[data-chat-compare-column]")].map(
          (element) => ({
            assistantMessages: [
              ...element.querySelectorAll('[data-chat-message-role="assistant"]'),
            ].map((message) => ({
              status: message.getAttribute("data-chat-message-status"),
              text: message.textContent?.trim() ?? "",
            })),
            modelId:
              element
                .querySelector("[data-chat-compare-column-model]")
                ?.getAttribute("title") ?? null,
            streaming: element.getAttribute("data-chat-compare-column-streaming"),
          }),
        ),
        lifecycle: document
          .querySelector("[data-chat-request-lifecycle]")
          ?.getAttribute("data-chat-request-lifecycle") ?? null,
        maxPending: window.__multiModelMaxPending ?? 0,
      })).catch(() => null)
    : null;
  record("browser_runtime_path_completed", false, {
    ...errorDiagnostic(error),
    browserConsoleErrors: browserConsoleErrors.slice(-10),
    chatResponses,
    pageEvidence,
  });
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
process.stdout.write(
  `${JSON.stringify(
    {
      assertions,
      object: "authenticated_chat_multi_model_browser_smoke",
      runtime_error: runError ? errorDiagnostic(runError) : null,
      status: failures.length === 0 ? "passed" : "failed",
      summary: {
        failed: failures.length,
        passed: assertions.length - failures.length,
        total: assertions.length,
      },
    },
    null,
    2,
  )}\n`,
);
if (failures.length > 0) process.exitCode = 1;

async function selectModel(page, modelId) {
  const addModelButton = page.locator('[data-chat-add-model-tab="true"]');
  await addModelButton.waitFor();
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-chat-add-model-tab="true"]');
    return button instanceof HTMLButtonElement && !button.disabled;
  });
  await addModelButton.click();
  const picker = page.locator('[data-chat-model-picker="true"]');
  await picker.waitFor({ state: "visible" });
  await picker.locator('input[type="search"]').fill(modelId);
  const option = picker.locator(`[data-chat-model-picker-option="${modelId}"]`);
  await option.waitFor();
  await option.click();
  await page.locator(`.chat-model-chip-trigger[title="${modelId}"]`).waitFor();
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

async function verifyFakeProvider() {
  const response = await fetch(`${fakeProviderOrigin}/health`);
  const body = await response.json();
  if (!response.ok || body.object !== "fake_openai_provider.health") {
    throw new Error("The configured provider is not the local fake OpenAI fixture.");
  }
}

function record(name, passed, value) {
  assertions.push({ name, passed, ...(value === undefined ? {} : { value }) });
}

function assertLoopbackUrl(value, label) {
  const url = new URL(value);
  if (
    url.protocol !== "http:" ||
    !["localhost", "127.0.0.1", "::1"].includes(url.hostname)
  ) {
    throw new Error(
      `Authenticated multi-model Chat smoke requires a plain-HTTP loopback ${label} URL.`,
    );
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
    throw new Error(
      "Authenticated multi-model Chat fixture requires a loopback PostgreSQL test or preview database.",
    );
  }
}

function errorDiagnostic(error) {
  return error instanceof Error
    ? { message: error.message, name: error.name }
    : { message: String(error) };
}

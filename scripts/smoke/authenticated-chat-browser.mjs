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
const modelId = "openai/gpt-4.1-mini";
const suffix = randomUUID();
const fixtureUserId = randomUUID();
const fixtureEmail = `authenticated-chat-browser-${suffix}@example.com`;
const fixturePassword = "!QAZ2wsx-Authenticated-Chat-Browser";

assertLoopbackUrl(baseUrl, "app");
assertLoopbackUrl(fakeProviderOrigin, "fake provider");
assertLocalTestDatabase(databaseUrl);
if (!existsSync(chromePath)) throw new Error(`Chrome executable not found: ${chromePath}`);
if (!existsSync(tsxPath)) throw new Error(`tsx executable not found: ${tsxPath}`);

const runtimeRequire = createRequire(import.meta.url);
const { chromium } = runtimeRequire(playwrightPath);
const assertions = [];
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

  await page.goto(`${baseUrl}/login?locale=en`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  await page.locator('input[name="email"]').fill(fixtureEmail);
  await page.locator('input[name="password"]').fill(fixturePassword);
  await page.locator('.auth-entry-form button[type="submit"]').click();
  await page.waitForURL((url) => url.pathname === "/workbench");
  record("browser_credential_login_reaches_workbench", true, page.url());

  const sessionEmail = await page.evaluate(async () => {
    const response = await fetch("/api/auth/get-session");
    const body = await response.json();
    return body?.user?.email ?? null;
  });
  record("browser_session_matches_fixture", sessionEmail === fixtureEmail);

  await page.goto(`${baseUrl}/chat?locale=en`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  await page.locator('[data-chat-workbench="ready"]').waitFor();
  await page.waitForFunction(() => {
    const status = document
      .querySelector('[data-chat-room-server-sync]')
      ?.getAttribute('data-chat-room-server-sync');
    return Boolean(status && status !== 'Local only' && status !== 'Saving rooms...');
  });
  const addModelButton = page.locator('[data-chat-add-model-tab="true"]');
  await addModelButton.waitFor();
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-chat-add-model-tab="true"]');
    return button instanceof HTMLButtonElement && !button.disabled;
  });
  const modelPicker = page.locator('[data-chat-model-picker="true"]');
  for (let attempt = 0; attempt < 3 && !(await modelPicker.isVisible()); attempt += 1) {
    await addModelButton.click();
    await page.waitForTimeout(100);
  }
  const pickerExpanded = await addModelButton.getAttribute("aria-expanded");
  record(
    "browser_add_model_control_opens_picker",
    pickerExpanded === "true" && (await modelPicker.isVisible()),
    pickerExpanded,
  );
  if (pickerExpanded !== "true" || !(await modelPicker.isVisible())) {
    throw new Error(
      `Add Model control did not keep the picker open (aria-expanded=${pickerExpanded ?? "missing"}).`,
    );
  }
  await modelPicker.locator('input[type="search"]').fill(modelId);
  const modelOption = page.locator(
    `[data-chat-model-picker-option="${modelId}"]`,
  );
  await modelOption.waitFor();
  await modelOption.click();
  const selectedModel = page.locator(
    `.chat-model-chip-trigger[title="${modelId}"]`,
  );
  await selectedModel.waitFor();
  record("browser_selects_callable_model", await selectedModel.isVisible(), modelId);

  const providerPreflight = page.locator('[data-chat-provider-preflight="true"]');
  await providerPreflight.waitFor({ state: "attached" });
  await page.waitForFunction(() => {
    const status = document
      .querySelector('[data-chat-provider-preflight="true"]')
      ?.getAttribute("data-chat-provider-preflight-status");
    return status && status !== "checking";
  }, { timeout: 10_000 });
  const providerStatus = await providerPreflight.getAttribute(
    "data-chat-provider-preflight-status",
  );
  const providerAllowsDispatch =
    providerStatus === "ready" || providerStatus === "checking_skipped";
  record("browser_provider_preflight_allows_local_dispatch", providerAllowsDispatch, providerStatus);
  if (!providerAllowsDispatch) {
    throw new Error(
      `Chat UI blocked the controlled fake provider with preflight status ${providerStatus ?? "missing"}.`,
    );
  }

  const sessionZdrSwitch = page.locator(
    '[data-chat-session-zdr="switch"]',
  );
  await sessionZdrSwitch.waitFor();
  record(
    "browser_session_zdr_starts_disabled",
    (await sessionZdrSwitch.getAttribute("aria-checked")) === "false",
  );
  await sessionZdrSwitch.click();
  record(
    "browser_enables_session_zdr",
    (await sessionZdrSwitch.getAttribute("aria-checked")) === "true",
  );

  const zdrPrompt = `Browser ZDR payload fixture ${suffix}`;
  const zdrResponsePromise = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === "/api/chat/completions" &&
      response.request().method() === "POST"
    );
  });
  await page.locator('[data-chat-composer] textarea').fill(zdrPrompt);
  await page.locator('button[data-chat-send]').click();
  const zdrResponse = await zdrResponsePromise;
  const zdrRequestBody = zdrResponse.request().postDataJSON();
  record(
    "browser_session_zdr_reaches_local_gateway_request",
    zdrRequestBody?.provider?.data_collection === "deny" &&
      zdrRequestBody?.provider?.zdr === true,
    {
      data_collection: zdrRequestBody?.provider?.data_collection ?? null,
      zdr: zdrRequestBody?.provider?.zdr ?? null,
    },
  );
  await page.waitForFunction(() => {
    const control = document.querySelector(
      '[data-chat-session-zdr="switch"]',
    );
    return control instanceof HTMLButtonElement && !control.disabled;
  });
  const providerAfterZdr = await readFakeProviderStats();
  record(
    "browser_session_zdr_fails_closed_before_fake_provider",
    providerAfterZdr.chat_completion_dispatches ===
      providerBefore.chat_completion_dispatches,
    {
      after: providerAfterZdr.chat_completion_dispatches,
      before: providerBefore.chat_completion_dispatches,
      gateway_status: zdrResponse.status(),
    },
  );
  await sessionZdrSwitch.click();
  record(
    "browser_disables_session_zdr_for_standard_dispatch",
    (await sessionZdrSwitch.getAttribute("aria-checked")) === "false",
  );

  await page.evaluate(() => {
    window.__authenticatedChatSawStreaming = false;
    const observer = new MutationObserver(() => {
      if (
        document.querySelector('[data-chat-message-status="pending"]') ||
        document.querySelector('[data-chat-request-lifecycle="running"]')
      ) {
        window.__authenticatedChatSawStreaming = true;
      }
    });
    observer.observe(document.documentElement, {
      attributes: true,
      childList: true,
      subtree: true,
    });
    window.__authenticatedChatStreamingObserver = observer;
  });

  const prompt = `Browser fixture greeting ${suffix}`;
  const completedAssistantMessages = page.locator(
    '[data-chat-message-role="assistant"]:not([data-chat-message-status="pending"])',
  );
  const completedAssistantCountBefore = await completedAssistantMessages.count();
  await page.locator('[data-chat-composer] textarea').fill(prompt);
  await page.locator('button[data-chat-send]').click();
  await page.waitForFunction(
    (count) =>
      document.querySelectorAll(
        '[data-chat-message-role="assistant"]:not([data-chat-message-status="pending"])',
      ).length > count,
    completedAssistantCountBefore,
    { timeout: 60_000 },
  );

  const sawStreaming = await page.evaluate(() => {
    window.__authenticatedChatStreamingObserver?.disconnect();
    return window.__authenticatedChatSawStreaming === true;
  });
  record("browser_observes_streaming_ui", sawStreaming);

  const assistant = completedAssistantMessages.last();
  const assistantText = (await assistant.textContent())?.trim() ?? "";
  record("browser_renders_completed_assistant_reply", assistantText.length > 0, assistantText);

  const successEvidence = page.locator(".chat-first-success-evidence.ready");
  await successEvidence.waitFor({ state: "attached", timeout: 60_000 });
  const receiptHref = await successEvidence
    .locator('[data-chat-first-success-dashboard-receipt="usage"]')
    .getAttribute("href");
  const generationId = readGenerationId(receiptHref);
  const activityHref = generationId
    ? `/activity?generation=${encodeURIComponent(generationId)}`
    : null;
  record("browser_exposes_generation_activity_link", Boolean(activityHref), activityHref);

  const ledgerEvidence = page.locator('[data-chat-usage-ledger-result="linked"]');
  await ledgerEvidence.waitFor({ state: "attached", timeout: 60_000 });
  const ledgerText = (await ledgerEvidence.textContent()) ?? "";
  record(
    "browser_exposes_linked_usage_and_cost_evidence",
    Boolean(generationId) && ledgerText.includes(generationId),
    ledgerText.trim(),
  );

  if (!activityHref || !generationId) {
    throw new Error("Chat success UI did not expose a generation-scoped Activity link.");
  }
  await page.goto(new URL(activityHref, baseUrl).href, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  const activityRow = page.locator('[data-activity-generation-row="highlighted"]');
  await activityRow.waitFor({ timeout: 60_000 });
  const activityText = (await activityRow.textContent()) ?? "";
  record(
    "activity_page_renders_generation_and_cost",
    activityText.includes(generationId) && activityText.includes("$"),
    activityText.trim(),
  );

  const providerAfter = await readFakeProviderStats();
  record(
    "browser_dispatches_once_to_local_fake_provider",
    providerAfter.chat_completion_dispatches ===
      providerBefore.chat_completion_dispatches + 1,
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
process.stdout.write(
  `${JSON.stringify(
    {
      assertions,
      object: "authenticated_chat_browser_smoke",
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
  if (
    !response.ok ||
    body.object !== "fake_openai_provider.stats" ||
    !Number.isFinite(body.chat_completion_dispatches)
  ) {
    throw new Error("Could not read local fake provider dispatch statistics.");
  }
  return body;
}

function readGenerationId(href) {
  if (!href) return null;
  return new URL(href, baseUrl).searchParams.get("generation");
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
      `Authenticated Chat browser smoke requires a plain-HTTP loopback ${label} URL.`,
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
      "Authenticated Chat browser smoke requires a loopback PostgreSQL test or preview database.",
    );
  }
}

function errorDiagnostic(error) {
  return error instanceof Error
    ? { message: error.message, name: error.name }
    : { message: String(error) };
}

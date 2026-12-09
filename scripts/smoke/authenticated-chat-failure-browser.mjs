import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";

const baseUrl = (process.env.AUTHENTICATED_CHAT_BROWSER_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const fakeProviderOrigin = (process.env.AUTHENTICATED_CHAT_BROWSER_FAKE_PROVIDER_ORIGIN ?? "http://127.0.0.1:3011").replace(/\/$/, "");
const databaseUrl = process.env.AUTHENTICATED_CHAT_BROWSER_DATABASE_URL ?? "postgresql://postgres@127.0.0.1:55479/wheelrouter_local_preview";
const chromePath = process.env.PLAYWRIGHT_CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const playwrightPath = resolve(dirname(process.execPath), "..", "node_modules", "playwright");
const fixtureHelper = resolve("scripts/smoke/authenticated-chat-browser-fixture.ts");
const tsxPath = resolve("node_modules/.bin/tsx");
const modelId = "openai/gpt-4.1-mini";
const suffix = randomUUID();
const fixtureUserId = randomUUID();
const fixtureEmail = `authenticated-chat-failure-${suffix}@example.com`;
const fixturePassword = "!QAZ2wsx-Authenticated-Chat-Failure";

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
  if (!Number.isFinite(providerBefore.rate_limit_once_failures)) {
    throw new Error("The local fake provider must be restarted with rate-limit-once fixture support.");
  }
  browser = await chromium.launch({ executablePath: chromePath, headless: true });
  const context = await browser.newContext({ viewport: { height: 900, width: 1440 } });
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);

  await page.goto(`${baseUrl}/login?locale=en`, { waitUntil: "domcontentloaded" });
  await page.locator('input[name="email"]').fill(fixtureEmail);
  await page.locator('input[name="password"]').fill(fixturePassword);
  await page.locator('.auth-entry-form button[type="submit"]').click();
  await page.waitForURL((url) => url.pathname === "/workbench");
  record("browser_credential_login_reaches_workbench", true);

  await page.goto(`${baseUrl}/chat?locale=en`, { waitUntil: "domcontentloaded" });
  await page.locator('[data-chat-workbench="ready"]').waitFor();
  await page.waitForFunction(() => {
    const status = document.querySelector('[data-chat-room-server-sync]')?.getAttribute('data-chat-room-server-sync');
    return Boolean(status && status !== 'Local only' && status !== 'Saving rooms...');
  });
  await selectModel(page);
  record("browser_selects_callable_model", true, modelId);

  const prompt = `Controlled browser retry ${suffix} [[fixture:rate-limit-once]]`;
  await page.locator('[data-chat-composer] textarea').fill(prompt);
  await page.locator('button[data-chat-send]').click();

  const recovery = page.locator('[data-chat-failure-recovery="true"]');
  await recovery.waitFor();
  const recoveryKind = await recovery.getAttribute("data-chat-failure-recovery-kind");
  record("browser_renders_rate_limited_consumer_error", recoveryKind === "rate_limited", recoveryKind);
  record(
    "browser_renders_structured_recovery_actions",
    await recovery.locator('[data-chat-failure-next-actions="true"]').count() === 1,
  );
  const failedMessage = page.locator('[data-chat-message-status="error"]').last();
  record("browser_marks_failed_assistant_message", await failedMessage.isVisible());

  const activityLink = recovery.locator('a[href*="generation="]').first();
  const activityHref = await activityLink.getAttribute("href");
  const failureGenerationId = readGenerationId(activityHref);
  record("failure_exposes_generation_activity_link", Boolean(failureGenerationId), activityHref);

  const failureActivity = failureGenerationId
    ? await page.evaluate(async (generationId) => {
        const response = await fetch(`/api/activity/events?generation=${encodeURIComponent(generationId)}&limit=5&page=1`);
        return { body: await response.json(), status: response.status };
      }, failureGenerationId)
    : null;
  const failureRows = Array.isArray(failureActivity?.body?.rows) ? failureActivity.body.rows : [];
  const failureRow = failureRows.find((row) => row?.generationId === failureGenerationId);
  record(
    "activity_records_failure_without_billable_usage",
    failureActivity?.status === 200 && failureRow?.statusCode === "429" && failureRow?.totalTokens === 0 && failureRow?.costMicroUsd === 0,
    failureRow ?? failureActivity,
  );

  const failedSnapshot = runFixtureAction("snapshot");
  record(
    "failed_attempt_creates_no_debit",
    failedSnapshot.usage_rows?.some((row) => row.id === failureGenerationId && row.statusCode === "429") && failedSnapshot.debit_rows?.length === 0,
    failedSnapshot,
  );

  const retryButton = recovery.locator('.chat-consumer-error-bubble-primary');
  await retryButton.click();
  await recovery.waitFor({ state: "detached" });
  const finalSnapshot = await pollFixtureSnapshot((snapshot) =>
    snapshot.usage_rows?.some((row) => row.statusCode === "200"),
  );
  const successGenerationId = finalSnapshot.usage_rows?.find((row) => row.statusCode === "200")?.id ?? null;
  const lastAssistant = page.locator('[data-chat-message-role="assistant"]').last();
  await lastAssistant.waitFor();
  record(
    "browser_retry_recovers_to_completed_reply",
    Boolean(successGenerationId) &&
      (await recovery.count()) === 0 &&
      (await lastAssistant.locator('[data-chat-message-status="error"]').count()) === 0,
    (await lastAssistant.textContent())?.trim(),
  );
  record(
    "retry_success_has_one_generation_scoped_debit",
    Boolean(successGenerationId) &&
      finalSnapshot.usage_rows?.some((row) => row.id === successGenerationId && row.statusCode === "200") &&
      finalSnapshot.debit_rows?.length === 1 &&
      finalSnapshot.debit_rows[0]?.usageEventId === successGenerationId,
    finalSnapshot,
  );

  const providerAfter = await readFakeProviderStats();
  record(
    "fake_provider_observes_one_failure_then_retry",
    providerAfter.chat_completion_dispatches === providerBefore.chat_completion_dispatches + 2 &&
      providerAfter.rate_limit_once_failures === providerBefore.rate_limit_once_failures + 1,
    { after: providerAfter, before: providerBefore },
  );
  await context.close();
} catch (error) {
  runError = error;
  record("browser_runtime_path_completed", false, errorDiagnostic(error));
} finally {
  if (browser) await Promise.race([browser.close(), new Promise((resolveTimeout) => setTimeout(resolveTimeout, 5_000))]);
  if (fixtureCreated) {
    try {
      runFixtureAction("cleanup");
    } catch (error) {
      cleanupError = error;
    }
  }
}

record("fixture_user_cleanup", fixtureCreated && cleanupError === null, cleanupError ? errorDiagnostic(cleanupError) : undefined);
const failures = assertions.filter((assertion) => !assertion.passed);
process.stdout.write(`${JSON.stringify({
  assertions,
  object: "authenticated_chat_failure_browser_smoke",
  runtime_error: runError ? errorDiagnostic(runError) : null,
  status: failures.length === 0 ? "passed" : "failed",
  summary: { failed: failures.length, passed: assertions.length - failures.length, total: assertions.length },
}, null, 2)}\n`);
if (failures.length > 0) process.exitCode = 1;

async function selectModel(page) {
  const addModelButton = page.locator('[data-chat-add-model-tab="true"]');
  await addModelButton.waitFor();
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
}

function runFixtureAction(action) {
  const output = execFileSync(tsxPath, [fixtureHelper], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      AUTHENTICATED_CHAT_BROWSER_DATABASE_URL: databaseUrl,
      AUTHENTICATED_CHAT_BROWSER_FIXTURE_ACTION: action,
      AUTHENTICATED_CHAT_BROWSER_FIXTURE_EMAIL: fixtureEmail,
      AUTHENTICATED_CHAT_BROWSER_FIXTURE_PASSWORD: fixturePassword,
      AUTHENTICATED_CHAT_BROWSER_FIXTURE_USER_ID: fixtureUserId,
    },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
  return JSON.parse(output.trim());
}

async function pollFixtureSnapshot(ready) {
  let snapshot = runFixtureAction("snapshot");
  for (let attempt = 0; attempt < 40 && !ready(snapshot); attempt += 1) {
    await new Promise((resolveTimeout) => setTimeout(resolveTimeout, 100));
    snapshot = runFixtureAction("snapshot");
  }
  return snapshot;
}

async function readFakeProviderStats() {
  const health = await fetch(`${fakeProviderOrigin}/health`);
  const healthBody = await health.json();
  if (!health.ok || healthBody.object !== "fake_openai_provider.health") throw new Error("The configured provider is not the local fake OpenAI fixture.");
  const response = await fetch(`${fakeProviderOrigin}/__fixture/stats`);
  const body = await response.json();
  if (!response.ok || body.object !== "fake_openai_provider.stats" || !Number.isFinite(body.chat_completion_dispatches)) throw new Error("Could not read local fake provider statistics.");
  return body;
}

function readGenerationId(href) {
  return href ? new URL(href, baseUrl).searchParams.get("generation") : null;
}

function record(name, passed, value) {
  assertions.push({ name, passed: Boolean(passed), ...(value === undefined ? {} : { value }) });
}

function assertLoopbackUrl(value, label) {
  const url = new URL(value);
  if (url.protocol !== "http:" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname)) throw new Error(`Authenticated Chat failure smoke requires a plain-HTTP loopback ${label} URL.`);
}

function assertLocalTestDatabase(value) {
  const url = new URL(value);
  const databaseName = url.pathname.slice(1).toLowerCase();
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !["localhost", "127.0.0.1", "::1"].includes(url.hostname) || (!databaseName.includes("test") && !databaseName.includes("preview"))) throw new Error("Authenticated Chat failure smoke requires a loopback PostgreSQL test or preview database.");
}

function errorDiagnostic(error) {
  return error instanceof Error ? { message: error.message, name: error.name, stack: error.stack } : { message: String(error) };
}

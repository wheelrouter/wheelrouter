import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";

const baseUrl = (
  process.env.BILLING_RECOVERY_BROWSER_BASE_URL ?? "http://127.0.0.1:3000"
).replace(/\/$/, "");
const databaseUrl =
  process.env.BILLING_RECOVERY_BROWSER_DATABASE_URL ??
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
  "scripts/smoke/billing-recovery-browser-fixture.ts",
);
const tsxPath = resolve("node_modules/.bin/tsx");
const suffix = randomUUID();
const fixtureEmail = `billing-recovery-browser-${suffix}@example.com`;
const fixturePassword = "!QAZ2wsx-Billing-Recovery-Browser";
const fixtureUserId = randomUUID();

assertLoopbackUrl(baseUrl);
assertDisposableDatabase(databaseUrl);
if (!existsSync(chromePath)) {
  throw new Error(`Chrome executable not found: ${chromePath}`);
}
if (!existsSync(tsxPath))
  throw new Error(`tsx executable not found: ${tsxPath}`);

const runtimeRequire = createRequire(import.meta.url);
const { chromium } = runtimeRequire(playwrightPath);
const assertions = [];
const prohibitedRequests = [];
let browser = null;
let cleanupError = null;
let fixtureCreated = false;
let runError = null;

try {
  runFixtureAction("create");
  fixtureCreated = true;
  record("low_balance_fixture_created", true);

  browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
  });
  const context = await browser.newContext({
    viewport: { height: 900, width: 1440 },
  });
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
  record("browser_login_reaches_workbench", true, page.url());

  page.on("request", (request) => {
    const url = new URL(request.url());
    if (
      request.method() === "PATCH" ||
      /\/api\/billing\/(?:checkout|payment-method|auto-top-up)(?:\/|$)/.test(
        url.pathname,
      ) ||
      /(^|\.)stripe\.com$/i.test(url.hostname)
    ) {
      prohibitedRequests.push({ method: request.method(), url: request.url() });
    }
  });

  const summary = page.locator('[data-workbench-balance-summary="true"]');
  await summary.waitFor();
  const summaryText = normalize(await summary.textContent());
  record(
    "workbench_renders_low_balance_threshold_and_auto_top_up",
    summaryText.includes("$0.25") &&
      summaryText.includes("$2.00") &&
      summaryText.includes("$25.00") &&
      summaryText.toLowerCase().includes("low balance") &&
      summaryText.toLowerCase().includes("needs attention"),
    summaryText,
  );

  const recoveryLink = summary.locator('a[href*="/billing"]');
  const recoveryHref = await recoveryLink.getAttribute("href");
  record(
    "workbench_low_balance_links_to_top_up_anchor",
    recoveryHref?.includes("/billing") === true &&
      recoveryHref.includes("#top-up-credits"),
    recoveryHref,
  );
  await recoveryLink.click();
  await page.waitForURL(
    (url) => url.pathname === "/billing" && url.hash === "#top-up-credits",
  );
  record("billing_recovery_anchor_is_preserved", true, page.url());

  const lowBalanceAlert = page.locator('.billing-alert[role="status"]');
  await lowBalanceAlert.waitFor();
  record(
    "billing_renders_low_balance_recovery",
    normalize(await lowBalanceAlert.textContent()).includes("$2.00"),
    normalize(await lowBalanceAlert.textContent()),
  );

  await lowBalanceAlert.locator("button").click();
  const controls = page.locator("#budget-controls");
  await controls.waitFor({ state: "visible" });
  const amountInput = controls.locator('input[type="number"]').nth(1);
  await amountInput.fill("1000.01");
  const amountError = controls.locator("#auto-top-up-amount-error");
  await amountError.waitFor({ state: "visible" });
  const saveButton = controls.locator('button[type="button"]').filter({
    hasText: /save/i,
  });
  record(
    "invalid_auto_top_up_amount_is_blocked_client_side",
    (await amountInput.getAttribute("aria-invalid")) === "true" &&
      (await saveButton.isDisabled()),
    normalize(await amountError.textContent()),
  );

  const thresholdInput = controls.locator('input[type="number"]').first();
  await amountInput.fill("25");
  await thresholdInput.fill("10000.01");
  const thresholdError = controls.locator("#low-balance-threshold-error");
  await thresholdError.waitFor({ state: "visible" });
  record(
    "invalid_low_balance_threshold_is_blocked_client_side",
    (await thresholdInput.getAttribute("aria-invalid")) === "true" &&
      (await saveButton.isDisabled()),
    normalize(await thresholdError.textContent()),
  );

  await page.waitForTimeout(250);
  record(
    "invalid_controls_send_no_patch_checkout_or_stripe_request",
    prohibitedRequests.length === 0,
    prohibitedRequests,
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
      object: "billing_recovery_browser_smoke",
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
      BILLING_RECOVERY_BROWSER_DATABASE_URL: databaseUrl,
      BILLING_RECOVERY_BROWSER_FIXTURE_ACTION: action,
      BILLING_RECOVERY_BROWSER_FIXTURE_EMAIL: fixtureEmail,
      BILLING_RECOVERY_BROWSER_FIXTURE_PASSWORD: fixturePassword,
      BILLING_RECOVERY_BROWSER_FIXTURE_USER_ID: fixtureUserId,
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
}

function assertLoopbackUrl(value) {
  const url = new URL(value);
  if (
    url.protocol !== "http:" ||
    !["localhost", "127.0.0.1", "::1"].includes(url.hostname)
  ) {
    throw new Error(
      "Billing browser smoke requires a plain-HTTP loopback application URL.",
    );
  }
}

function assertDisposableDatabase(value) {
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
      "Billing browser smoke requires a loopback PostgreSQL database explicitly named as an AI Gateway test or preview database.",
    );
  }
}

function normalize(value) {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

function record(name, passed, value) {
  assertions.push({ name, passed, ...(value === undefined ? {} : { value }) });
}

function errorDiagnostic(error) {
  return error instanceof Error
    ? { message: error.message, name: error.name }
    : { message: String(error) };
}

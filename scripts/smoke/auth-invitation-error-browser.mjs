import { existsSync } from "node:fs";
import { createRequire } from "node:module";

import { resolvePlaywrightModule } from "./resolve-playwright-module.mjs";

const object = "auth_invitation_error_browser_smoke";
const invitationError =
  "An_invitation_is_required_to_create_an_account.";
const routes = ["login", "register"];
const baseUrl = parseBaseUrl(
  process.env.SMOKE_BASE_URL ?? "http://127.0.0.1:3000",
);
const baseOrigin = baseUrl.origin;
const chromePath =
  process.env.PLAYWRIGHT_CHROME_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const assertionNames = [
  ...routes.flatMap((routeName) => [
    `${routeName}_dialog_is_visible`,
    `${routeName}_invitation_required_message_is_explicit`,
    `${routeName}_does_not_show_generic_failure`,
    `${routeName}_github_button_remains_visible`,
    `${routeName}_google_button_remains_visible`,
  ]),
  "pages_have_no_runtime_errors",
  "no_external_request_occurred",
  "no_oauth_request_occurred",
];
const assertions = new Map(assertionNames.map((name) => [name, false]));

const startupReady = await checkStartup();
if (!startupReady) {
  emitAndExit("startup_failed", "base_url_unavailable");
}

let browser;
let stage = "browser_launch";
try {
  if (!existsSync(chromePath)) {
    emitAndExit("failed", "browser_executable_unavailable");
  }

  const runtimeRequire = createRequire(import.meta.url);
  const { chromium } = runtimeRequire(resolvePlaywrightModule());
  browser = await chromium.launch({ executablePath: chromePath, headless: true });

  stage = "browser_context";
  const context = await browser.newContext({
    serviceWorkers: "block",
    viewport: { height: 900, width: 1280 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);

  let externalRequestAttempts = 0;
  let externalRequestCompletions = 0;
  let oauthRequestAttempts = 0;
  const pageErrors = [];

  page.on("pageerror", () => {
    if (pageErrors.length < 10) pageErrors.push("page_error");
  });
  await context.route("**/*", async (route) => {
    const requestUrl = safelyParseUrl(route.request().url());
    if (!requestUrl || requestUrl.origin !== baseOrigin) {
      externalRequestAttempts += 1;
      await route.abort("blockedbyclient");
      return;
    }

    if (isOAuthRequest(requestUrl.pathname)) {
      oauthRequestAttempts += 1;
      await route.abort("blockedbyclient");
      return;
    }

    await route.continue();
  });
  page.on("requestfinished", (request) => {
    const requestUrl = safelyParseUrl(request.url());
    if (!requestUrl || requestUrl.origin !== baseOrigin) {
      externalRequestCompletions += 1;
    }
  });

  for (const routeName of routes) {
    stage = `${routeName}_page`;
    const url = new URL(`/${routeName}`, baseOrigin);
    url.searchParams.set("error", invitationError);
    await page.goto(url.href, {
      timeout: 30_000,
      waitUntil: "domcontentloaded",
    });

    const dialog = page.locator("dialog.auth-entry-dialog");
    await dialog.waitFor({ state: "visible" });
    record(`${routeName}_dialog_is_visible`, await dialog.isVisible());

    const alert = dialog.locator('[role="alert"]');
    await alert.waitFor({ state: "visible", timeout: 3_000 }).catch(() => {});
    const alertText = (await alert.allInnerTexts()).join(" ");
    record(
      `${routeName}_invitation_required_message_is_explicit`,
      hasExplicitInvitationRequiredMessage(alertText),
    );
    record(
      `${routeName}_does_not_show_generic_failure`,
      alertText.length > 0 && !isGenericFailureMessage(alertText),
    );

    record(
      `${routeName}_github_button_remains_visible`,
      await socialButtonIsVisible(dialog, "GitHub"),
    );
    record(
      `${routeName}_google_button_remains_visible`,
      await socialButtonIsVisible(dialog, "Google"),
    );
  }

  record("pages_have_no_runtime_errors", pageErrors.length === 0);
  record("no_external_request_occurred", externalRequestCompletions === 0);
  record("no_oauth_request_occurred", oauthRequestAttempts === 0);

  const failed = [...assertions.values()].filter((passed) => !passed).length;
  emit(failed === 0 ? "passed" : "failed", null, {
    external_request_attempts: Math.min(externalRequestAttempts, 999),
    external_request_completions: Math.min(externalRequestCompletions, 999),
    oauth_request_attempts: Math.min(oauthRequestAttempts, 999),
  });
  if (failed > 0) process.exitCode = 1;
} catch {
  emit("failed", `${stage}_failed`);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
}

async function socialButtonIsVisible(dialog, providerName) {
  const button = dialog.locator(
    `.auth-entry-social button[aria-label*="${providerName}" i]`,
  );
  return (await button.count()) === 1 && (await button.first().isVisible());
}

function hasExplicitInvitationRequiredMessage(value) {
  const normalized = value.replace(/\s+/g, " ").trim();
  return (
    (/\binvitation\b/i.test(normalized) && /\brequired\b/i.test(normalized)) ||
    (/邀请/.test(normalized) && /(?:需要|必须|必需)/.test(normalized))
  );
}

function isGenericFailureMessage(value) {
  return /could not complete (?:sign-in|sign in)|please try again using a sign-in button below|something went wrong|unable to sign in|暂时无法完成登录|点击下方登录按钮重新尝试/.test(
    value,
  );
}

async function checkStartup() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);
  try {
    const response = await fetch(`${baseOrigin}/login`, {
      redirect: "manual",
      signal: controller.signal,
    });
    return response.status >= 200 && response.status < 400;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

function isOAuthRequest(pathname) {
  return /^\/api\/auth\/(?:sign-in\/social|callback(?:\/|$)|oauth2(?:\/|$))/.test(
    pathname,
  );
}

function safelyParseUrl(value) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function parseBaseUrl(value) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("SMOKE_BASE_URL must be an absolute HTTP(S) URL.");
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error("SMOKE_BASE_URL must use HTTP or HTTPS.");
  }
  return parsed;
}

function record(name, passed) {
  assertions.set(name, passed === true);
}

function emit(status, errorCode = null, extra = {}) {
  const results = assertionNames.map((name) => ({
    name,
    passed: assertions.get(name) === true,
  }));
  const passed = results.filter((assertion) => assertion.passed).length;
  console.log(
    JSON.stringify(
      {
        object,
        status,
        base_origin: baseOrigin,
        routes: routes.map((routeName) => `/${routeName}`),
        assertions: results,
        summary: {
          passed,
          failed: results.length - passed,
          total: results.length,
        },
        ...extra,
        ...(errorCode ? { error: errorCode } : {}),
      },
      null,
      2,
    ),
  );
}

function emitAndExit(status, errorCode) {
  emit(status, errorCode);
  process.exit(1);
}

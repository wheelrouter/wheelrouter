import { existsSync } from "node:fs";
import { createRequire } from "node:module";

import { resolvePlaywrightModule } from "./resolve-playwright-module.mjs";

const object = "auth_social_entry_browser_gate";
const providerCatalog = Object.freeze([
  { id: "github", label: "GitHub", alwaysVisible: true },
  { id: "google", label: "Google", alwaysVisible: true },
  { id: "wechat", label: "wechat", alwaysVisible: false },
  { id: "slack", label: "slack", alwaysVisible: false },
]);
const baseUrl = parseBaseUrl(
  process.env.SMOKE_BASE_URL ?? "http://127.0.0.1:3000",
);
const baseOrigin = baseUrl.origin;
const readyProviders = parseReadyProviders(
  process.env.SMOKE_AUTH_READY_PROVIDERS ??
    process.env.VITE_AUTH_SOCIAL_PROVIDERS,
);
const chromePath =
  process.env.PLAYWRIGHT_CHROME_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const routes = ["login", "register"];
const assertionNames = [
  ...routes.flatMap((routeName) =>
    providerCatalog.flatMap((provider) => [
      `${routeName}_${provider.id}_entry_matches_readiness`,
      ...(provider.alwaysVisible
        ? [`${routeName}_${provider.id}_unavailable_state_is_explicit`]
        : []),
    ]),
  ),
  "login_and_register_provider_entries_are_consistent",
  "every_ready_provider_is_visible_and_enabled",
  "unavailable_persistent_providers_are_explicit",
  "pages_have_no_runtime_errors",
  "external_requests_were_blocked",
  "oauth_requests_were_not_triggered",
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

  let blockedExternalRequests = 0;
  let leakedExternalRequests = 0;
  let oauthRequests = 0;
  const pageErrors = [];
  const routeSnapshots = new Map();

  page.on("pageerror", () => {
    if (pageErrors.length < 10) pageErrors.push("page_error");
  });
  await page.route("**/*", async (route) => {
    const request = route.request();
    const requestUrl = new URL(request.url());

    if (requestUrl.origin !== baseOrigin) {
      blockedExternalRequests += 1;
      await route.abort("blockedbyclient");
      return;
    }

    if (isSocialAuthRequest(requestUrl.pathname)) {
      oauthRequests += 1;
      await route.abort("blockedbyclient");
      return;
    }

    await route.continue();
  });
  page.on("requestfinished", (request) => {
    try {
      if (new URL(request.url()).origin !== baseOrigin) {
        leakedExternalRequests += 1;
      }
    } catch {
      leakedExternalRequests += 1;
    }
  });

  for (const routeName of routes) {
    stage = `${routeName}_page`;
    await page.goto(`${baseOrigin}/${routeName}?locale=en`, {
      timeout: 30_000,
      waitUntil: "domcontentloaded",
    });
    const dialog = page.locator("dialog.auth-entry-dialog");
    await dialog.waitFor({ state: "visible" });

    const snapshot = new Map();
    for (const provider of providerCatalog) {
      const state = await readProviderState(dialog, provider);
      snapshot.set(provider.id, state);
      const ready = readyProviders.has(provider.id);
      const shouldBeVisible = provider.alwaysVisible || ready;

      record(
        `${routeName}_${provider.id}_entry_matches_readiness`,
        shouldBeVisible
          ? state.count === 1 && state.visible && state.enabled === ready
          : state.count === 0,
      );

      if (provider.alwaysVisible) {
        record(
          `${routeName}_${provider.id}_unavailable_state_is_explicit`,
          ready || isExplicitlyUnavailable(state),
        );
      }
    }
    routeSnapshots.set(routeName, snapshot);
  }

  record(
    "login_and_register_provider_entries_are_consistent",
    providerCatalog.every((provider) =>
      sameProviderState(
        routeSnapshots.get("login")?.get(provider.id),
        routeSnapshots.get("register")?.get(provider.id),
      ),
    ),
  );
  record(
    "every_ready_provider_is_visible_and_enabled",
    [...readyProviders].every((provider) =>
      routes.every((routeName) => {
        const state = routeSnapshots.get(routeName)?.get(provider);
        return state?.count === 1 && state.visible && state.enabled;
      }),
    ),
  );
  record(
    "unavailable_persistent_providers_are_explicit",
    providerCatalog
      .filter(
        (provider) => provider.alwaysVisible && !readyProviders.has(provider.id),
      )
      .every((provider) =>
        routes.every((routeName) =>
          isExplicitlyUnavailable(
            routeSnapshots.get(routeName)?.get(provider.id),
          ),
        ),
      ),
  );
  record("pages_have_no_runtime_errors", pageErrors.length === 0);
  record("external_requests_were_blocked", leakedExternalRequests === 0);
  record("oauth_requests_were_not_triggered", oauthRequests === 0);

  const failed = [...assertions.values()].filter((passed) => !passed).length;
  emit(failed === 0 ? "passed" : "failed", null, {
    blocked_external_requests: Math.min(blockedExternalRequests, 999),
  });
  if (failed > 0) process.exitCode = 1;
} catch {
  emit("failed", `${stage}_failed`);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
}

async function readProviderState(dialog, provider) {
  const selector = `.auth-entry-social button[aria-label*="${provider.label}" i]`;
  const buttons = dialog.locator(selector);
  const count = await buttons.count();
  if (count === 0) {
    return { count, enabled: false, label: "", title: "", visible: false };
  }

  const button = buttons.first();
  return {
    count,
    enabled: !(await button.isDisabled()),
    label: (await button.getAttribute("aria-label")) ?? "",
    title: (await button.getAttribute("title")) ?? "",
    visible: await button.isVisible(),
  };
}

function isExplicitlyUnavailable(state) {
  return Boolean(
    state &&
      state.count === 1 &&
      state.visible &&
      !state.enabled &&
      /unavailable/i.test(state.label) &&
      /unavailable/i.test(state.title),
  );
}

function sameProviderState(left, right) {
  return Boolean(
    left &&
      right &&
      left.count === right.count &&
      left.visible === right.visible &&
      left.enabled === right.enabled &&
      /unavailable/i.test(left.label) === /unavailable/i.test(right.label) &&
      /unavailable/i.test(left.title) === /unavailable/i.test(right.title),
  );
}

async function checkStartup() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);
  try {
    const response = await fetch(`${baseOrigin}/login?locale=en`, {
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
        ready_providers: providerCatalog
          .map((provider) => provider.id)
          .filter((provider) => readyProviders.has(provider)),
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

function isSocialAuthRequest(pathname) {
  return /^\/api\/auth\/(?:sign-in\/social|callback\/|oauth2\/)/.test(pathname);
}

function parseBaseUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("SMOKE_BASE_URL must be a valid URL");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  ) {
    throw new Error("SMOKE_BASE_URL must be an HTTP(S) URL without credentials");
  }
  return url;
}

function parseReadyProviders(raw) {
  const supported = new Set(providerCatalog.map((provider) => provider.id));
  return new Set(
    String(raw ?? "")
      .split(",")
      .map((provider) => provider.trim().toLowerCase())
      .filter((provider) => supported.has(provider)),
  );
}

function record(name, passed) {
  assertions.set(name, passed === true);
}

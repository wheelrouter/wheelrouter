import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";

const requestedBaseUrl = process.env.SMOKE_BASE_URL ?? "http://127.0.0.1:3000";
const childGates = [
  ["homepage", "scripts/smoke/homepage-browser.mjs", "/"],
  [
    "models_directory",
    "scripts/smoke/models-directory-interactions-browser.mjs",
    "/models",
  ],
  ["pricing", "scripts/smoke/pricing-browser.mjs", "/pricing"],
];
const routeBoundaryGate = [
  "dashboard_and_playground_boundaries",
  "inline:anonymous-route-boundaries",
];
const gateCount = childGates.length + 1;

let baseUrl;
try {
  baseUrl = normalizeLocalBaseUrl(requestedBaseUrl);
} catch (error) {
  finish({
    error_code: "invalid_local_base_url",
    message: error instanceof Error ? error.message : String(error),
    results: [],
    status: "failed",
  });
}

const reachable = await probeLocalPreview(baseUrl);
if (!reachable) {
  finish({
    error_code: "local_preview_unreachable",
    message: `Local preview is not reachable at ${baseUrl.href}. Start it before rerunning this smoke.`,
    results: [
      ...childGates.map(([name, script, path]) => ({
        name,
        path,
        reason: "local_preview_unreachable",
        script,
        status: "blocked",
      })),
      {
        name: routeBoundaryGate[0],
        reason: "local_preview_unreachable",
        script: routeBoundaryGate[1],
        status: "blocked",
      },
    ],
    status: "blocked",
  });
}

const results = childGates.map(([name, script, path]) =>
  runChildGate({ name, path, script }),
);
results.push(await runAnonymousRouteBoundaryGate());

const failed = results.filter((result) => result.status === "failed").length;
const blocked = results.filter((result) => result.status === "blocked").length;
finish({
  results,
  status: failed > 0 ? "failed" : blocked > 0 ? "blocked" : "passed",
});

function normalizeLocalBaseUrl(value) {
  const url = new URL(value);
  const localHosts = new Set(["127.0.0.1", "localhost"]);

  if (!localHosts.has(url.hostname)) {
    throw new Error(
      `SMOKE_BASE_URL must target localhost or 127.0.0.1; received host ${url.hostname}`,
    );
  }
  if (!new Set(["http:", "https:"]).has(url.protocol)) {
    throw new Error(`Unsupported SMOKE_BASE_URL protocol ${url.protocol}`);
  }
  if (url.username || url.password) {
    throw new Error("SMOKE_BASE_URL must not contain credentials");
  }
  if ((url.pathname && url.pathname !== "/") || url.search || url.hash) {
    throw new Error(
      "SMOKE_BASE_URL must be an origin without a path, query, or hash",
    );
  }

  url.pathname = "/";
  return url;
}

async function probeLocalPreview(url) {
  try {
    await fetch(url, {
      headers: { accept: "text/html" },
      redirect: "manual",
      signal: AbortSignal.timeout(3_000),
    });
    return true;
  } catch {
    return false;
  }
}

function runChildGate({ name, path, script }) {
  const child = spawnSync(process.execPath, [script], {
    cwd: process.cwd(),
    encoding: "utf8",
    env: { ...process.env, SMOKE_BASE_URL: baseUrl.origin },
    maxBuffer: 4 * 1024 * 1024,
    timeout: 180_000,
  });
  const stdout = child.stdout.trim();
  const stderr = child.stderr.trim();
  const evidence = parseJson(stdout) ?? parseJson(stderr);

  if (child.status === 0 && evidence?.status === "passed") {
    return { evidence, name, path, script, status: "passed" };
  }

  return {
    error:
      child.error?.message ??
      evidence?.error ??
      (child.signal
        ? `gate terminated by ${child.signal}`
        : `gate exited with status ${child.status ?? "unknown"}`),
    evidence,
    name,
    path,
    script,
    status: evidence?.status === "blocked" ? "blocked" : "failed",
    stderr: evidence ? undefined : stderr.slice(-4_000),
    stdout: evidence ? undefined : stdout.slice(-4_000),
  };
}

async function runAnonymousRouteBoundaryGate() {
  const [name, script] = routeBoundaryGate;
  const chromePath =
    process.env.PLAYWRIGHT_CHROME_PATH ??
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  if (!existsSync(chromePath)) {
    return {
      error: `Chrome executable not found: ${chromePath}`,
      name,
      script,
      status: "failed",
    };
  }

  const assertions = [];
  const blockedExternalRequests = [];
  const attemptedAuthMutations = [];
  let browser;

  try {
    const runtimeRequire = createRequire(import.meta.url);
    const playwrightPath = resolve(
      dirname(process.execPath),
      "..",
      "node_modules",
      "playwright",
    );
    const { chromium } = runtimeRequire(playwrightPath);
    browser = await chromium.launch({
      executablePath: chromePath,
      headless: true,
    });
    const context = await browser.newContext();
    await context.route("**/*", async (route) => {
      const request = route.request();
      const requestUrl = new URL(request.url());
      if (
        new Set(["http:", "https:"]).has(requestUrl.protocol) &&
        requestUrl.origin !== baseUrl.origin
      ) {
        blockedExternalRequests.push(requestUrl.origin);
        await route.abort("blockedbyclient");
        return;
      }
      if (
        requestUrl.pathname.startsWith("/api/auth/") &&
        !new Set(["GET", "HEAD", "OPTIONS"]).has(request.method())
      ) {
        attemptedAuthMutations.push({
          method: request.method(),
          path: requestUrl.pathname,
        });
        await route.abort("blockedbyclient");
        return;
      }
      await route.continue();
    });

    const dashboard = await context.newPage();
    dashboard.setDefaultTimeout(60_000);
    await dashboard.goto(new URL("/dashboard", baseUrl).href, {
      timeout: 60_000,
      waitUntil: "domcontentloaded",
    });
    await dashboard.waitForURL((url) => url.pathname === "/login");
    record(
      assertions,
      "anonymous_dashboard_redirects_to_login",
      new URL(dashboard.url()).pathname === "/login",
    );
    record(
      assertions,
      "anonymous_dashboard_content_is_not_rendered",
      (await dashboard.locator(".dashboard-page").count()) === 0,
    );

    const playground = await context.newPage();
    playground.setDefaultTimeout(60_000);
    await playground.goto(new URL("/playground", baseUrl).href, {
      timeout: 60_000,
      waitUntil: "domcontentloaded",
    });
    await playground.locator(".playground-page").waitFor({ state: "visible" });
    record(
      assertions,
      "anonymous_playground_is_reachable",
      new URL(playground.url()).pathname === "/playground",
    );
    record(
      assertions,
      "anonymous_playground_exposes_model_control",
      (await playground.locator("#playground-model").count()) === 1,
    );
    record(
      assertions,
      "smoke_does_not_attempt_authentication",
      attemptedAuthMutations.length === 0,
    );
    const sessionCookies = (await context.cookies()).filter((cookie) =>
      /(?:session|better-auth)/i.test(cookie.name),
    );
    record(
      assertions,
      "anonymous_context_has_no_session_cookie",
      sessionCookies.length === 0,
    );

    return {
      evidence: {
        assertions: assertions.length,
        blocked_external_requests: blockedExternalRequests.length,
        dashboard_path: new URL(dashboard.url()).pathname,
        object: "anonymous_critical_route_boundaries_gate",
        playground_path: new URL(playground.url()).pathname,
        status: "passed",
      },
      name,
      script,
      status: "passed",
    };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : String(error),
      evidence: {
        assertions_passed: assertions.length,
        blocked_external_requests: blockedExternalRequests.length,
        object: "anonymous_critical_route_boundaries_gate",
        status: "failed",
      },
      name,
      script,
      status: "failed",
    };
  } finally {
    if (browser) {
      await Promise.race([
        browser.close(),
        new Promise((resolveTimeout) => setTimeout(resolveTimeout, 5_000)),
      ]);
    }
  }
}

function record(assertions, name, passed) {
  if (!passed) throw new Error(name);
  assertions.push(name);
}

function parseJson(value) {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function finish({ error_code, message, results, status }) {
  const summary = {
    blocked: results.filter((result) => result.status === "blocked").length,
    failed: results.filter((result) => result.status === "failed").length,
    passed: results.filter((result) => result.status === "passed").length,
    total: results.length || gateCount,
  };
  const output = {
    base_url: baseUrl?.origin ?? "invalid-local-preview-url",
    error_code,
    message,
    object: "public_pages_browser_gate",
    results,
    status,
    summary,
  };
  console.log(JSON.stringify(output, null, 2));

  if (status === "failed") process.exit(1);
  if (status === "blocked") process.exit(2);
  process.exit(0);
}

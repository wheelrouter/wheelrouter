import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, isAbsolute, relative, resolve } from "node:path";

import { resolvePlaywrightModule } from "./resolve-playwright-module.mjs";

const assertion = Object.freeze({
  chatReady: "authenticated_session_chat_ready",
  dashboardReady: "authenticated_session_dashboard_ready",
  failed: "authenticated_session_browser_failed",
  sessionReady: "authenticated_session_api_ready",
  stateSecure: "authenticated_session_storage_state_secure",
  workbenchReady: "authenticated_session_workbench_ready",
});
let browser;
let baseUrl;
let timeoutMs;

try {
  baseUrl = readAppUrl();
  timeoutMs = readTimeout();
  const storageStatePath = readStorageStatePath();
  const playwright = createRequire(import.meta.url)(resolvePlaywrightModule());
  const storageState = await readSecureStorageState(storageStatePath);
  console.log(assertion.stateSecure);

  browser = await playwright.chromium.launch({
    ...readExecutablePath(),
    headless: process.env.SMOKE_AUTH_HEADED !== "1",
  });
  const context = await browser.newContext({
    serviceWorkers: "block",
    storageState,
  });
  await context.route("**/*", async (route) => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.origin !== baseUrl) {
      await route.abort("blockedbyclient");
      return;
    }
    await route.continue();
  });

  await assertSession(context);
  console.log(assertion.sessionReady);

  const page = await context.newPage();
  page.setDefaultTimeout(timeoutMs);
  await assertPage(page, "/workbench", '[data-consumer-home="workbench"]');
  console.log(assertion.workbenchReady);
  await assertPage(page, "/dashboard", "main.dashboard-page");
  console.log(assertion.dashboardReady);
  await assertPage(page, "/chat", '[data-chat-workbench="ready"]');
  console.log(assertion.chatReady);
} catch {
  console.error(assertion.failed);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => undefined);
}

function readAppUrl() {
  const raw = process.env.SMOKE_BASE_URL?.trim() || "http://127.0.0.1:3000";
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(assertion.failed);
  }
  if (
    url.protocol !== "http:" ||
    url.username ||
    url.password ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
  ) {
    throw new Error(assertion.failed);
  }
  return url.origin;
}

function readTimeout() {
  const raw = process.env.SMOKE_AUTH_BROWSER_TIMEOUT_MS?.trim();
  if (!raw) return 60_000;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 5_000 || value > 5 * 60_000) {
    throw new Error(assertion.failed);
  }
  return value;
}

function readExecutablePath() {
  const executablePath = process.env.PLAYWRIGHT_CHROME_PATH?.trim();
  return executablePath ? { executablePath } : {};
}

function readStorageStatePath() {
  const raw = process.env.SMOKE_AUTH_STORAGE_STATE?.trim();
  if (!raw || !isAbsolute(raw)) throw new Error(assertion.failed);
  const authRoot = resolve(".artifacts/auth");
  const candidate = resolve(raw);
  const pathFromRoot = relative(authRoot, candidate);
  if (
    !pathFromRoot ||
    pathFromRoot.startsWith("..") ||
    dirname(candidate) !== authRoot
  ) {
    throw new Error(assertion.failed);
  }
  return candidate;
}

async function readSecureStorageState(path) {
  const directory = dirname(path);
  const artifactsRoot = dirname(directory);
  const artifactsMetadata = await lstat(artifactsRoot);
  const directoryMetadata = await lstat(directory);
  const currentUserId = process.getuid?.();

  if (
    artifactsMetadata.isSymbolicLink() ||
    !artifactsMetadata.isDirectory() ||
    directoryMetadata.isSymbolicLink() ||
    !directoryMetadata.isDirectory() ||
    currentUserId === undefined ||
    artifactsMetadata.uid !== currentUserId ||
    directoryMetadata.uid !== currentUserId ||
    (directoryMetadata.mode & 0o077) !== 0 ||
    (directoryMetadata.mode & 0o500) !== 0o500
  ) {
    throw new Error(assertion.failed);
  }

  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  let contents;
  try {
    const fileMetadata = await handle.stat();
    if (
      !fileMetadata.isFile() ||
      fileMetadata.uid !== currentUserId ||
      (fileMetadata.mode & 0o177) !== 0 ||
      (fileMetadata.mode & 0o400) !== 0o400
    ) {
      throw new Error(assertion.failed);
    }
    contents = await handle.readFile("utf8");
  } finally {
    await handle.close();
  }

  const parsed = JSON.parse(contents);
  if (
    !isRecord(parsed) ||
    !Array.isArray(parsed.cookies) ||
    !Array.isArray(parsed.origins)
  ) {
    throw new Error(assertion.failed);
  }
  return parsed;
}

async function assertSession(context) {
  const response = await context.request.get(
    new URL("/api/auth/get-session", baseUrl).href,
    { timeout: timeoutMs },
  );
  if (!response.ok()) throw new Error(assertion.failed);
  const body = await response.json();
  if (!isRecord(body) || !isRecord(body.user)) {
    throw new Error(assertion.failed);
  }
}

async function assertPage(page, pathname, selector) {
  await page.goto(new URL(pathname, baseUrl).href, {
    timeout: timeoutMs,
    waitUntil: "domcontentloaded",
  });
  const currentUrl = new URL(page.url());
  if (currentUrl.origin !== baseUrl || currentUrl.pathname !== pathname) {
    throw new Error(assertion.failed);
  }
  await page.locator(selector).waitFor({ state: "visible", timeout: timeoutMs });
}

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

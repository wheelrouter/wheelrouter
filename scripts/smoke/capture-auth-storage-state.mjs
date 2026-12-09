import { randomBytes } from "node:crypto";
import { chmod, lstat, mkdir, open, rename, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, relative, resolve } from "node:path";

import { resolvePlaywrightModule } from "./resolve-playwright-module.mjs";

const assertion = Object.freeze({
  browserOpened: "auth_storage_capture_browser_opened",
  failed: "auth_storage_capture_failed",
  sessionReady: "auth_storage_capture_session_ready",
  stateSaved: "auth_storage_capture_state_saved",
});
let browser;
let interrupted = false;
let baseUrl;

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    interrupted = true;
    void browser?.close().catch(() => undefined);
  });
}

try {
  baseUrl = readAppUrl();
  const timeoutMs = readTimeout();
  const artifactDirectory = resolve(".artifacts/auth");
  const storageStatePath = resolveStorageStatePath(artifactDirectory);
  const playwright = createRequire(import.meta.url)(resolvePlaywrightModule());
  await prepareArtifactDirectory(artifactDirectory);
  browser = await playwright.chromium.launch({
    ...readExecutablePath(),
    headless: false,
  });
  console.log(assertion.browserOpened);

  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(Math.min(timeoutMs, 30_000));
  await page.goto(new URL("/login", baseUrl).href, {
    timeout: Math.min(timeoutMs, 60_000),
    waitUntil: "domcontentloaded",
  });

  await waitForAuthenticatedSession(context, timeoutMs);
  console.log(assertion.sessionReady);

  const storageState = await createMinimalStorageState(context);
  await writePrivateJson(storageStatePath, storageState);
  console.log(assertion.stateSaved);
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
  const raw = process.env.SMOKE_AUTH_CAPTURE_TIMEOUT_MS?.trim();
  if (!raw) return 5 * 60_000;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 30_000 || value > 15 * 60_000) {
    throw new Error(assertion.failed);
  }
  return value;
}

function readExecutablePath() {
  const executablePath = process.env.PLAYWRIGHT_CHROME_PATH?.trim();
  return executablePath ? { executablePath } : {};
}

function resolveStorageStatePath(root) {
  const candidate = resolve(
    process.env.SMOKE_AUTH_STORAGE_STATE?.trim() ||
      resolve(root, "storage-state.json"),
  );
  const pathFromRoot = relative(root, candidate);
  if (
    !pathFromRoot ||
    pathFromRoot.startsWith("..") ||
    dirname(candidate) !== root
  ) {
    throw new Error(assertion.failed);
  }
  return candidate;
}

async function prepareArtifactDirectory(directory) {
  const artifactsRoot = dirname(directory);
  await ensureDirectory(artifactsRoot, false);
  await ensureDirectory(directory, true);
  await writePrivateText(resolve(directory, ".gitignore"), "*\n");
}

async function ensureDirectory(path, privateDirectory) {
  try {
    const metadata = await lstat(path);
    if (
      metadata.isSymbolicLink() ||
      !metadata.isDirectory() ||
      (privateDirectory && metadata.uid !== process.getuid?.())
    ) {
      throw new Error(assertion.failed);
    }
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    await mkdir(path, { mode: privateDirectory ? 0o700 : 0o755 });
  }
  if (privateDirectory) await chmod(path, 0o700);
}

async function waitForAuthenticatedSession(context, maximumWaitMs) {
  const deadline = Date.now() + maximumWaitMs;
  while (!interrupted && Date.now() < deadline) {
    try {
      const response = await context.request.get(
        new URL("/api/auth/get-session", baseUrl).href,
        { timeout: 5_000 },
      );
      if (response.ok()) {
        const body = await response.json();
        if (isRecord(body) && isRecord(body.user)) return;
      }
    } catch {
      // The browser may be between the OAuth provider and the local callback.
    }
    await delay(1_000);
  }
  throw new Error(assertion.failed);
}

async function createMinimalStorageState(context) {
  const cookies = (await context.cookies(baseUrl)).filter((cookie) =>
    ["better-auth.session_token", "__Secure-better-auth.session_token"].includes(
      cookie.name,
    ),
  );
  if (cookies.length !== 1 || !cookies[0].httpOnly) {
    throw new Error(assertion.failed);
  }
  return { cookies, origins: [] };
}

async function writePrivateJson(path, value) {
  await writePrivateText(path, `${JSON.stringify(value)}\n`);
}

async function writePrivateText(path, contents) {
  await rejectUnsafeTarget(path);
  const temporaryPath = `${path}.${process.pid}.${randomBytes(8).toString("hex")}.tmp`;
  let handle;
  try {
    handle = await open(temporaryPath, "wx", 0o600);
    await handle.writeFile(contents, { encoding: "utf8" });
    await handle.sync();
    await handle.close();
    handle = undefined;
    await chmod(temporaryPath, 0o600);
    await rejectUnsafeTarget(path);
    await rename(temporaryPath, path);
    await chmod(path, 0o600);
  } finally {
    await handle?.close().catch(() => undefined);
    await rm(temporaryPath, { force: true }).catch(() => undefined);
  }
}

async function rejectUnsafeTarget(path) {
  try {
    const metadata = await lstat(path);
    if (metadata.isSymbolicLink() || !metadata.isFile()) {
      throw new Error(assertion.failed);
    }
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
}

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function delay(milliseconds) {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds));
}

#!/usr/bin/env node
import { spawn } from "node:child_process";
import {
  closeSync,
  existsSync,
  openSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = dirname(fileURLToPath(new URL("../package.json", import.meta.url)));
const tscPath = join(rootDir, "node_modules", "typescript", "bin", "tsc");
const lockPath = join(tmpdir(), "ai-gateway-typecheck.lock");
const timeoutMs = readNonNegativeInteger(
  process.env.TYPECHECK_TIMEOUT_MS,
  600_000,
);
const progressMs = readPositiveInteger(
  process.env.TYPECHECK_PROGRESS_MS,
  15_000,
);
const heapMb = readPositiveInteger(process.env.TYPECHECK_HEAP_MB, 4096);
const startedAt = Date.now();
let timedOut = false;

if (!existsSync(tscPath)) {
  console.error(`[typecheck] TypeScript executable not found at ${tscPath}`);
  process.exit(1);
}

if (!acquireLock()) {
  process.exit(75);
}

const child = spawn(
  process.execPath,
  [
    `--max-old-space-size=${heapMb}`,
    tscPath,
    "--noEmit",
    "--pretty",
    "false",
    ...process.argv.slice(2),
  ],
  {
    cwd: rootDir,
    env: process.env,
    stdio: "inherit",
  },
);

console.error(
  `[typecheck] started pid=${child.pid ?? "unknown"} heap=${heapMb}MB timeout=${formatTimeout(timeoutMs)}`,
);

const progressTimer = setInterval(() => {
  console.error(`[typecheck] still running elapsed=${formatElapsed()}`);
}, progressMs);
progressTimer.unref();

const timeoutTimer =
  timeoutMs > 0
    ? setTimeout(() => {
        timedOut = true;
        clearInterval(progressTimer);
        console.error(
          `[typecheck] timed out after ${formatElapsed()}; set TYPECHECK_TIMEOUT_MS=0 to disable the limit`,
        );
        child.kill("SIGTERM");
        const forceKillTimer = setTimeout(() => child.kill("SIGKILL"), 5_000);
        forceKillTimer.unref();
      }, timeoutMs)
    : null;
timeoutTimer?.unref();

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}

child.on("error", (error) => {
  clearInterval(progressTimer);
  if (timeoutTimer) clearTimeout(timeoutTimer);
  releaseLock();
  console.error(`[typecheck] failed to start: ${error.message}`);
  process.exitCode = 1;
});

child.on("close", (code, signal) => {
  clearInterval(progressTimer);
  if (timeoutTimer) clearTimeout(timeoutTimer);
  releaseLock();

  if (timedOut) {
    process.exitCode = 124;
    return;
  }

  if (signal) {
    console.error(`[typecheck] stopped by ${signal} after ${formatElapsed()}`);
    process.exitCode = 1;
    return;
  }

  console.error(
    `[typecheck] completed exit=${code ?? 1} elapsed=${formatElapsed()}`,
  );
  process.exitCode = code ?? 1;
});

process.on("exit", releaseLock);

function formatElapsed() {
  return `${Math.ceil((Date.now() - startedAt) / 1000)}s`;
}

function formatTimeout(value) {
  return value === 0 ? "disabled" : `${Math.ceil(value / 1000)}s`;
}

function readNonNegativeInteger(value, fallback) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

function readPositiveInteger(value, fallback) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function acquireLock() {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const descriptor = openSync(lockPath, "wx");
      writeFileSync(
        descriptor,
        JSON.stringify({
          args: process.argv.slice(2),
          pid: process.pid,
          startedAt: new Date().toISOString(),
        }),
      );
      closeSync(descriptor);
      return true;
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;

      const owner = readLockOwner();
      if (owner && isProcessRunning(owner.pid)) {
        console.error(
          `[typecheck] another check is already running pid=${owner.pid} started=${owner.startedAt ?? "unknown"}`,
        );
        return false;
      }

      try {
        unlinkSync(lockPath);
      } catch (unlinkError) {
        if (unlinkError?.code !== "ENOENT") throw unlinkError;
      }
    }
  }

  console.error("[typecheck] could not acquire the single-flight lock");
  return false;
}

function readLockOwner() {
  try {
    const value = JSON.parse(readFileSync(lockPath, "utf8"));
    return Number.isSafeInteger(value?.pid) && value.pid > 0 ? value : null;
  } catch {
    return null;
  }
}

function isProcessRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

function releaseLock() {
  const owner = readLockOwner();
  if (owner?.pid !== process.pid) return;

  try {
    unlinkSync(lockPath);
  } catch (error) {
    if (error?.code !== "ENOENT") {
      console.error(`[typecheck] failed to release lock: ${error.message}`);
    }
  }
}

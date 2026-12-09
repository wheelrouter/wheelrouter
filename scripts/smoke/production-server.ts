import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createServer } from "node:net";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { loadEnv } from "vite";

type Assertion = { name: string; passed: boolean; value?: unknown };

const rootDir = fileURLToPath(new URL("../..", import.meta.url));
const serverEntry = fileURLToPath(
  new URL("../../.output/server/index.mjs", import.meta.url),
);
const runtimeEnv = {
  ...loadEnv(process.env.NODE_ENV ?? "production", rootDir, ""),
  ...process.env,
};
const expectedDeploymentCommit =
  runtimeEnv.RENDER_GIT_COMMIT?.trim() ||
  runtimeEnv.RAILWAY_GIT_COMMIT_SHA?.trim() ||
  null;
const assertions: Array<Assertion> = [];
let child: ChildProcessWithoutNullStreams | null = null;
let stderr = "";

try {
  assert(
    Boolean(runtimeEnv.WORKSPACE_INVITATION_ENCRYPTION_KEY?.trim()),
    "production_workspace_invitation_encryption_key_configured",
  );
  if (!runtimeEnv.WORKSPACE_INVITATION_ENCRYPTION_KEY?.trim()) {
    throw new Error(
      "WORKSPACE_INVITATION_ENCRYPTION_KEY is required in production.",
    );
  }
  assert(existsSync(serverEntry), "production_server_entry_exists", {
    server_entry: ".output/server/index.mjs",
  });

  if (!existsSync(serverEntry)) {
    throw new Error("Run vite build before the production server smoke.");
  }

  const port = await findAvailablePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, [serverEntry], {
    cwd: rootDir,
    env: {
      ...runtimeEnv,
      HOST: "127.0.0.1",
      NITRO_HOST: "127.0.0.1",
      NITRO_PORT: String(port),
      NODE_ENV: "production",
      PORT: String(port),
    },
    stdio: ["pipe", "pipe", "pipe"],
  });
  child.stdout.on("data", () => undefined);
  child.stderr.on("data", (chunk) => {
    stderr = `${stderr}${String(chunk)}`.slice(-8_000);
  });

  await waitForServer(`${baseUrl}/api/auth/get-session`, child);

  const home = await probe(`${baseUrl}/`);
  assert(
    home.status === 200 &&
      home.contentType.includes("text/html") &&
      home.body.toLowerCase().includes("<!doctype html"),
    "production_home_ssr_returns_html",
    summarize(home),
  );

  const dashboard = await probe(`${baseUrl}/dashboard`);
  assert(
    dashboard.status === 307 && dashboard.location === "/login",
    "production_dashboard_redirects_unauthenticated_user",
    summarize(dashboard),
  );

  const workbench = await probe(`${baseUrl}/workbench`);
  assert(
    workbench.status === 307 && workbench.location === "/login",
    "production_workbench_guards_unauthenticated_compatibility_entry",
    summarize(workbench),
  );

  const session = await probe(`${baseUrl}/api/auth/get-session`);
  assert(
    session.status === 200 && session.json === null,
    "production_session_endpoint_returns_json",
    summarize(session),
  );

  const health = await probe(`${baseUrl}/api/health`);
  assert(
    health.status === 200 &&
      readRecord(health.json).object === "deployment_liveness" &&
      readRecord(health.json).status === "ok" &&
      readRecord(health.json).commit === expectedDeploymentCommit,
    "production_liveness_returns_healthy_json",
    summarize(health),
  );

  const readiness = await probe(`${baseUrl}/api/readiness`);
  assert(
    readiness.status === 200 &&
      readRecord(readiness.json).object === "deployment_readiness" &&
      readRecord(readiness.json).status === "ready" &&
      readRecord(readiness.json).commit === expectedDeploymentCommit,
    "production_readiness_verifies_database",
    summarize(readiness),
  );

  const keys = await probe(`${baseUrl}/api/keys`);
  assert(
    keys.status === 401 && readRecord(keys.json).code === "unauthorized",
    "production_api_keys_rejects_unauthenticated_user",
    summarize(keys),
  );

  await stopChild(child);
  child = null;

  const unavailablePort = await findAvailablePort();
  const unavailableBaseUrl = `http://127.0.0.1:${unavailablePort}`;
  child = spawn(process.execPath, [serverEntry], {
    cwd: rootDir,
    env: {
      ...runtimeEnv,
      DATABASE_URL:
        "postgresql://readiness:readiness@127.0.0.1:1/readiness",
      HOST: "127.0.0.1",
      NITRO_HOST: "127.0.0.1",
      NITRO_PORT: String(unavailablePort),
      NODE_ENV: "production",
      PGCONNECT_TIMEOUT: "1",
      PORT: String(unavailablePort),
    },
    stdio: ["pipe", "pipe", "pipe"],
  });
  child.stdout.on("data", () => undefined);
  child.stderr.on("data", (chunk) => {
    stderr = `${stderr}${String(chunk)}`.slice(-8_000);
  });

  await waitForServer(`${unavailableBaseUrl}/api/health`, child);

  const unavailableHealth = await probe(`${unavailableBaseUrl}/api/health`);
  assert(
    unavailableHealth.status === 200,
    "production_liveness_stays_healthy_without_database",
    summarize(unavailableHealth),
  );

  const unavailableReadiness = await probe(
    `${unavailableBaseUrl}/api/readiness`,
  );
  assert(
    unavailableReadiness.status === 503 &&
      readRecord(unavailableReadiness.json).status === "unavailable",
    "production_readiness_fails_closed_without_database",
    summarize(unavailableReadiness),
  );
} catch (error) {
  assert(false, "production_server_runtime_unhandled_error", {
    message: error instanceof Error ? error.message : String(error),
    stderr: stderr || null,
  });
} finally {
  await stopChild(child);
}

const failed = assertions.filter((assertion) => !assertion.passed);
const result = {
  assertions,
  object: "production_server_runtime_smoke",
  ready: failed.length === 0,
  status: failed.length === 0 ? "passed" : "failed",
  summary: {
    failed_assertions: failed.length,
    passed_assertions: assertions.length - failed.length,
    total_assertions: assertions.length,
  },
};

process.stdout.write(
  `${process.argv.includes("--json") ? JSON.stringify(result, null, 2) : result.status}\n`,
);
if (failed.length > 0) process.exitCode = 1;

function assert(passed: boolean, name: string, value?: unknown) {
  assertions.push({ name, passed, ...(value === undefined ? {} : { value }) });
}

async function probe(url: string) {
  const response = await fetch(url, {
    headers: { "x-forwarded-for": "127.0.0.1" },
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
  });
  const body = await response.text();
  let json: unknown;

  try {
    json = JSON.parse(body);
  } catch {
    json = undefined;
  }

  return {
    body,
    contentType: response.headers.get("content-type") ?? "",
    json,
    location: response.headers.get("location"),
    status: response.status,
  };
}

function summarize(probeResult: Awaited<ReturnType<typeof probe>>) {
  return {
    content_type: probeResult.contentType || null,
    location: probeResult.location,
    status: probeResult.status,
  };
}

function readRecord(input: unknown): Record<string, unknown> {
  return input && typeof input === "object"
    ? (input as Record<string, unknown>)
    : {};
}

async function waitForServer(
  url: string,
  server: ChildProcessWithoutNullStreams,
) {
  const deadline = Date.now() + 30_000;
  let lastError: unknown;

  while (Date.now() < deadline) {
    if (server.exitCode !== null) {
      throw new Error(
        `Production server exited with status ${server.exitCode}: ${stderr}`,
      );
    }

    try {
      const response = await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(5_000),
      });
      if (response.status < 500) return;
      lastError = new Error(`Readiness returned ${response.status}.`);
    } catch (error) {
      lastError = error;
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error(`Production server did not become ready: ${String(lastError)}`);
}

async function stopChild(server: ChildProcessWithoutNullStreams | null) {
  if (!server || server.exitCode !== null) return;

  await new Promise<void>((resolve) => {
    const timeout = setTimeout(() => {
      server.kill("SIGKILL");
      resolve();
    }, 5_000);
    server.once("close", () => {
      clearTimeout(timeout);
      resolve();
    });
    server.kill("SIGTERM");
  });
}

function findAvailablePort() {
  return new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (address && typeof address === "object") {
          resolve(address.port);
          return;
        }

        reject(new Error("Could not allocate a production smoke port."));
      });
    });
  });
}

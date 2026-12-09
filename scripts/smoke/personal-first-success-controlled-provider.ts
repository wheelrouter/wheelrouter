import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { createProductionBuildEnvironment } from "../lib/production-build-env";

const rootDir = fileURLToPath(new URL("../..", import.meta.url));
const runtimeEnv = {
  ...loadEnv(process.env.NODE_ENV ?? "development", rootDir, ""),
  ...process.env,
};
const tsxCli = fileURLToPath(
  new URL("../../node_modules/tsx/dist/cli.mjs", import.meta.url),
);
const viteCli = fileURLToPath(
  new URL("../../node_modules/vite/bin/vite.js", import.meta.url),
);
const productionServer = fileURLToPath(
  new URL("../../.output/server/index.mjs", import.meta.url),
);

const reuseProductionApp = process.argv.includes("--reuse-production-app");
const explicitProductionApp = process.argv.includes("--production-app");
const devApp = process.argv.includes("--dev-app");
if (devApp && (explicitProductionApp || reuseProductionApp)) {
  throw new Error(
    "--dev-app cannot be combined with --production-app or --reuse-production-app",
  );
}
const productionApp = !devApp;
const appPort = await readAppPort();
const appBaseUrl = `http://127.0.0.1:${appPort}`;
let runtimeIsolationDir: string | null = null;
let viteRuntimeEnv = runtimeEnv;
let fakeProvider: Awaited<ReturnType<typeof startFakeOpenAIProvider>> | null =
  null;
let app: ChildProcessWithoutNullStreams | null = null;
let appOutput = "";
const workspaceBudgetSmoke = process.argv.includes(
  "--workspace-budget-enforcement",
);
const fusionRuntimeSmoke = process.argv.includes("--fusion-runtime");
const appRankingsRuntimeSmoke = process.argv.includes("--app-rankings-runtime");
const dashboardManagementKeyLifecycleSmoke = process.argv.includes(
  "--dashboard-management-key-lifecycle",
);
const billingRecoveryRuntimeSmoke = process.argv.includes(
  "--billing-recovery-runtime",
);
const workspaceMembersRuntimeSmoke = process.argv.includes(
  "--workspace-members-runtime",
);
const responsesEmbeddingsBillingRuntimeSmoke =
  process.argv.includes("--responses-embeddings-billing-runtime") ||
  process.argv.includes("--responses-embeddings-byok-runtime") ||
  process.argv.includes("--chat-byok-failure-runtime");
const openRouterRuntimeCatalogSmoke = process.argv.includes(
  "--openrouter-runtime-catalog",
);
const debugApp = process.argv.includes("--debug-app");
const noArtifacts = process.argv.includes("--no-artifacts");

try {
  if (!reuseProductionApp) {
    runtimeIsolationDir = await mkdtemp(
      join(rootDir, "node_modules", ".ai-gateway-controlled-runtime-"),
    );
    viteRuntimeEnv = {
      ...runtimeEnv,
      AI_GATEWAY_NITRO_BUILD_DIR: join(runtimeIsolationDir, "nitro"),
      AI_GATEWAY_VITE_CACHE_DIR: join(runtimeIsolationDir, "vite"),
    };
  }
  if (productionApp && !reuseProductionApp) {
    await buildProductionApp(viteRuntimeEnv);
  }
  fakeProvider = await startFakeOpenAIProvider();
  app = await startApp(fakeProvider.baseUrl, appPort, appBaseUrl);
  await waitForHttp(`${appBaseUrl}/api/auth/get-session`, app);

  const smokeScript = workspaceBudgetSmoke
    ? "scripts/smoke/workspace-budget-enforcement.ts"
    : fusionRuntimeSmoke
      ? "scripts/smoke/fusion-runtime.ts"
      : appRankingsRuntimeSmoke
        ? "scripts/smoke/app-rankings-runtime.ts"
        : dashboardManagementKeyLifecycleSmoke
          ? "scripts/smoke/dashboard-management-key-lifecycle.ts"
          : billingRecoveryRuntimeSmoke
            ? "scripts/smoke/billing-recovery-runtime.ts"
            : workspaceMembersRuntimeSmoke
              ? "scripts/smoke/workspace-members-runtime.ts"
              : responsesEmbeddingsBillingRuntimeSmoke
                ? "scripts/smoke/responses-embeddings-byok-runtime.ts"
                : openRouterRuntimeCatalogSmoke
                  ? "scripts/smoke/openrouter-runtime-catalog.ts"
                : "scripts/smoke/personal-first-success.ts";
  const smokeArgs =
    workspaceBudgetSmoke ||
    fusionRuntimeSmoke ||
    appRankingsRuntimeSmoke ||
    dashboardManagementKeyLifecycleSmoke ||
    billingRecoveryRuntimeSmoke ||
    workspaceMembersRuntimeSmoke ||
    responsesEmbeddingsBillingRuntimeSmoke ||
    openRouterRuntimeCatalogSmoke
      ? [tsxCli, smokeScript, "--json"]
      : [
          tsxCli,
          smokeScript,
          "--json",
          "--allow-runtime-blockers",
          "--controlled-provider-fixture",
        ];
  if (noArtifacts) smokeArgs.push("--no-artifacts");
  if (process.argv.includes("--stream-outcomes-only")) smokeArgs.push("--stream-outcomes-only");
  const smoke = await runChild(
    process.execPath,
    smokeArgs,
    {
      ...runtimeEnv,
      OPENAI_BASE_URL: fakeProvider.baseUrl,
      SMOKE_FAKE_PROVIDER_ORIGIN: new URL(fakeProvider.baseUrl).origin,
      SMOKE_CONTROLLED_PROVIDER_APP_MANAGED: "1",
      SMOKE_BASE_URL: appBaseUrl,
      SMOKE_FETCH_TIMEOUT_MS: runtimeEnv.SMOKE_FETCH_TIMEOUT_MS ?? "120000",
    },
    workspaceBudgetSmoke
      ? "workspace-budget-enforcement"
      : fusionRuntimeSmoke
        ? "fusion-runtime"
        : appRankingsRuntimeSmoke
          ? "app-rankings-runtime"
          : dashboardManagementKeyLifecycleSmoke
            ? "dashboard-management-key-lifecycle"
            : billingRecoveryRuntimeSmoke
              ? "billing-recovery-runtime"
              : workspaceMembersRuntimeSmoke
                ? "workspace-members-runtime"
                : responsesEmbeddingsBillingRuntimeSmoke
                  ? "responses-embeddings-billing-runtime"
                  : openRouterRuntimeCatalogSmoke
                    ? "openrouter-runtime-catalog"
                  : "personal-first-success",
  );

  process.stdout.write(smoke.stdout);
  process.stderr.write(smoke.stderr);

  const smokeResultStatus = readSmokeResultStatus(smoke.stdout);
  const shouldRunPageEvidenceGates =
    smoke.status === 0 && smokeResultStatus === "passed" && !process.argv.includes("--stream-outcomes-only");
  if (smoke.status !== 0) {
    process.exitCode = smoke.status;
  } else if (smokeResultStatus !== "passed") {
    process.exitCode = 1;
  }

  if (
    shouldRunPageEvidenceGates &&
    !noArtifacts &&
    !workspaceBudgetSmoke &&
    !fusionRuntimeSmoke &&
    !appRankingsRuntimeSmoke &&
    !dashboardManagementKeyLifecycleSmoke &&
    !billingRecoveryRuntimeSmoke &&
    !workspaceMembersRuntimeSmoke &&
    !responsesEmbeddingsBillingRuntimeSmoke &&
    !openRouterRuntimeCatalogSmoke
  ) {
    for (const check of [
      "scripts/check-first-success-page-evidence-contract.ts",
      "scripts/smoke/playground-first-success-browser.ts",
    ]) {
      const result = await runChild(
        process.execPath,
        [tsxCli, check],
        runtimeEnv,
        check,
      );
      process.stdout.write(result.stdout);
      process.stderr.write(result.stderr);

      if (result.status !== 0) {
        process.exitCode = result.status ?? 1;
        break;
      }
    }
  }
} finally {
  await stopChild(app);
  await stopChild(fakeProvider?.process ?? null);
  if (runtimeIsolationDir) {
    await rm(runtimeIsolationDir, { force: true, recursive: true });
  }
}

function readSmokeResultStatus(stdout: string) {
  try {
    const parsed = JSON.parse(stdout) as { status?: unknown };
    return parsed.status === "passed" ||
      parsed.status === "blocked" ||
      parsed.status === "failed"
      ? parsed.status
      : "unknown";
  } catch {
    return "unknown";
  }
}

async function startFakeOpenAIProvider() {
  const child = spawn(
    process.execPath,
    [tsxCli, "scripts/smoke/fake-openai-provider.ts", "0"],
    {
      cwd: rootDir,
      env: runtimeEnv,
      stdio: ["pipe", "pipe", "pipe"],
    },
  );
  try {
    const ready = await readReadyLine(child, "fake OpenAI provider");
    const baseUrl = typeof ready.base_url === "string" ? ready.base_url : null;

    if (!baseUrl) {
      throw new Error("fake OpenAI provider did not print base_url");
    }

    return { baseUrl, process: child };
  } catch (error) {
    await stopChild(child);
    throw error;
  }
}

async function startApp(
  openAIBaseUrl: string,
  port: number,
  appBaseUrl: string,
) {
  const child = spawn(
    process.execPath,
    productionApp
      ? [productionServer]
      : [
          viteCli,
          "dev",
          "--port",
          String(port),
          "--strictPort",
          "--host",
          "127.0.0.1",
        ],
    {
      cwd: rootDir,
      env: {
        ...viteRuntimeEnv,
        BETTER_AUTH_URL: appBaseUrl,
        HTTP_PROXY: "",
        HTTPS_PROXY: "",
        ALL_PROXY: "",
        SUB2API_ENABLED: "false",
        SUB2API_MANAGED_ENABLED: "false",
        // Exercise the production artifact on explicit loopback fixtures.
        // This is not certification of a public HTTPS production origin.
        ...(productionApp ? { NODE_ENV: "test" } : {}),
        HOST: "127.0.0.1",
        PORT: String(port),
        ...(workspaceBudgetSmoke
          ? { FREE_MONTHLY_COST_LIMIT_MICRO_USD: "1000000000" }
          : {}),
        OPENAI_API_KEY: responsesEmbeddingsBillingRuntimeSmoke
          ? "fixture-provider-shared-key-fails"
          : readFixtureApiKey(),
        OPENAI_BASE_URL: openAIBaseUrl,
        ...(openRouterRuntimeCatalogSmoke
          ? {
              OPENROUTER_API_KEY: "",
              OPENROUTER_BASE_URL: openAIBaseUrl,
            }
          : {}),
      },
      stdio: ["pipe", "pipe", "pipe"],
    },
  );
  child.stdout.on("data", (chunk) => {
    appendAppOutput(chunk);
    if (debugApp) process.stderr.write(chunk);
  });
  child.stderr.on("data", (chunk) => {
    appendAppOutput(chunk);
    if (debugApp) process.stderr.write(chunk);
  });
  return child;
}

async function buildProductionApp(env: NodeJS.ProcessEnv) {
  process.stderr.write("[controlled-provider] Building production app...\n");
  const result = await runChild(
    process.execPath,
    [viteCli, "build"],
    createProductionBuildEnvironment(env),
    "production app build",
  );

  if (result.status !== 0) {
    process.stdout.write(result.stdout);
    process.stderr.write(result.stderr);
    throw new Error(`Production app build failed with status ${result.status}`);
  }
}

async function runChild(
  command: string,
  args: Array<string>,
  env: NodeJS.ProcessEnv,
  label: string,
) {
  return new Promise<{
    status: number | null;
    stderr: string;
    stdout: string;
  }>((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: rootDir,
      env,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", reject);
    child.on("close", (status) => {
      if (status === null) {
        reject(new Error(`${label} exited without a status code`));
        return;
      }

      resolve({ status, stderr, stdout });
    });
  });
}

async function readReadyLine(
  child: ChildProcessWithoutNullStreams,
  label: string,
) {
  return new Promise<Record<string, unknown>>((resolve, reject) => {
    let stdout = "";
    let stderr = "";
    const timeout = setTimeout(() => {
      reject(new Error(`${label} did not become ready. stderr: ${stderr}`));
    }, 15_000);

    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
      const line = stdout.split("\n").find((candidate) => candidate.trim());
      if (!line) return;

      try {
        clearTimeout(timeout);
        resolve(JSON.parse(line) as Record<string, unknown>);
      } catch (error) {
        clearTimeout(timeout);
        reject(error);
      }
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.on("exit", (status) => {
      if (status !== null && status !== 0) {
        clearTimeout(timeout);
        reject(
          new Error(`${label} exited early with status ${status}: ${stderr}`),
        );
      }
    });
  });
}

async function waitForHttp(url: string, child: ChildProcessWithoutNullStreams) {
  const deadline =
    Date.now() +
    (productionApp
      ? 30_000
      : readReadyTimeoutMs(runtimeEnv.SMOKE_VITE_READY_TIMEOUT_MS));
  let lastError: unknown;

  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(
        `App exited with status ${child.exitCode} before ${url} became reachable`,
      );
    }

    try {
      const response = await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(15_000),
      });
      const bodyText = await response.text();
      if (response.status === 200 && bodyText.trim() === "null") return;
      lastError = new Error(
        `Auth readiness returned status ${response.status}: ${bodyText.slice(0, 240)}`,
      );
    } catch (error) {
      lastError = error;
    }

    await sleep(500);
  }

  throw new Error(
    `App did not become reachable at ${url}: ${String(lastError)}\n${appOutput}`,
  );
}

function appendAppOutput(chunk: Buffer | string) {
  appOutput += String(chunk);
  if (appOutput.length > 6_000) appOutput = appOutput.slice(-6_000);
}

function readReadyTimeoutMs(value: string | undefined) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 30_000 ? parsed : 180_000;
}

async function stopChild(child: ChildProcessWithoutNullStreams | null) {
  if (!child || child.killed) return;

  await new Promise<void>((resolve) => {
    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      resolve();
    }, 5_000);
    child.once("close", () => {
      clearTimeout(timeout);
      resolve();
    });
    child.kill("SIGTERM");
  });
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readAppPort() {
  if (!runtimeEnv.CONTROLLED_PROVIDER_APP_PORT) {
    return findAvailablePort();
  }

  const value = Number(runtimeEnv.CONTROLLED_PROVIDER_APP_PORT);
  return Number.isSafeInteger(value) && value > 0 && value <= 65_535
    ? value
    : findAvailablePort();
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

        reject(new Error("Could not allocate a controlled provider app port"));
      });
    });
  });
}

function readFixtureApiKey() {
  // Never forward a developer's real credential from an ambient env file to
  // the fixture, even though the provider itself is loopback-only.
  return "fixture-key";
}

import { existsSync, readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseEnv } from "node:util";

const root = fileURLToPath(new URL("../", import.meta.url));
const models = [
  "gpt-6.1-sol",
  "gpt-6.1-terra",
  "gpt-6-astra",
  "gpt-6-sol",
  "gpt-6-luna",
];

export function buildLocalOpenAIEnvironment(
  source,
  sessionConfig,
  inherited = {},
  port = "3002",
) {
  const base = new URL(source.OPENAI_BASE_URL || "https://api.openai.com/v1");
  if (
    base.origin !== "https://api.openai.com" ||
    base.pathname.replace(/\/+$/, "") !== "/v1" ||
    base.username ||
    base.password ||
    base.search ||
    base.hash
  ) {
    throw new Error(
      "Real OpenAI mode requires the official https://api.openai.com/v1 endpoint.",
    );
  }
  const key = source.OPENAI_API_KEY?.trim();
  if (!key || key === "xxx" || /fixture|replace-with|synthetic/i.test(key)) {
    throw new Error("A real server-only OPENAI_API_KEY is required.");
  }
  const database = new URL(source.DATABASE_URL);
  if (
    !["127.0.0.1", "localhost"].includes(database.hostname) ||
    database.port !== "55479"
  ) {
    throw new Error(
      "The isolated loopback preview PostgreSQL instance is required.",
    );
  }
  database.pathname = "/wheelrouter_local_preview";
  if (!/^\d+$/.test(port) || Number(port) < 1024 || Number(port) > 65535)
    throw new Error("Invalid local port.");
  for (const name of [
    "BETTER_AUTH_SECRET",
    "BYOK_ENCRYPTION_KEY",
    "WORKSPACE_INVITATION_ENCRYPTION_KEY",
  ]) {
    if (!sessionConfig[name]) throw new Error(`Missing isolated ${name}.`);
  }
  const env = { ...inherited };
  for (const name of Object.keys(source)) env[name] = "";
  for (const name of Object.keys(env)) {
    if (
      /API_KEY|SECRET|TOKEN|CLIENT_ID|BASE_URL|DATABASE_URL|PROXY|SENTRY|RESEND|STRIPE|RENDER/.test(
        name,
      )
    )
      env[name] = "";
  }
  return {
    ...env,
    NODE_ENV: "development",
    DATABASE_URL: database.toString(),
    BETTER_AUTH_SECRET: sessionConfig.BETTER_AUTH_SECRET,
    BYOK_ENCRYPTION_KEY: sessionConfig.BYOK_ENCRYPTION_KEY,
    WORKSPACE_INVITATION_ENCRYPTION_KEY:
      sessionConfig.WORKSPACE_INVITATION_ENCRYPTION_KEY,
    BETTER_AUTH_URL: `http://127.0.0.1:${port}`,
    AUTH_ALLOW_LOCAL_ACCOUNT_CREATION: "false",
    INVITE_EMAIL_ALLOWLIST: "preview@example.invalid",
    INVITE_WALLET_ALLOWLIST: "",
    VITE_AUTH_SOCIAL_PROVIDERS: "",
    BILLING_PURCHASES_ENABLED: "false",
    OPENAI_API_KEY: key,
    OPENAI_BASE_URL: "https://api.openai.com/v1",
    HTTPS_PROXY: source.HTTPS_PROXY || inherited.HTTPS_PROXY || "",
    HTTP_PROXY: source.HTTP_PROXY || inherited.HTTP_PROXY || "",
    ALL_PROXY: "",
    SUB2API_ENABLED: "false",
    SUB2API_MANAGED_ENABLED: "false",
    SUB2API_CONNECTED_CHAT_ENABLED: "false",
    PROVIDER_CHANNEL_RUNTIME_ENABLED: "false",
    MANAGED_RECOVERY_ENABLED: "false",
    PLATFORM_ALLOWED_MODELS: models.map((id) => `openai/${id}`).join(","),
    WHEELROUTER_ADVISOR_MODEL: "openai/gpt-6.1-sol",
    WHEELROUTER_SUBAGENT_MODEL: "openai/gpt-6.1-sol",
    AI_GATEWAY_NITRO_BUILD_DIR: `node_modules/.nitro/local-openai-${port}`,
    AI_GATEWAY_VITE_CACHE_DIR: `node_modules/.vite/local-openai-${port}`,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const source = {};
  for (const file of [
    ".env",
    ".env.local",
    ".env.development",
    ".env.development.local",
  ]) {
    const path = new URL(file, new URL("../", import.meta.url));
    if (existsSync(path))
      Object.assign(source, parseEnv(readFileSync(path, "utf8")));
  }
  const sessionConfig = JSON.parse(
    readFileSync(
      new URL("../preview.local/config.json", import.meta.url),
      "utf8",
    ),
  );
  const port = process.env.WHEELROUTER_LOCAL_PORT || "3002";
  const env = buildLocalOpenAIEnvironment(
    source,
    sessionConfig,
    process.env,
    port,
  );
  console.log(
    JSON.stringify({
      mode: "real_openai_local",
      origin: env.BETTER_AUTH_URL,
      upstream: env.OPENAI_BASE_URL,
      database: "wheelrouter_local_preview",
      models,
      purchasesEnabled: false,
      configurationValid: true,
      note: "Real upstream costs; isolated local granted credits. Not production release or spend-cap certification.",
    }),
  );
  if (!process.argv.includes("--check")) {
    // No fixture, relay, seed, migration, or secret-bearing configuration file.
    const app = spawn(
      process.execPath,
      [
        "node_modules/vite/bin/vite.js",
        "dev",
        "--port",
        port,
        "--strictPort",
        "--host",
        "127.0.0.1",
      ],
      { cwd: root, env, stdio: "inherit" },
    );
    for (const signal of ["SIGINT", "SIGTERM"])
      process.on(signal, () => app.kill(signal));
    app.on("exit", (code) => {
      process.exitCode = code ?? 1;
    });
  }
}

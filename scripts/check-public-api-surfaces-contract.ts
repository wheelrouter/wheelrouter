import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const smokePath = "scripts/smoke/public-api-surfaces.mjs";
const smoke = readFileSync(smokePath, "utf8");
const failures: Array<string> = [];
const requests: Array<{
  authorization: string | undefined;
  body: string;
  cookie: string | undefined;
  method: string | undefined;
  path: string | undefined;
}> = [];

requireIncludes(smoke, [
  'new Set(["127.0.0.1", "::1", "localhost"])',
  'readSurface("/v1/chat/completions", "application/json", {',
  'method: "POST"',
  'readSurface("/api/v1/provider-channels", "application/json")',
  "surface.status === 401 || surface.status === 403",
  "`${name}_uses_json_error_envelope`",
  "`${name}_does_not_expose_sensitive_fields`",
  '!response.headers.has("set-cookie")',
]);

const server = createServer(async (request, response) => {
  const chunks: Array<Buffer> = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  requests.push({
    authorization: request.headers.authorization,
    body: Buffer.concat(chunks).toString("utf8"),
    cookie: request.headers.cookie,
    method: request.method,
    path: request.url,
  });

  if (request.url === "/api/v1/models" || request.url === "/v1/models") {
    json(response, 200, {
      data: [
        {
          created: 1,
          id: "fixture/model",
          object: "model",
          owned_by: "fixture",
        },
      ],
      ...(request.url === "/v1/models" ? { object: "list" } : {}),
    });
    return;
  }

  if (request.url === "/openapi.json") {
    json(response, 200, {
      components: {
        securitySchemes: {
          bearerAuth: { scheme: "bearer", type: "http" },
        },
      },
      openapi: "3.1.0",
      paths: {
        "/api/v1/models": { get: { operationId: "listModels" } },
        "/v1/chat/completions": {
          post: { operationId: "createChatCompletionOpenAiAlias" },
        },
        "/v1/models": { get: { operationId: "listModelsOpenAiAlias" } },
      },
      servers: [{ url: "https://gateway.example" }],
    });
    return;
  }

  if (request.url === "/openapi.yaml") {
    response.statusCode = 200;
    response.setHeader("content-type", "application/yaml");
    response.end(`openapi: 3.1.0
paths:
  /api/v1/models:
    get:
      operationId: listModels
  /v1/models:
    get:
      operationId: listModelsOpenAiAlias
  /v1/chat/completions:
    post:
      operationId: createChatCompletionOpenAiAlias
`);
    return;
  }

  if (
    request.url === "/v1/chat/completions" ||
    request.url === "/api/v1/provider-channels"
  ) {
    json(response, 401, {
      error: {
        code: "missing_api_key",
        message: "Missing bearer API key.",
        type: "authentication_error",
      },
    });
    return;
  }

  json(response, 404, { error: { code: "not_found" } });
});

await new Promise<void>((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", resolve);
});

try {
  const address = server.address();
  if (!address || typeof address === "string") {
    fail("loopback fixture did not expose a TCP port");
  } else {
    const { stdout } = await execFileAsync(process.execPath, [smokePath], {
      env: {
        ...process.env,
        SMOKE_BASE_URL: `http://127.0.0.1:${address.port}`,
      },
    });
    const report = JSON.parse(stdout) as {
      assertions?: number;
      status?: string;
      surfaces?: Array<{ method?: string; path?: string; status?: number }>;
    };
    check("loopback_smoke_passes", report.status === "passed");
    check(
      "protected_surfaces_report_auth_rejection",
      report.surfaces?.some(
        (surface) =>
          surface.method === "POST" &&
          surface.path === "/v1/chat/completions" &&
          surface.status === 401,
      ) === true &&
        report.surfaces?.some(
          (surface) =>
            surface.method === "GET" &&
            surface.path === "/api/v1/provider-channels" &&
            surface.status === 401,
        ) === true,
    );
  }
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
} finally {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}

check("all_expected_surfaces_were_read_once", requests.length === 6);
check(
  "probe_never_sends_credentials",
  requests.every(
    (request) =>
      request.authorization === undefined && request.cookie === undefined,
  ),
);
const chat = requests.find(
  (request) => request.path === "/v1/chat/completions",
);
check(
  "chat_probe_is_minimal_post",
  chat?.method === "POST" &&
    JSON.parse(chat.body).model === "smoke/auth-boundary" &&
    JSON.parse(chat.body).messages?.[0]?.content ===
      "Authentication boundary probe.",
);
const management = requests.find(
  (request) => request.path === "/api/v1/provider-channels",
);
check(
  "management_probe_is_read_only",
  management?.method === "GET" && management.body === "",
);

if (failures.length > 0) {
  console.error("Public API surfaces contract failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("Public API surfaces contract passed.");

function json(
  response: import("node:http").ServerResponse,
  status: number,
  body: unknown,
) {
  response.statusCode = status;
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify(body));
}

function requireIncludes(contents: string, needles: Array<string>) {
  for (const needle of needles) {
    check(`source_contains_${needle}`, contents.includes(needle));
  }
}

function check(name: string, passed: boolean) {
  if (!passed) failures.push(name);
}

function fail(message: string) {
  failures.push(message);
}

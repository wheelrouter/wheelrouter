import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { promisify } from "node:util";

import { apiExamples, sdkExamples } from "../src/components/docs/docs-copy";
import { buildDeveloperQuickstart } from "../src/lib/developer-quickstart";

const execFileAsync = promisify(execFile);
const model = "openai/gpt-4.1-mini";
const prompt = "Say hello in one sentence.";
const expectedBody = {
  model,
  messages: [{ role: "user", content: prompt }],
};

const sourceAudit = auditPublishedSources();
assertCanonicalDocsExamples();

const received: Array<{
  authorization: string | undefined;
  body: unknown;
  method: string | undefined;
  path: string | undefined;
}> = [];
let rejectNext = false;
const server = createServer(async (request, response) => {
  const chunks: Array<Buffer> = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  const text = Buffer.concat(chunks).toString("utf8");
  received.push({
    authorization: request.headers.authorization,
    body: text ? JSON.parse(text) : null,
    method: request.method,
    path: request.url,
  });

  response.setHeader("content-type", "application/json");
  if (rejectNext) {
    rejectNext = false;
    response.statusCode = 429;
    response.end(JSON.stringify({ code: "rate_limited", error: "fixture rejection" }));
    return;
  }
  response.statusCode = 200;
  response.end(JSON.stringify({
    choices: [{ message: { content: "Loopback response", role: "assistant" } }],
    id: "quickstart-loopback",
    model,
    object: "chat.completion",
  }));
});

await new Promise<void>((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", resolve);
});

try {
  const address = server.address();
  if (!address || typeof address === "string") fail("loopback server did not expose a TCP port");
  const environment = {
    AI_GATEWAY_API_KEY: "sk-agw_quickstart_loopback_only",
    AI_GATEWAY_BASE_URL: `http://127.0.0.1:${address.port}/v1`,
  };
  const transports = [
    ["curl", sendCurl] as const,
    ["javascript", sendJavaScript] as const,
    ["python-equivalent", sendPythonEquivalent] as const,
  ];

  for (const [, send] of transports) await send(environment, expectedBody);
  for (const [name, send] of transports) {
    rejectNext = true;
    await expectReject(() => send(environment, expectedBody), `${name} non-2xx handling`);
  }

  equal(received.length, 6, "all success and failure transports reached loopback");
  for (const request of received) {
    equal(request.method, "POST", "quickstart method");
    equal(request.path, "/v1/chat/completions", "quickstart endpoint");
    equal(
      request.authorization,
      `Bearer ${environment.AI_GATEWAY_API_KEY}`,
      "environment-backed Bearer header",
    );
    deepEqual(request.body, expectedBody, "equivalent quickstart payload");
  }

  console.log(JSON.stringify({
    audited_sources: sourceAudit,
    endpoint: `${environment.AI_GATEWAY_BASE_URL}/chat/completions`,
    model,
    object: "developer_quickstart_contract",
    requests: received.length,
    status: "passed",
    transports: transports.map(([name]) => name),
  }, null, 2));
} finally {
  await new Promise<void>((resolve, reject) =>
    server.close(error => error ? reject(error) : resolve()),
  );
}

function assertCanonicalDocsExamples() {
  const canonical = buildDeveloperQuickstart({
    apiOrigin: "https://gateway.example",
    model,
  });
  equal(canonical.apiBaseUrl, "https://gateway.example/v1", "canonical SDK base URL");
  for (const [language, snippet] of Object.entries(canonical.snippets)) {
    includes(snippet, "https://gateway.example/v1", `${language} canonical base URL`);
    includes(snippet, "AI_GATEWAY_API_KEY", `${language} canonical environment API key`);
    includes(snippet, model, `${language} canonical model`);
    includes(snippet, prompt, `${language} canonical prompt`);
  }
  includes(canonical.snippets.curl, "/chat/completions", "canonical curl endpoint");
  includes(canonical.snippets.curl, "--fail-with-body", "canonical curl non-2xx failure");

  const snippets = {
    curl: apiExamples.Shell,
    javascript: apiExamples["TypeScript (fetch)"],
    python: apiExamples.Python,
  };
  for (const [language, snippet] of Object.entries(snippets)) {
    includes(snippet, "AI_GATEWAY_BASE_URL", `${language} configured base URL`);
    includes(snippet, "AI_GATEWAY_API_KEY", `${language} environment API key`);
    includes(snippet, "/chat/completions", `${language} chat endpoint`);
    includes(snippet, model, `${language} model`);
    includes(snippet, "Hello!", `${language} prompt`);
  }
  includes(snippets.javascript, "if (!response.ok)", "JavaScript non-2xx failure");
  includes(snippets.python, "response.raise_for_status()", "Python non-2xx failure");
  includes(sdkExamples.TypeScript, "process.env.AI_GATEWAY_API_KEY", "SDK JavaScript environment API key");
  includes(sdkExamples.TypeScript, "process.env.AI_GATEWAY_BASE_URL", "SDK JavaScript configured base URL");
  includes(sdkExamples.Python, 'os.environ["AI_GATEWAY_API_KEY"]', "SDK Python environment API key");
  includes(sdkExamples.Python, 'os.getenv("AI_GATEWAY_BASE_URL"', "SDK Python configured base URL");
}

function auditPublishedSources() {
  const sources = {
    api_reference: readFileSync("src/components/docs/ApiReferenceDocument.tsx", "utf8"),
    docs_copy: readFileSync("src/components/docs/docs-copy.ts", "utf8"),
    examples: readFileSync("src/routes/examples.tsx", "utf8"),
    sdk: readFileSync("src/components/docs/ClientSdkDocument.tsx", "utf8"),
  };
  const audit = [];
  for (const [name, source] of Object.entries(sources)) {
    if (name === "sdk") {
      includes(source, ".chat.completions.create", `${name} chat client call`);
    } else {
      includes(source, "/chat/completions", `${name} chat endpoint`);
    }
    includes(source, model, `${name} quickstart model`);
    const usesSharedQuickstart = source.includes("buildDeveloperQuickstart");
    if (!source.includes("AI_GATEWAY_API_KEY") && !source.includes("sk-agw_...") && !usesSharedQuickstart) {
      fail(`${name} has neither environment-key guidance nor a visibly synthetic key placeholder`);
    }
    audit.push({
      configured_base_url: source.includes("AI_GATEWAY_BASE_URL") || usesSharedQuickstart,
      environment_api_key: source.includes("AI_GATEWAY_API_KEY") || usesSharedQuickstart,
      shared_quickstart: usesSharedQuickstart,
      source: name,
    });
  }
  return audit;
}

type QuickstartEnvironment = {
  AI_GATEWAY_API_KEY: string;
  AI_GATEWAY_BASE_URL: string;
};

async function sendJavaScript(environment: QuickstartEnvironment, body: typeof expectedBody) {
  const response = await fetch(`${environment.AI_GATEWAY_BASE_URL}/chat/completions`, {
    body: JSON.stringify(body),
    headers: {
      authorization: `Bearer ${environment.AI_GATEWAY_API_KEY}`,
      "content-type": "application/json",
    },
    method: "POST",
  });
  if (!response.ok) throw new Error(`JavaScript quickstart failed with HTTP ${response.status}`);
  return response.json();
}

async function sendPythonEquivalent(environment: QuickstartEnvironment, body: typeof expectedBody) {
  const response = await fetch(`${environment.AI_GATEWAY_BASE_URL}/chat/completions`, {
    body: JSON.stringify(body),
    headers: {
      authorization: `Bearer ${environment.AI_GATEWAY_API_KEY}`,
      "content-type": "application/json",
    },
    method: "POST",
  });
  if (!response.ok) throw new Error(`Python raise_for_status equivalent: HTTP ${response.status}`);
  return response.json();
}

async function sendCurl(environment: QuickstartEnvironment, body: typeof expectedBody) {
  const { stdout } = await execFileAsync("curl", [
    "--fail-with-body",
    "--silent",
    "--show-error",
    "--request",
    "POST",
    `${environment.AI_GATEWAY_BASE_URL}/chat/completions`,
    "--header",
    `Authorization: Bearer ${environment.AI_GATEWAY_API_KEY}`,
    "--header",
    "Content-Type: application/json",
    "--data",
    JSON.stringify(body),
  ]);
  return JSON.parse(stdout);
}

async function expectReject(run: () => Promise<unknown>, label: string) {
  try {
    await run();
  } catch {
    return;
  }
  fail(`${label} did not fail`);
}

function includes(source: string, needle: string, label: string) {
  if (!source.includes(needle)) fail(`${label} is missing ${JSON.stringify(needle)}`);
}

function equal(actual: unknown, expected: unknown, label: string) {
  if (actual !== expected) fail(`${label}: expected ${String(expected)}, received ${String(actual)}`);
}

function deepEqual(actual: unknown, expected: unknown, label: string) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    fail(`${label}: expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`);
  }
}

function fail(message: string): never {
  throw new Error(message);
}

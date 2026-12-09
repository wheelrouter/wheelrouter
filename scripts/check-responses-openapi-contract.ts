import { existsSync, readFileSync } from "node:fs";

const failures: Array<string> = [];

const openapi = read("src/lib/openapi-contract.server.ts");
const openapiTest = read("src/lib/openapi-contract.server.test.ts");

requireIncludes(openapi, [
  "const routeAttemptDiagnosticSchema",
  "const routeAttemptsResponseHeader",
  '"x-gateway-route-attempts": routeAttemptsResponseHeader',
  "RouteAttemptDiagnostic: routeAttemptDiagnosticSchema",
  'required: ["model", "provider", "reason", "status"]',
  'enum: ["fallback", "prioritized", "shared"]',
  "does not claim OpenRouter router-metadata parity",
  "function inferenceJsonResponses",
  "const responsesRequestSchema",
  "prompt_cache_key",
  "prompt_cache_options",
  "#/components/schemas/PromptCacheOptions",
  "const promptCacheOptionsSchema",
  'type: ["object", "null"]',
  'required: ["mode"]',
  'enum: ["explicit"]',
  "PromptCacheOptions: promptCacheOptionsSchema",
  '"/responses"',
  '"/presets/{slug}/responses"',
]);

requireIncludes(openapiTest, [
  "documents honest route-attempt diagnostics for inference responses",
  "#/components/schemas/RouteAttemptDiagnostic",
  "omitted for HTTP 500",
  "prompt_cache_options",
  "#/components/schemas/PromptCacheOptions",
  "PromptCacheOptions",
  'required: ["mode"]',
  'enum: ["explicit"]',
]);

if (failures.length > 0) {
  console.error("Responses OpenAPI contract failed:");
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log("Responses OpenAPI contract passed.");

function read(path: string) {
  if (!existsSync(path)) {
    failures.push(`${path} is missing`);
    return "";
  }

  return readFileSync(path, "utf8");
}

function requireIncludes(contents: string, needles: Array<string>) {
  for (const needle of needles) {
    if (!contents.includes(needle)) {
      failures.push(`missing ${JSON.stringify(needle)}`);
    }
  }
}

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const smokePath = "scripts/smoke/public-pages-browser.mjs";
const source = readFileSync(smokePath, "utf8");
const failures: Array<string> = [];

for (const required of [
  '["homepage", "scripts/smoke/homepage-browser.mjs", "/"]',
  '"models_directory",',
  '"scripts/smoke/models-directory-interactions-browser.mjs",',
  '"/models",',
  '["pricing", "scripts/smoke/pricing-browser.mjs", "/pricing"]',
  '"dashboard_and_playground_boundaries"',
  '"anonymous_dashboard_redirects_to_login"',
  '"anonymous_playground_is_reachable"',
  '"smoke_does_not_attempt_authentication"',
  '"anonymous_context_has_no_session_cookie"',
  'error_code: "local_preview_unreachable"',
  'status: "blocked"',
  'status: "failed"',
  'status: "passed"',
  "SMOKE_BASE_URL: baseUrl.origin",
]) {
  if (!source.includes(required)) failures.push(`missing ${required}`);
}

for (const forbidden of [
  'new Set(["127.0.0.1", "::1", "localhost"])',
  'page.fill("input[type=password]"',
  "page.fill('input[type=password]'",
]) {
  if (source.includes(forbidden)) failures.push(`forbidden ${forbidden}`);
}

const external = runSmoke("https://example.com");
if (external.status !== 1) {
  failures.push(`external target exited ${external.status}; expected 1`);
}
const externalOutput = parseOutput(external.stdout);
if (
  externalOutput?.status !== "failed" ||
  externalOutput?.error_code !== "invalid_local_base_url" ||
  !String(externalOutput?.message).includes("localhost or 127.0.0.1")
) {
  failures.push("external target was not rejected with structured JSON");
}

const unavailable = runSmoke("http://127.0.0.1:1");
if (unavailable.status !== 2) {
  failures.push(`unreachable target exited ${unavailable.status}; expected 2`);
}
const unavailableOutput = parseOutput(unavailable.stdout);
if (
  unavailableOutput?.status !== "blocked" ||
  unavailableOutput?.error_code !== "local_preview_unreachable" ||
  unavailableOutput?.summary?.blocked !== 4 ||
  unavailableOutput?.summary?.failed !== 0 ||
  unavailableOutput?.summary?.passed !== 0 ||
  unavailableOutput?.results?.some(
    (result: { status?: string }) => result.status !== "blocked",
  )
) {
  failures.push("unreachable local preview did not report four blocked gates");
}

if (failures.length > 0) {
  console.error("Public pages browser contract failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("Public pages browser contract passed.");

function runSmoke(baseUrl: string) {
  return spawnSync(process.execPath, [smokePath], {
    encoding: "utf8",
    env: { ...process.env, SMOKE_BASE_URL: baseUrl },
    timeout: 10_000,
  });
}

function parseOutput(value: string) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

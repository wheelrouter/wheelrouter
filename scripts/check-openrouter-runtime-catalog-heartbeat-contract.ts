import { readFileSync } from "node:fs";

const prompt = read("docs/automation/openrouter-parity-heartbeat.md");
const roadmap = read("ROADMAP.md");
const prd = read("docs/team/openrouter-parity/MODEL-RUNTIME-CATALOG-PRD.md");
const hld = read("docs/team/openrouter-parity/MODEL-RUNTIME-CATALOG-HLD.md");
const lld = read("docs/team/openrouter-parity/MODEL-RUNTIME-CATALOG-LLD.md");
const testPlan = read(
  "docs/team/openrouter-parity/MODEL-RUNTIME-CATALOG-TEST-PLAN.md",
);
const delivery = read(
  "docs/team/openrouter-parity/MODEL-RUNTIME-CATALOG-IMPLEMENTATION-DELIVERY.md",
);

const failures: Array<string> = [];

requireMarkers("heartbeat prompt", prompt, [
  "RRULE:FREQ=MINUTELY;INTERVAL=15",
  "$openrouter-parity-architect",
  "300+ **eligible** models",
  "pluggable runtime catalog",
  "DB/session/API-key catalog -> exact Chat",
  "zero local wallet debit",
  "PRD: user path",
  "HLD: context",
  "LLD/API: interfaces",
  "test plan: cases",
  "implementation/delivery",
  "Never fabricate",
]);

requireMarkers("roadmap", roadmap, [
  "P1 scalable 300+ model program",
  "discovered",
  "eligible",
  "live_verified",
  "deterministic 305+ row fixture",
  "DB/session/API-key/fake-upstream smoke",
  "docs/automation/openrouter-parity-heartbeat.md",
]);

requireMarkers(
  "development documentation",
  `${prd}${hld}${lld}${testPlan}${delivery}`,
  [
    "Given / When / Then",
    "Module allocation",
    "State machine",
    "Traceability matrix",
    "Work breakdown and dependencies",
    "DR1",
    "DR2",
    "UAT",
  ],
);

if (failures.length > 0) {
  console.error("OpenRouter runtime catalog heartbeat contract failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(
  "OpenRouter runtime catalog heartbeat contract passed: 300+ scalability, multi-agent runtime evidence, Roadmap, and development documentation are locked.",
);

function read(path: string) {
  return readFileSync(path, "utf8");
}

function requireMarkers(label: string, source: string, markers: Array<string>) {
  for (const marker of markers) {
    if (!source.includes(marker)) failures.push(`${label} missing: ${marker}`);
  }
}

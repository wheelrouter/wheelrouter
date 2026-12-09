import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const rootDir = fileURLToPath(new URL("..", import.meta.url));
const tsxCli = fileURLToPath(
  new URL("../node_modules/tsx/dist/cli.mjs", import.meta.url),
);

const checks = [
  [
    "Production build artifact contract",
    "scripts/check-production-build-artifacts.ts",
  ],
  [
    "Deployment readiness contract",
    "scripts/check-deployment-readiness-contract.ts",
  ],
  [
    "Package script runner contract",
    "scripts/check-package-script-runner-contract.ts",
  ],
  ["Release deploy contract", "scripts/check-release-deploy-contract.ts"],
  [
    "Stream accounting audit contract",
    "scripts/check-stream-accounting-audit-contract.ts",
  ],
  [
    "Unknown-cost audit contract",
    "scripts/check-usage-unknown-cost-audit-contract.ts",
  ],
  [
    "Stream accounting state contract",
    "scripts/check-stream-accounting-state-contract.ts",
  ],
  [
    "Credit ledger usage debit uniqueness contract",
    "scripts/check-credit-ledger-usage-debit-unique-contract.ts",
  ],
  ["OpenAPI contract", "scripts/check-openapi-contract.ts"],
  ["Dataset contract", "scripts/check-dataset-contract.ts"],
  ["Incident contract", "scripts/check-incident-contract.ts"],
  ["Public discovery contract", "scripts/check-public-discovery-contract.ts"],
  ["Public navigation contract", "scripts/check-public-nav-contract.ts"],
  ["Command palette contract", "scripts/check-command-palette-contract.ts"],
  ["Workspaces home contract", "scripts/check-workspaces-home-contract.ts"],
  [
    "Dashboard workspace members contract",
    "scripts/check-dashboard-workspace-members-contract.ts",
  ],
  [
    "Dashboard workspace members fixture",
    "scripts/check-dashboard-workspace-members-fixture.ts",
  ],
  [
    "Dashboard workspace members browser smoke",
    "scripts/smoke/dashboard-workspace-members-browser.ts",
  ],
  [
    "Workspace members backend facts contract",
    "scripts/check-workspace-members-backend-facts-contract.ts",
  ],
  ["Latest model alias contract", "scripts/check-model-latest-alias-contract.ts"],
  ["Pricing FAQ contract", "scripts/check-pricing-faq-contract.ts"],
  ["Docs Agent SDK contract", "scripts/check-docs-agent-sdk-contract.ts"],
  [
    "Docs capability index contract",
    "scripts/check-docs-capability-index-contract.ts",
  ],
  ["SDK Agent runtime contract", "scripts/check-sdk-agent-runtime-contract.ts"],
  ["Fusion product contract", "scripts/check-fusion-product-contract.ts"],
  ["Fusion OpenAPI contract", "scripts/check-fusion-openapi-contract.ts"],
  ["State of AI contract", "scripts/check-state-of-ai-contract.ts"],
  ["Providers daily tokens contract", "scripts/check-providers-daily-tokens-contract.ts"],
  [
    "Provider detail endpoints contract",
    "scripts/check-provider-detail-endpoints-contract.ts",
  ],
  [
    "Provider OpenAPI enums contract",
    "scripts/check-provider-openapi-enums-contract.ts",
  ],
  [
    "Provider routing OpenAPI contract",
    "scripts/check-provider-routing-openapi-contract.ts",
  ],
  [
    "App detail ranking context contract",
    "scripts/check-app-detail-ranking-context-contract.ts",
  ],
  [
    "Models OpenAPI parameters contract",
    "scripts/check-models-openapi-parameters-contract.ts",
  ],
  [
    "Model detail OpenAPI contract",
    "scripts/check-model-detail-openapi-contract.ts",
  ],
  [
    "Workspace members OpenAPI contract",
    "scripts/check-workspace-members-openapi-contract.ts",
  ],
  [
    "OpenAPI management offset nullable contract",
    "scripts/check-openapi-management-offset-nullable-contract.ts",
  ],
  [
    "Chat OpenAPI sampling contract",
    "scripts/check-chat-openapi-sampling-contract.ts",
  ],
  [
    "Chat session key retirement contract",
    "scripts/check-chat-session-key-contract.ts",
  ],
  [
    "Chat OpenAPI components contract",
    "scripts/check-chat-openapi-components-contract.ts",
  ],
  [
    "Web search OpenAPI contract",
    "scripts/check-web-search-openapi-contract.ts",
  ],
  [
    "Auth key code workspace contract",
    "scripts/check-auth-key-code-workspace-contract.ts",
  ],
  ["Auth Google OAuth contract", "scripts/check-auth-google-contract.ts"],
  ["BYOK OpenAPI contract", "scripts/check-byok-openapi-contract.ts"],
  ["Analytics OpenAPI contract", "scripts/check-analytics-openapi-contract.ts"],
  ["Audio OpenAPI contract", "scripts/check-audio-openapi-contract.ts"],
  ["Responses OpenAPI contract", "scripts/check-responses-openapi-contract.ts"],
  ["Images OpenAPI contract", "scripts/check-images-openapi-contract.ts"],
  ["Files OpenAPI contract", "scripts/check-files-openapi-contract.ts"],
  ["Benchmarks OpenAPI contract", "scripts/check-benchmarks-openapi-contract.ts"],
  [
    "Classifications OpenAPI contract",
    "scripts/check-classifications-openapi-contract.ts",
  ],
  [
    "App rankings OpenAPI contract",
    "scripts/check-app-rankings-openapi-contract.ts",
  ],
  ["Presets OpenAPI contract", "scripts/check-presets-openapi-contract.ts"],
  [
    "Video content OpenAPI contract",
    "scripts/check-video-content-openapi-contract.ts",
  ],
  [
    "Generation data_region contract",
    "scripts/check-generation-data-region-contract.ts",
  ],
  [
    "Playground billing recovery contract",
    "scripts/check-playground-billing-recovery-contract.ts",
  ],
  [
    "Playground provider routing preset contract",
    "scripts/check-playground-provider-routing-preset-contract.ts",
  ],
  [
    "First call recovery shared contract",
    "scripts/check-first-call-recovery-contract.ts",
  ],
  [
    "Automation heartbeat contract",
    "scripts/check-automation-heartbeat-contract.ts",
  ],
  [
    "Automation work-order parity",
    "scripts/check-automation-work-order-parity.ts",
  ],
  ["Automation operator JSONL", "scripts/check-automation-operator-jsonl.ts"],
  [
    "Automation operator dispatch",
    "scripts/build-automation-operator-dispatch.ts",
  ],
  [
    "Automation operator dispatch report",
    "scripts/build-automation-operator-dispatch-report.ts",
  ],
  [
    "Automation runtime remediation plan",
    "scripts/check-automation-runtime-remediation-plan.ts",
  ],
  [
    "Automation runtime remediation status",
    "scripts/check-automation-runtime-remediation-status.ts",
  ],
  [
    "Automation runtime blocker resolution receipt",
    "scripts/check-automation-runtime-blocker-resolution-receipt.ts",
  ],
  [
    "Automation operator execution status overrides",
    "scripts/check-automation-execution-status-overrides.ts",
  ],
  [
    "First success server facts fixture",
    "scripts/check-first-success-server-facts-fixture.ts",
  ],
  [
    "Personal first-success runtime resolution contract",
    "scripts/check-personal-first-success-runtime-resolution-contract.ts",
  ],
  [
    "Playground first-success browser smoke",
    "scripts/smoke/playground-first-success-browser.ts",
  ],
  [
    "Chat room controls contract",
    "scripts/check-chat-room-controls-contract.ts",
  ],
  [
    "Chat session ZDR contract",
    "scripts/check-chat-session-zdr-contract.ts",
  ],
  [
    "Chat first-request layout contract",
    "scripts/check-chat-first-request-layout-contract.ts",
  ],
  [
    "Chat first-success quality contract",
    "scripts/check-chat-first-success-quality-contract.ts",
  ],
  [
    "Chat first-response proof contract",
    "scripts/check-chat-first-response-proof-contract.ts",
  ],
  [
    "Chat retry closeout contract",
    "scripts/check-chat-retry-closeout-contract.ts",
  ],
  [
    "Chat request lifecycle contract",
    "scripts/check-chat-request-lifecycle-contract.ts",
  ],
  [
    "Chat streaming response contract",
    "scripts/check-chat-streaming-response-contract.ts",
  ],
  [
    "Chat usage ledger result contract",
    "scripts/check-chat-usage-ledger-result-contract.ts",
  ],
  [
    "Dashboard API key Chat handoff contract",
    "scripts/check-dashboard-api-key-chat-handoff-contract.ts",
  ],
  [
    "Dashboard API key Chat handoff fixture",
    "scripts/check-dashboard-api-key-chat-handoff-fixture.ts",
  ],
  [
    "Dashboard provider runtime settings contract",
    "scripts/check-dashboard-provider-runtime-settings-contract.ts",
  ],
  [
    "Dashboard settings preferences contract",
    "scripts/check-dashboard-settings-preferences-contract.ts",
  ],
  [
    "Chat failure recovery contract",
    "scripts/check-chat-failure-recovery-contract.ts",
  ],
  [
    "Workspace budgets contract",
    "scripts/check-workspace-budgets-contract.ts",
  ],
  [
    "Workspace control-plane contract",
    "scripts/check-workspace-control-plane-contract.ts",
  ],
  [
    "Onboarding wizard contract",
    "scripts/check-onboarding-wizard-contract.ts",
  ],
  // The execution archive and live OpenRouter comparison are operational
  // readiness/audit commands, not deterministic source contracts. They remain
  // available as dedicated package scripts and intentionally fail while work
  // is pending or the upstream OpenAPI document has unimplemented changes.
] as const;

const failures: Array<string> = [];

for (const [label, script] of checks) {
  console.log(`\n> ${label}`);

  const result = spawnSync(process.execPath, [tsxCli, script], {
    cwd: rootDir,
    stdio: "inherit",
  });

  if (result.status !== 0) {
    failures.push(label);
  }
}

if (failures.length > 0) {
  console.error("\nContract checks failed:");

  for (const failure of failures) {
    console.error(`- ${failure}`);
  }

  process.exit(1);
}

console.log("\nAll contract checks passed.");

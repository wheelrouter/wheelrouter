import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");

const ledgerRoute = read("src/routes/api/billing/ledger.ts");
const creditsServer = read("src/lib/credits.server.ts");
const creditsClient = read("src/lib/credits.ts");
const dashboardRoute = read("src/routes/dashboard.tsx");
const dashboardEvidence = read("src/lib/dashboard-first-success-evidence.ts");
const apiReference = read("src/routes/api-reference.tsx");
const openapiContract = read("src/lib/openapi-contract.server.ts");

const missing: Array<string> = [];

function requireIncludes(source: string, needles: Array<string>, label: string) {
  for (const needle of needles) {
    if (!source.includes(needle)) {
      missing.push(`${label} is missing ${needle}`);
    }
  }
}

function requireExcludes(source: string, needles: Array<string>, label: string) {
  for (const needle of needles) {
    if (source.includes(needle)) {
      missing.push(`${label} still contains ${needle}`);
    }
  }
}

requireIncludes(
  ledgerRoute,
  [
    "generation: search.get('generation')",
    "'usage_event_id'",
    "serializeBillingLedgerCsv(result.data)",
  ],
  "billing ledger API route",
);

requireIncludes(
  creditsServer,
  [
    "generation?: unknown",
    "const generationFilter = readOptionalLedgerGeneration(input.generation)",
    "function readOptionalLedgerGeneration(input: unknown)",
    'code: "invalid_billing_ledger_generation"',
    "conditions.push(eq(creditLedger.usageEventId, generationFilter))",
    "usage_event_id: row.usageEventId",
    "generation: generationFilter",
    "generation_filter: generationFilter",
    'params.set("generation", input.generation)',
  ],
  "billing ledger server contract",
);

requireIncludes(
  creditsClient,
  [
    "export const listCreditLedgerPage",
    "listCreditLedgerPageForCurrentUser",
    "generation?: string | null",
  ],
  "credits client ledger page helper",
);

requireIncludes(
  dashboardRoute,
  [
    "routerSearch.generation",
    "loaderEvidenceGeneration",
    "listCreditLedgerPage({",
    "dashboardFocusedUsageMatchKind",
    "dashboardFocusedUsageMetadataHref",
    'data-dashboard-first-success-usage-metadata-href="true"',
    "dashboardFocusedLedgerPage?.data[0]",
    "dashboardFocusedLedgerRemoteExactMatch",
    "remote_exact",
    "dashboardFocusedUsageEvent",
    "dashboardFocusedLedgerExactMatch",
    "findLedgerEntryForGeneration(",
    "resolveGenerationUsageMatchKind({",
    'data-dashboard-first-success-billing-exact-ledger-href="true"',
  ],
  "Dashboard first-success billing handoff",
);

requireIncludes(
  dashboardEvidence,
  [
    "entry.usageEventId === generationId",
    'hasGenerationFocus && input.hasMetadata',
    '"metadata_recovery"',
  ],
  "Dashboard generation evidence helpers",
);

requireExcludes(
  dashboardRoute,
  [
    "dashboardFocusedLedgerInferredMatch",
    "Math.abs(entry.amountMicroUsd)",
    "5 * 60 * 1000",
  ],
  "Dashboard generation evidence",
);

requireIncludes(
  apiReference,
  [
    "/api/billing/ledger?type=debit&generation=usage_...",
    '"usage_event_id": "usage_..."',
    '"generation_filter": "usage_..."',
    "&generation=usage_...&format=csv",
  ],
  "API reference billing ledger example",
);

requireIncludes(
  openapiContract,
  [
    'queryParam(\n          "generation"',
    "Matches ledger rows whose usage_event_id equals this value.",
    "usage_event_id: { type: [\"string\", \"null\"] }",
    "generation_filter: { type: [\"string\", \"null\"] }",
  ],
  "OpenAPI billing ledger contract",
);

if (missing.length > 0) {
  console.error("Billing ledger generation contract failed:");
  for (const item of missing) {
    console.error(`- ${item}`);
  }
  process.exit(1);
}

console.log("Billing ledger generation contract passed.");

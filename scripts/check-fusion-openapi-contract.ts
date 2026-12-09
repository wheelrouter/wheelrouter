import { readFileSync } from "node:fs";

const openapiSource = readFileSync("src/lib/openapi-contract.server.ts", "utf8");
const openapiTestSource = readFileSync(
  "src/lib/openapi-contract.server.test.ts",
  "utf8",
);

const failures: Array<string> = [];

const requireIncludes = (source: string, needle: string, label: string) => {
  if (!source.includes(needle)) {
    failures.push(`missing ${label}: ${needle}`);
  }
};

requireIncludes(openapiSource, "const fusionPluginSchema", "FusionPlugin schema");
requireIncludes(
  openapiSource,
  'enum: ["general-budget", "general-fast", "general-high"]',
  "OpenRouter Fusion preset enum",
);
requireIncludes(
  openapiSource,
  '"x-speakeasy-unknown-values": "allow"',
  "Fusion preset unknown-values extension",
);
requireIncludes(
  openapiSource,
  "preset execution remains gated until certified",
  "honest Fusion preset runtime caveat",
);
requireIncludes(
  openapiTestSource,
  'preset: {\n        enum: ["general-budget", "general-fast", "general-high"]',
  "OpenAPI unit test Fusion preset assertion",
);
requireIncludes(
  openapiSource,
  '"/api/fusion/runs"',
  "session Fusion run collection path",
);
requireIncludes(
  openapiSource,
  '"/api/fusion/runs/{id}"',
  "session Fusion run item path",
);
requireIncludes(
  openapiSource,
  "const fusionRunCreateRequestSchema",
  "strict Fusion persistence create schema",
);
requireIncludes(
  openapiSource,
  "const fusionRunEvidenceSchema",
  "Fusion evidence schema",
);
requireIncludes(
  openapiSource,
  "const fusionRunUsageSchema",
  "Fusion usage schema",
);
requireIncludes(
  openapiSource,
  "const fusionRunRecoverySchema",
  "Fusion recovery schema",
);
requireIncludes(
  openapiSource,
  'enum: ["private, no-store"]',
  "private no-store response header contract",
);
requireIncludes(
  openapiSource,
  "API keys, Authorization values, credential references, and provider secrets are not accepted",
  "Fusion persistence secret-field exclusion",
);
requireIncludes(
  openapiTestSource,
  'documents private session-scoped Fusion run persistence',
  "Fusion persistence OpenAPI unit coverage",
);

if (failures.length > 0) {
  console.error("Fusion OpenAPI contract failed:");
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log("Fusion OpenAPI contract passed.");

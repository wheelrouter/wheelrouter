import { containsSourceFragment } from './lib/source-contract'
import { readFileSync } from "node:fs";

const openapiSource = readFileSync("src/lib/openapi-contract.server.ts", "utf8");
const openapiTestSource = readFileSync(
  "src/lib/openapi-contract.server.test.ts",
  "utf8",
);

const providerNames = [
  "Decart",
  "Deepgram",
  "Meta",
  "HeyGen",
  "Inferact vLLM",
  "Quiver",
  "Sakana AI",
  "Tenstorrent",
  "Wafer",
];
const byokSlugs = [
  "decart",
  "heygen",
  "inferact-vllm",
  "quiver",
  "sakana",
  "tenstorrent",
  "wafer",
];

const failures: Array<string> = [];

for (const providerName of providerNames) {
  requireIncludes(
    openapiSource,
    `"${providerName}"`,
    `ProviderName enum value ${providerName}`,
  );
  requireIncludes(
    openapiTestSource,
    `toContain("${providerName}")`,
    `ProviderName unit test assertion for ${providerName}`,
  );
}

for (const slug of byokSlugs) {
  requireIncludes(
    openapiSource,
    `"${slug}"`,
    `BYOK provider enum slug ${slug}`,
  );
}

requireIncludes(
  openapiSource,
  'ProviderName: providerNameSchema',
  "ProviderName component export",
);
requireIncludes(
  openapiSource,
  'byokProviderQueryParam()',
  "BYOK provider query parameter wiring",
);

if (failures.length > 0) {
  console.error("Provider OpenAPI enum contract failed:");
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log("Provider OpenAPI enum contract passed.");

function requireIncludes(source: string, needle: string, label: string) {
  if (!containsSourceFragment(source, needle)) {
    failures.push(`missing ${label}: ${needle}`);
  }
}

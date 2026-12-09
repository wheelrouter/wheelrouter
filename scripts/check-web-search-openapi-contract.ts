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

requireIncludes(
  openapiSource,
  'enum: ["native", "exa", "firecrawl", "parallel", "perplexity"]',
  "OpenRouter web search engine enum",
);
requireIncludes(
  openapiSource,
  'engine: { $ref: "#/components/schemas/WebSearchEngine" }',
  "WebSearchPlugin engine schema reference",
);
requireIncludes(
  openapiSource,
  'WebSearchEngine: webSearchEngineSchema',
  "WebSearchEngine component export",
);
requireIncludes(
  openapiSource,
  'WebSearchPlugin: webSearchPluginSchema',
  "WebSearchPlugin component export",
);
requireIncludes(
  openapiTestSource,
  '"perplexity"',
  "OpenAPI unit test for perplexity web search engine",
);

if (failures.length > 0) {
  console.error("Web search OpenAPI contract failed:");
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log("Web search OpenAPI contract passed.");

import { fileURLToPath } from "node:url";

import { syncOpenRouterDiscoveryCatalog } from "#/lib/openrouter-discovery-catalog.server";

const args = new Set(process.argv.slice(2));
const checkOnly = args.has("--check");
const outputPath = fileURLToPath(
  new URL(
    "../src/lib/openrouter-discovery-catalog.snapshot.ts",
    import.meta.url,
  ),
);

const result = await syncOpenRouterDiscoveryCatalog({
  checkOnly,
  outputPath,
});
const summary = {
  availability: result.snapshot.availability,
  fetched_at: result.snapshot.fetchedAt,
  model_count: result.snapshot.models.length,
  object: "openrouter_discovery_catalog_sync",
  output_path: outputPath,
  source_count: result.snapshot.sourceCount,
  status: "passed",
  wrote: result.wrote,
};

process.stdout.write(`${JSON.stringify(summary)}\n`);

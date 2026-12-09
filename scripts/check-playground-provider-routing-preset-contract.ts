import { containsSourceFragment } from './lib/source-contract'
import { existsSync, readFileSync } from "node:fs";

const failures: Array<string> = [];

const publicRouteSearch = read("src/lib/public-route-search.ts");
const routingPresetRequest = read("src/lib/routing-preset-request.ts");
const routingPresets = read("src/lib/routing-presets.ts");
const providerRoutingTest = read("src/lib/routing-policy/provider-routing.test.ts");
const playgroundRoute = read("src/routes/playground.tsx");
const packageJson = read("package.json");
const contractAggregator = read("scripts/check-contracts.ts");

requireIncludes(publicRouteSearch, [
  "export type PlaygroundProviderSortObject = {",
  "partition?: 'model' | 'none'",
  "export type PlaygroundProviderHealthCutoffs = {",
  "p50?: number",
  "p90?: number",
  "provider_sort:\n      typeof options.providerSort === 'string' ? options.providerSort : undefined",
]);

requireIncludes(routingPresetRequest, [
  "preferred_max_latency?: number | PlaygroundProviderHealthCutoffs",
  "preferred_min_throughput?: number | PlaygroundProviderHealthCutoffs",
  "sort?: PlaygroundProviderSort | PlaygroundProviderSortObject",
  "provider.preferred_min_throughput = search.preferredMinThroughput",
  "provider.preferred_max_latency = search.preferredMaxLatency",
]);

requireIncludes(routingPresets, [
  "id: 'fastest'",
  "preferredMaxLatency: { p50: 0.6, p90: 1.2 }",
  "preferredMinThroughput: { p50: 80, p90: 40 }",
  "providerSort: { by: 'latency', partition: 'none' }",
]);

requireIncludes(providerRoutingTest, [
  "preferredMaxLatencyMs: 1200",
  "preferredMinThroughput: 80",
  "sortPartition: 'none'",
]);

requireIncludes(playgroundRoute, [
  "resolvePlaygroundProviderSortForUi(preset.search.providerSort)",
  "return typeof value === 'string' ? value : value.by",
]);

requireIncludes(packageJson, [
  '"playground-provider-routing-preset:check": "tsx scripts/check-playground-provider-routing-preset-contract.ts"',
]);

requireIncludes(contractAggregator, [
  '"Playground provider routing preset contract"',
  '"scripts/check-playground-provider-routing-preset-contract.ts"',
]);

if (failures.length > 0) {
  console.error("Playground provider routing preset contract failed:");
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log("Playground provider routing preset contract passed.");

function read(path: string) {
  if (!existsSync(path)) {
    failures.push(`${path} is missing`);
    return "";
  }

  return readFileSync(path, "utf8");
}

function requireIncludes(contents: string, needles: Array<string>) {
  for (const needle of needles) {
    if (!containsSourceFragment(contents, needle)) {
      failures.push(`missing ${JSON.stringify(needle)}`);
    }
  }
}

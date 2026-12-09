import { existsSync, readFileSync } from "node:fs";

const failures: Array<string> = [];

const openapi = read("src/lib/openapi-contract.server.ts");
const openapiTest = read("src/lib/openapi-contract.server.test.ts");
const apiReference = read("src/routes/api-reference.tsx");
const dashboard = read("src/routes/dashboard.tsx");
const i18n = read("src/lib/i18n.tsx");
const packageJson = read("package.json");
const contractAggregator = read("scripts/check-contracts.ts");
const routingReasons = read(
  "src/lib/routing-policy/route-filter-reasons.ts",
);
const routingSimulation = read("src/routes/api/routing/simulate.ts");

requireIncludes(openapi, [
  "const providerSortConfigSchema = {",
  'by: {',
  'enum: ["price", "throughput", "latency", "exacto", null]',
  'partition: {',
  'enum: ["model", "none", null]',
  "const percentileLatencyCutoffsSchema = {",
  "const percentileThroughputCutoffsSchema = {",
  'p50: { type: "number", format: "double", nullable: true }',
  'p75: { type: "number", format: "double", nullable: true }',
  'p90: { type: "number", format: "double", nullable: true }',
  'p99: { type: "number", format: "double", nullable: true }',
  'description: "Preferred maximum latency (in seconds)."',
  'description: "Preferred minimum throughput (in tokens per second)."',
  '{ $ref: "#/components/schemas/PercentileLatencyCutoffs" }',
  '{ $ref: "#/components/schemas/PercentileThroughputCutoffs" }',
  'ProviderSortConfig: providerSortConfigSchema',
  'PercentileLatencyCutoffs: percentileLatencyCutoffsSchema',
  'PercentileThroughputCutoffs: percentileThroughputCutoffsSchema',
  'preferred_max_latency: { $ref: "#/components/schemas/PreferredMaxLatency" }',
  'preferred_min_throughput: {\n      $ref: "#/components/schemas/PreferredMinThroughput"',
  '"suggested_actions"',
  "Reason-specific recovery actions derived from the rejected route's policy conflicts.",
  'required: ["action", "code", "example", "label"]',
  "Safe example of a request-policy conflict that can produce this reason.",
]);

requireIncludes(routingReasons, [
  "export function getRouteFilterActions",
  "export function localizeRouteFilterReasonCatalog",
  "export const routeFilterReasonExamples",
  "example: routeFilterReasonExamples[reasonCode]",
  "Review the raw routing reason ${reason} before changing provider policy.",
]);

requireIncludes(routingSimulation, [
  "suggested_actions: getRouteFilterActions(route.reasons)",
  "input.filteredRoutes.flatMap((route) => route.reasons)",
  "` - actions: ${route.suggested_actions.join('; ')}`",
]);

requireIncludes(dashboard, [
  'className="router-sim-guidance"',
  'route.suggested_actions.join(" · ")',
]);

requireIncludes(read("src/routes/support.tsx"), [
  'className="support-reason-example"',
  "{reason.example}",
  "localizeRouteFilterReasonCatalog(t)",
  't("support.routingExample")',
]);

requireIncludes(i18n, [
  '"routing.filterReason.data_policy_mismatch.label"',
  '"routing.filterReason.max_price_exceeded.action"',
  '"routing.filterReason.provider_capability_missing.example"',
  '"routing.filterReason.provider_unavailable.label"',
  '"routing.filterReason.quantization_mismatch.action"',
  '"support.routingTitle": "Provider policy conflicts"',
  '"support.routingTitle": "服务商策略冲突"',
]);

const localizedReasonCodes = [
  "data_policy_mismatch",
  "distillable_text_required",
  "max_price_exceeded",
  "model_parameter_unsupported",
  "prompt_cache_control_unsupported",
  "provider_capability_missing",
  "provider_ignored",
  "provider_not_in_only",
  "provider_not_in_order",
  "provider_unavailable",
  "quantization_mismatch",
];

for (const code of localizedReasonCodes) {
  for (const field of ["action", "example", "label"]) {
    const key = `"routing.filterReason.${code}.${field}"`;
    if (i18n.split(key).length - 1 !== 2) {
      failures.push(`${key} must exist once per supported locale`);
    }
  }
}

requireIncludes(openapiTest, [
  "document.components.schemas.ProviderSortConfig.properties.by",
  "document.components.schemas.ProviderSortConfig.properties.partition",
  "document.components.schemas.ProviderPreferences.properties",
]);

requireIncludes(apiReference, [
  '"sort": {"by": "latency", "partition": "none"}',
  '"preferred_min_throughput": {"p50": 80, "p90": 40}',
  '"preferred_max_latency": {"p50": 0.6, "p90": 1.2}',
  "localizeRouteFilterReasonCatalog(t)",
  "t('apiReference.routingReasonAction')",
]);

requireIncludes(packageJson, [
  '"provider-routing-openapi:check": "tsx scripts/check-provider-routing-openapi-contract.ts"',
]);

requireIncludes(contractAggregator, [
  '"Provider routing OpenAPI contract"',
  '"scripts/check-provider-routing-openapi-contract.ts"',
]);

if (failures.length > 0) {
  console.error("Provider routing OpenAPI contract failed:");
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log("Provider routing OpenAPI contract passed.");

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

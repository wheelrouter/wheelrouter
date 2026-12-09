import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";

const baseUrl = (process.env.SMOKE_BASE_URL ?? "http://127.0.0.1:3000").replace(
  /\/$/,
  "",
);
const modelId =
  process.env.SMOKE_MODEL_ID ?? "openai/gpt-4.1-mini";
const detailModelId =
  process.env.SMOKE_DETAIL_MODEL_ID ?? modelId;
const chromePath =
  process.env.PLAYWRIGHT_CHROME_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const playwrightPath = resolve(
  dirname(process.execPath),
  "..",
  "node_modules",
  "playwright",
);
const runtimeRequire = createRequire(import.meta.url);
const { chromium } = runtimeRequire(playwrightPath);
const assertions = [];
const pageErrors = [];

if (!existsSync(chromePath)) {
  throw new Error(`Chrome executable not found: ${chromePath}`);
}

const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
});

try {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  page.on("pageerror", (error) => {
    pageErrors.push({ message: error.message, url: page.url() });
  });

  const endpointUrl = `${baseUrl}/api/v1/models/${modelId}/endpoints`;
  const endpointResponse = await context.request.get(endpointUrl, {
    failOnStatusCode: false,
    headers: { accept: "application/json" },
    timeout: 60_000,
  });
  record(
    "configured_endpoint_api_is_available",
    endpointResponse.ok(),
    `GET ${endpointUrl} -> ${endpointResponse.status()}`,
  );

  const payload = endpointResponse.ok() ? await endpointResponse.json() : null;
  const endpoints = Array.isArray(payload?.data?.endpoints)
    ? payload.data.endpoints
    : [];
  const endpoint = endpoints.find(
    (candidate) => candidate?.model_id === modelId,
  );

  record(
    "configured_endpoint_fact_exists",
    Boolean(endpoint),
    `received ${endpoints.length} endpoint facts`,
  );
  record(
    "summary_has_null_best_latency_without_samples",
    payload?.data?.summary?.best_latency_p50 === null,
    JSON.stringify(payload?.data?.summary ?? {}),
  );
  record(
    "summary_separates_configured_from_observed_availability",
    payload?.data?.summary?.available_endpoints === 1 &&
      payload?.data?.summary?.observed_available_endpoints === 0 &&
      payload?.data?.summary?.sample_insufficient_endpoints === 1,
    JSON.stringify(payload?.data?.summary ?? {}),
  );
  record(
    "configured_endpoint_reports_sample_insufficient",
    endpoint?.status === 0 &&
      endpoint?.telemetry_status === "sample_insufficient" &&
      endpoint?.sample_count === 0,
    JSON.stringify({
      sample_count: endpoint?.sample_count,
      status: endpoint?.status,
      telemetry_status: endpoint?.telemetry_status,
    }),
  );
  record(
    "endpoint_latency_percentiles_are_null_without_samples",
    allNullMetrics(endpoint?.latency_last_30m),
    JSON.stringify(endpoint?.latency_last_30m ?? {}),
  );
  record(
    "endpoint_throughput_percentiles_are_null_without_samples",
    allNullMetrics(endpoint?.throughput_last_30m),
    JSON.stringify(endpoint?.throughput_last_30m ?? {}),
  );
  record(
    "endpoint_uptime_windows_are_null_without_samples",
    endpoint?.uptime_last_5m === null &&
      endpoint?.uptime_last_30m === null &&
      endpoint?.uptime_last_1d === null,
    JSON.stringify({
      uptime_last_1d: endpoint?.uptime_last_1d,
      uptime_last_30m: endpoint?.uptime_last_30m,
      uptime_last_5m: endpoint?.uptime_last_5m,
    }),
  );

  await page.goto(`${baseUrl}/models/${detailModelId}`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  const detail = page.locator(
    `main.discovery-model-detail[data-model-detail-id="${detailModelId}"]`,
  );
  await detail.waitFor({ state: "visible" });

  const endpointSection = detail.locator("[data-model-provider-endpoints]");
  await endpointSection.waitFor({ state: "visible" });
  const endpointRow = endpointSection
    .locator('tbody[data-provider-endpoints-state="ready"] tr')
    .first();
  await endpointRow.waitFor({ state: "visible" });

  const endpointRowText = normalizeText(await endpointRow.innerText());
  const detailText = normalizeText(await detail.innerText());
  const statusText = normalizeText(
    await endpointRow.locator("td").nth(2).innerText(),
  );
  const detailTelemetryStatus =
    await endpointRow.getAttribute("data-endpoint-telemetry-status");

  record(
    "detail_uses_the_same_model_endpoint_fact",
    detailModelId === modelId &&
      endpointRowText.includes(endpoint?.provider_name ?? "") &&
      detailTelemetryStatus === endpoint?.telemetry_status,
    JSON.stringify({
      apiProvider: endpoint?.provider_name,
      apiTelemetryStatus: endpoint?.telemetry_status,
      detailModelId,
      detailTelemetryStatus,
      endpointRowText,
      modelId,
    }),
  );
  record(
    "detail_preserves_local_sample_count",
    endpoint?.sample_count !== 0 || /\b0\s*\/\s*10\b/.test(endpointRowText),
    endpointRowText,
  );

  record(
    "configured_endpoint_is_not_labeled_ready_or_healthy",
    !/\b(?:Ready|Healthy)\b|(?:就绪|健康)/i.test(statusText),
    statusText,
  );
  record(
    "endpoint_exposes_explicit_telemetry_fact",
    ["externally_published", "observed", "sample_insufficient"].includes(
      detailTelemetryStatus ?? "",
    ),
    detailTelemetryStatus ?? "",
  );
  record(
    "configured_endpoint_does_not_render_zero_observability",
    !hasZeroObservability(endpointRowText),
    endpointRowText,
  );
  record(
    "endpoint_summary_does_not_convert_null_latency_to_zero",
    !/(?:Best latency|最佳延迟)\s*(?:0(?:\.0+)?\s*(?:ms|s)|0毫秒)/i.test(
      detailText,
    ),
    detailText,
  );
  record(
    "observability_page_has_no_page_errors",
    pageErrors.length === 0,
    pageErrors.map((error) => `${error.url}: ${error.message}`).join(" | "),
  );

  const failed = assertions.filter((assertion) => !assertion.passed);
  const result = {
    assertions: assertions.length,
    browser: "system_chrome",
    endpoint: endpoint
      ? {
          id: endpoint.id,
          provider_id: endpoint.provider_id,
          status: endpoint.status,
          upstream_model: endpoint.upstream_model,
        }
      : null,
    failed: failed.map(({ detail, name }) => ({ detail, name })),
    model: modelId,
    object: "model_endpoint_observability_browser_gate",
    status: failed.length === 0 ? "passed" : "failed",
    detailModel: detailModelId,
    url: `${baseUrl}/models/${detailModelId}`,
  };

  const output = JSON.stringify(result, null, 2);
  if (failed.length > 0) {
    console.error(output);
    throw new Error(
      `model endpoint observability gate failed: ${failed
        .map((assertion) => assertion.name)
        .join(", ")}`,
    );
  }

  console.log(output);
} finally {
  await browser.close();
}

function allNullMetrics(metrics) {
  return (
    metrics?.p50 === null &&
    metrics?.p75 === null &&
    metrics?.p90 === null &&
    metrics?.p99 === null
  );
}

function hasZeroObservability(text) {
  return [
    /\b0(?:\.0+)?\s*ms\b/i,
    /\b0(?:\.0+)?\s*s(?:ec(?:ond)?s?)?\b/i,
    /\b0(?:\.0+)?\s*(?:tok(?:ens?)?\/s|tps)\b/i,
    /\b0(?:\.0+)?\s*%\b/i,
  ].some((pattern) => pattern.test(text));
}

function normalizeText(value) {
  return value.replaceAll(/\s+/g, " ").trim();
}

function record(name, passed, detail = "") {
  assertions.push({ detail, name, passed: Boolean(passed) });
}

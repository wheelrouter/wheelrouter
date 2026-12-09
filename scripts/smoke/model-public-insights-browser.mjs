import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";

const baseUrl = (process.env.SMOKE_BASE_URL ?? "http://127.0.0.1:3000").replace(
  /\/$/,
  "",
);
const modelId = "openai/gpt-4.1-mini";
const modelUrl = `${baseUrl}/models/${modelId}`;
const insightsUrl = `${baseUrl}/api/models/${modelId}/insights`;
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
const activeContexts = new Set();
const closeTimeoutMs = 15_000;
let successReport;

const copy = {
  appsEmpty:
    /No verified public app traffic in this completed window|该完整统计窗口内没有已验证公开应用流量/i,
  activityEmpty:
    /No persisted requests in this completed window|该完整统计窗口内没有已持久化请求/i,
  costUnavailable:
    /no positive persisted cost evidence|没有可用的正数持久化成本证据/i,
  effectiveNoUsage:
    /No persisted token usage is available for effective pricing|没有可用于计算实际价格的已持久化 Token/i,
  loading: /Loading persisted model activity|正在读取已持久化的模型活动/i,
  unavailable:
    /Public model insights are temporarily unavailable|公开模型统计暂时不可用/i,
};

if (!existsSync(chromePath)) {
  throw new Error(`Chrome executable not found: ${chromePath}`);
}

const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
});

try {
  const apiContext = await createTrackedContext(browser);
  const response = await apiContext.request.get(insightsUrl, {
    failOnStatusCode: false,
    timeout: 30_000,
  });
  check(
    "insights_api_returns_success",
    response.status() === 200,
    `status=${response.status()}`,
  );

  const payload = response.status() === 200 ? await response.json() : null;
  const insights = payload?.data;
  check(
    "insights_api_identifies_requested_model",
    insights?.modelId === modelId,
    `modelId=${String(insights?.modelId)}`,
  );
  check(
    "insights_api_exposes_known_status",
    insights?.status === "available" || insights?.status === "unavailable",
    `status=${String(insights?.status)}`,
  );
  check(
    "insights_api_uses_completed_window",
    insights?.window?.completed === true,
    JSON.stringify(insights?.window ?? {}),
  );

  const daily = Array.isArray(insights?.activity?.daily)
    ? insights.activity.daily
    : [];
  check(
    "insights_api_contains_exactly_30_completed_days",
    daily.length === 30 && isCompletedUtcWindow(insights?.window, daily),
    JSON.stringify(insights?.window ?? {}),
  );
  check(
    "insights_api_daily_requests_match_total",
    sum(daily.map((point) => point.requests)) === insights?.activity?.requests,
    `daily=${sum(daily.map((point) => point.requests))}, total=${String(
      insights?.activity?.requests,
    )}`,
  );
  check(
    "insights_api_daily_tokens_match_total",
    sum(daily.map((point) => point.tokens)) === insights?.activity?.totalTokens,
    `daily=${sum(daily.map((point) => point.tokens))}, total=${String(
      insights?.activity?.totalTokens,
    )}`,
  );
  check(
    "insights_api_successes_and_errors_match_requests",
    insights?.activity?.successes + insights?.activity?.errors ===
      insights?.activity?.requests,
    JSON.stringify(insights?.activity ?? {}),
  );
  check(
    "insights_api_omits_aggregate_platform_cost",
    !Object.hasOwn(insights?.activity ?? {}, "totalCostMicroUsd"),
    Object.keys(insights?.activity ?? {}).join(","),
  );
  check(
    "insights_api_effective_pricing_matches_persisted_totals",
    effectivePricingHasValidPublicShape(insights?.effectivePricing),
    JSON.stringify({
      activity: insights?.activity,
      effectivePricing: insights?.effectivePricing,
    }),
  );

  const apiApps = Array.isArray(insights?.apps) ? insights.apps : [];
  check(
    "insights_api_app_links_are_all_https",
    apiApps.every((app) => isHttpsUrl(app.url)),
    apiApps.map((app) => app.url).join(" | "),
  );

  const direct = await openInsightsPage(browser);
  await assertPageMatchesApi(direct, insights);
  await closeInsightsPage(direct);

  const emptyInsights = {
    ...insights,
    status: "available",
    activity: {
      ...insights.activity,
      requests: 0,
      successes: 0,
      errors: 0,
      totalTokens: 0,
      avgLatencyMs: null,
      daily: daily.map((point) => ({ ...point, requests: 0, tokens: 0 })),
    },
    effectivePricing: {
      status: "no_usage",
      observedCostPerMillionTotalTokensUsd: null,
    },
    ranking: {
      ...insights.ranking,
      rank: null,
      trend7dPercent: null,
    },
    apps: [],
  };
  const empty = await openInsightsPage(browser, emptyInsights);
  check(
    "empty_fixture_was_served_to_real_browser",
    empty.interceptedRequests === 1,
    `requests=${empty.interceptedRequests}`,
  );
  check(
    "available_empty_activity_uses_empty_copy",
    copy.activityEmpty.test(await empty.activity.innerText()),
    await empty.activity.innerText(),
  );
  check(
    "available_empty_apps_use_empty_copy",
    copy.appsEmpty.test(await empty.apps.innerText()),
    await empty.apps.innerText(),
  );
  check(
    "available_empty_effective_pricing_uses_no_usage_copy",
    copy.effectiveNoUsage.test(await empty.effectivePricing.innerText()),
    await empty.effectivePricing.innerText(),
  );
  check(
    "available_empty_state_does_not_use_unavailable_copy",
    !copy.unavailable.test(
      `${await empty.apps.innerText()} ${await empty.activity.innerText()}`,
    ),
  );
  check(
    "zero_data_does_not_render_activity_chart",
    (await activityCharts(empty.activity).count()) === 0,
  );
  check(
    "zero_data_does_not_render_activity_metrics",
    (await empty.activity.locator(".model-public-insights-metrics").count()) ===
      0,
  );
  check(
    "available_empty_browser_has_no_page_errors",
    empty.pageErrors.length === 0,
    empty.pageErrors.join(" | "),
  );
  await closeInsightsPage(empty);

  const positiveRequests = daily.length;
  const positiveTokens = positiveRequests * daily.length;
  const positiveDaily = daily.map((point, index) => ({
    ...point,
    requests: index === 0 ? positiveRequests : 0,
    tokens: index === 0 ? positiveTokens : 0,
  }));
  const positiveAppUrl = `https://insights-smoke.invalid/apps/${modelId}`;
  const positiveInsights = {
    ...emptyInsights,
    activity: {
      ...emptyInsights.activity,
      requests: positiveRequests,
      successes: positiveRequests,
      totalTokens: positiveTokens,
      avgLatencyMs: positiveTokens,
      daily: positiveDaily,
    },
    effectivePricing: {
      status: "available",
      observedCostPerMillionTotalTokensUsd: 2,
    },
    ranking: {
      rank: positiveRequests,
      rankedModelCount: positiveRequests,
      trend7dPercent: null,
    },
    apps: [
      {
        id: `smoke-${modelId}`,
        name: `Insights smoke ${modelId}`,
        url: positiveAppUrl,
        categories: [],
        requests: positiveRequests,
        totalTokens: positiveTokens,
      },
    ],
  };
  const positive = await openInsightsPage(browser, positiveInsights);
  check(
    "positive_fixture_was_served_to_real_browser",
    positive.interceptedRequests === 1,
    `requests=${positive.interceptedRequests}`,
  );
  check(
    "nonzero_data_renders_activity_chart",
    (await activityCharts(positive.activity).count()) === 1,
  );
  check(
    "nonzero_page_request_metric_matches_fixture_api",
    parseDisplayedInteger(
      await readMetric(positive.activity, /^(Requests|请求)$/i),
    ) === positiveRequests,
  );
  check(
    "nonzero_page_token_metric_matches_fixture_api",
    parseDisplayedInteger(
      await readMetric(positive.activity, /^(Tokens|Token)$/i),
    ) === positiveTokens,
  );
  check(
    "nonzero_effective_pricing_matches_fixture_api",
    (
      await readMetric(
        positive.effectivePricing,
        /Observed blended cost|观测混合成本/i,
      )
    ).includes("2.00"),
    await positive.effectivePricing.innerText(),
  );
  const positiveAppHrefs = await externalAppHrefs(positive.apps);
  check(
    "rendered_app_links_are_all_https",
    positiveAppHrefs.length === positiveInsights.apps.length &&
      positiveAppHrefs.every(isHttpsUrl),
    positiveAppHrefs.join(" | "),
  );
  check(
    "rendered_app_link_matches_fixture_api",
    positiveAppHrefs.includes(positiveAppUrl),
    positiveAppHrefs.join(" | "),
  );
  check(
    "nonzero_browser_has_no_page_errors",
    positive.pageErrors.length === 0,
    positive.pageErrors.join(" | "),
  );
  await closeInsightsPage(positive);

  const unavailableInsights = {
    ...emptyInsights,
    status: "unavailable",
  };
  const unavailable = await openInsightsPage(browser, unavailableInsights);
  const unavailableText = `${await unavailable.apps.innerText()} ${await unavailable.effectivePricing.innerText()} ${await unavailable.activity.innerText()}`;
  check(
    "unavailable_fixture_was_served_to_real_browser",
    unavailable.interceptedRequests === 1,
    `requests=${unavailable.interceptedRequests}`,
  );
  check(
    "unavailable_state_uses_unavailable_copy_in_all_sections",
    countMatches(unavailableText, copy.unavailable) === 3,
    unavailableText,
  );
  check(
    "unavailable_state_does_not_use_empty_copy",
    !copy.appsEmpty.test(unavailableText) &&
      !copy.activityEmpty.test(unavailableText),
    unavailableText,
  );
  check(
    "unavailable_state_does_not_render_activity_chart",
    (await activityCharts(unavailable.activity).count()) === 0,
  );
  check(
    "unavailable_browser_has_no_page_errors",
    unavailable.pageErrors.length === 0,
    unavailable.pageErrors.join(" | "),
  );
  await closeInsightsPage(unavailable);
  await closeContext(apiContext, "API browser context");

  const failed = assertions.filter((assertion) => !assertion.passed);
  if (failed.length > 0) {
    throw new Error(
      `failed assertions: ${failed
        .map(
          (assertion) =>
            `${assertion.name}${assertion.detail ? ` (${assertion.detail})` : ""}`,
        )
        .join(", ")}`,
    );
  }

  successReport = {
    api_status: insights.status,
    apps: apiApps.length,
    assertions: assertions.length,
    model: modelId,
    object: "model_public_insights_browser_smoke",
    requests: insights.activity.requests,
    status: "passed",
    window: insights.window,
  };
} finally {
  const cleanupErrors = [];

  for (const context of [...activeContexts]) {
    try {
      await closeContext(context, "remaining browser context");
    } catch (error) {
      cleanupErrors.push(error);
    }
  }

  try {
    await withCloseTimeout(browser.close(), "browser");
  } catch (error) {
    cleanupErrors.push(error);
  }

  if (cleanupErrors.length > 0) {
    throw new AggregateError(cleanupErrors, "Browser smoke cleanup failed");
  }
}

console.log(JSON.stringify(successReport, null, 2));

async function openInsightsPage(browserInstance, interceptedInsights) {
  const context = await createTrackedContext(browserInstance);
  let interceptedRequests = 0;

  try {
    if (interceptedInsights) {
      await context.route(
        "**/api/models/openai/gpt-4.1-mini/insights",
        async (route) => {
          interceptedRequests += 1;
          await route.fulfill({
            body: JSON.stringify({ data: interceptedInsights }),
            contentType: "application/json",
            status: 200,
          });
        },
      );
    }

    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    const pageErrors = [];
    const onPageError = (error) => pageErrors.push(error.message);
    page.on("pageerror", onPageError);
    await page.goto(modelUrl, {
      timeout: 60_000,
      waitUntil: "domcontentloaded",
    });

    const detail = page.locator(`[data-model-detail-id="${modelId}"]`);
    await detail.waitFor({ state: "visible" });
    const apps = detail.locator("#apps");
    const effectivePricing = detail.locator("#pricing");
    const activity = detail.locator("#activity");
    await apps.waitFor({ state: "visible" });
    await effectivePricing.waitFor({ state: "visible" });
    await activity.waitFor({ state: "visible" });
    await page.waitForFunction(
      (loadingSource) => {
        const sections = [
          document.querySelector("#apps"),
          document.querySelector("#pricing"),
          document.querySelector("#activity"),
        ];
        const loading = new RegExp(loadingSource, "i");
        return sections.every(
          (section) => section && !loading.test(section.textContent ?? ""),
        );
      },
      copy.loading.source,
      { timeout: 60_000 },
    );

    return {
      activity,
      apps,
      context,
      detail,
      effectivePricing,
      get interceptedRequests() {
        return interceptedRequests;
      },
      onPageError,
      page,
      pageErrors,
    };
  } catch (error) {
    await closeContext(context, "failed page browser context");
    throw error;
  }
}

async function createTrackedContext(browserInstance) {
  const context = await browserInstance.newContext();
  activeContexts.add(context);
  context.once("close", () => activeContexts.delete(context));
  return context;
}

async function closeInsightsPage(view) {
  view.page.off("pageerror", view.onPageError);
  await closeContext(view.context, "insights page browser context");
}

async function closeContext(context, label) {
  if (!activeContexts.has(context)) return;

  const cleanupErrors = [];

  try {
    await withCloseTimeout(
      context.unrouteAll({ behavior: "wait" }),
      `${label} routes`,
    );
  } catch (error) {
    cleanupErrors.push(error);
  }

  for (const page of context.pages()) {
    try {
      await withCloseTimeout(
        page.close({ runBeforeUnload: false }),
        `${label} page`,
      );
    } catch (error) {
      cleanupErrors.push(error);
    }
  }

  try {
    await withCloseTimeout(context.close(), label);
  } catch (error) {
    cleanupErrors.push(error);
  }

  if (cleanupErrors.length > 0) {
    throw new AggregateError(cleanupErrors, `Failed to close ${label}`);
  }
}

async function withCloseTimeout(closePromise, label) {
  let timeout;

  try {
    await Promise.race([
      closePromise,
      new Promise((_, reject) => {
        timeout = setTimeout(
          () =>
            reject(
              new Error(`${label} did not close within ${closeTimeoutMs}ms`),
            ),
          closeTimeoutMs,
        );
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

async function assertPageMatchesApi(view, insights) {
  const appsText = await view.apps.innerText();
  const effectivePricingText = await view.effectivePricing.innerText();
  const activityText = await view.activity.innerText();
  const combinedText = `${appsText} ${effectivePricingText} ${activityText}`;
  const chartCount = await activityCharts(view.activity).count();

  check(
    "page_displays_api_completed_window",
    activityText.includes(insights.window.startDate) &&
      activityText.includes(insights.window.endDate),
    activityText,
  );

  if (insights.status === "unavailable") {
    check(
      "live_page_matches_api_unavailable_status",
      countMatches(combinedText, copy.unavailable) === 3,
      combinedText,
    );
    check("live_unavailable_page_has_no_chart", chartCount === 0);
  } else {
    check(
      "live_available_page_does_not_claim_unavailable",
      !copy.unavailable.test(combinedText),
      combinedText,
    );
    check(
      "live_effective_pricing_state_matches_api",
      effectivePricingStateMatchesPage(
        insights.effectivePricing,
        effectivePricingText,
      ),
      effectivePricingText,
    );

    if (insights.activity.requests === 0) {
      check(
        "live_zero_activity_matches_api_empty_state",
        copy.activityEmpty.test(activityText) && chartCount === 0,
        activityText,
      );
    } else {
      check(
        "live_request_metric_matches_api",
        parseDisplayedInteger(
          await readMetric(view.activity, /^(Requests|请求)$/i),
        ) === insights.activity.requests,
      );
      check(
        "live_token_metric_matches_api",
        parseDisplayedInteger(
          await readMetric(view.activity, /^(Tokens|Token)$/i),
        ) === insights.activity.totalTokens,
      );
      check(
        "live_success_rate_matches_api",
        (await readMetric(view.activity, /Success rate|成功率/i)) ===
          `${(
            (insights.activity.successes / insights.activity.requests) *
            100
          ).toFixed(2)}%`,
      );
      const displayedLatency = await readMetric(
        view.activity,
        /Average latency|平均延迟/i,
      );
      check(
        "live_average_latency_matches_api",
        insights.activity.avgLatencyMs === null
          ? displayedLatency === "—"
          : parseDisplayedInteger(displayedLatency) ===
              insights.activity.avgLatencyMs,
        displayedLatency,
      );
      const displayedRank = await readMetric(
        view.activity,
        /Traffic rank|流量排名/i,
      );
      check(
        "live_ranking_matches_api",
        insights.ranking.rank === null
          ? displayedRank === "—"
          : displayedRank.replace(/\s/g, "") ===
              `${insights.ranking.rank}/${insights.ranking.rankedModelCount}`,
        displayedRank,
      );
      check("live_nonzero_activity_renders_chart", chartCount === 1);
    }

    const appHrefs = await externalAppHrefs(view.apps);
    const renderedApps = await readRenderedApps(view.apps);
    check(
      "live_page_app_count_matches_api",
      appHrefs.length === insights.apps.length,
      `page=${appHrefs.length}, api=${insights.apps.length}`,
    );
    check(
      "live_page_app_links_match_api",
      sameValues(
        appHrefs,
        insights.apps.map((app) => app.url),
      ),
      `page=${appHrefs.join(" | ")}, api=${insights.apps
        .map((app) => app.url)
        .join(" | ")}`,
    );
    check(
      "live_page_app_rows_match_api_aggregates",
      sameAppRows(renderedApps, insights.apps),
      `page=${JSON.stringify(renderedApps)}, api=${JSON.stringify(
        insights.apps,
      )}`,
    );
    check(
      "live_page_app_links_are_all_https",
      appHrefs.every(isHttpsUrl),
      appHrefs.join(" | "),
    );
    check(
      "live_empty_apps_copy_matches_api",
      insights.apps.length > 0 || copy.appsEmpty.test(appsText),
      appsText,
    );
  }

  check(
    "live_insights_browser_has_no_page_errors",
    view.pageErrors.length === 0,
    view.pageErrors.join(" | "),
  );
  check(
    "effective_pricing_navigation_is_internal",
    (await view.detail.locator('a[href="#pricing"]').count()) === 1 &&
      (await view.detail.locator("#pricing").count()) === 1,
  );
}

function effectivePricingHasValidPublicShape(effectivePricing) {
  if (!effectivePricing) return false;
  const value = effectivePricing.observedCostPerMillionTotalTokensUsd;
  if (effectivePricing.status === "available") {
    return typeof value === "number" && Number.isFinite(value) && value > 0;
  }
  return value === null;
}

function effectivePricingStateMatchesPage(effectivePricing, text) {
  if (effectivePricing.status === "no_usage") {
    return copy.effectiveNoUsage.test(text);
  }
  if (effectivePricing.status === "cost_unavailable") {
    return copy.costUnavailable.test(text);
  }
  if (effectivePricing.status === "available") {
    return /Observed blended cost|观测混合成本/i.test(text);
  }
  return copy.unavailable.test(text);
}

function activityCharts(section) {
  return section.locator(
    '[aria-label="Daily model requests"], [aria-label="模型每日请求"]',
  );
}

async function externalAppHrefs(section) {
  return section
    .locator('a[target="_blank"]')
    .evaluateAll((links) =>
      links.map((link) => link.getAttribute("href") ?? ""),
    );
}

async function readRenderedApps(section) {
  return section.locator(".model-public-apps article").evaluateAll((articles) =>
    articles.map((article) => {
      const metrics = Array.from(article.querySelectorAll("dl > div")).map(
        (row) => ({
          label: row.querySelector("dt")?.textContent?.trim() ?? "",
          value: row.querySelector("dd")?.textContent?.trim() ?? "",
        }),
      );
      const metric = (pattern) =>
        metrics.find((item) => pattern.test(item.label))?.value ?? "";
      const parseInteger = (value) => {
        const normalized = value.replace(/[^\d-]/g, "");
        return normalized ? Number.parseInt(normalized, 10) : Number.NaN;
      };

      return {
        name: article.querySelector("strong")?.textContent?.trim() ?? "",
        requests: parseInteger(metric(/^(Requests|请求)$/i)),
        totalTokens: parseInteger(metric(/^(Tokens|Token)$/i)),
        url:
          article.querySelector('a[target="_blank"]')?.getAttribute("href") ??
          "",
      };
    }),
  );
}

async function readMetric(section, labelPattern) {
  const metrics = await section
    .locator(".model-public-insights-metrics article")
    .evaluateAll((articles) =>
      articles.map((article) => ({
        label: article.querySelector("span")?.textContent?.trim() ?? "",
        value: article.querySelector("strong")?.textContent?.trim() ?? "",
      })),
    );
  return metrics.find((metric) => labelPattern.test(metric.label))?.value ?? "";
}

function isCompletedUtcWindow(window, daily) {
  if (
    typeof window?.startDate !== "string" ||
    typeof window?.endDate !== "string" ||
    window.completed !== true
  ) {
    return false;
  }

  const start = new Date(`${window.startDate}T00:00:00.000Z`);
  const end = new Date(`${window.endDate}T00:00:00.000Z`);
  const today = new Date();
  const todayUtc = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
  );
  if (
    !Number.isFinite(start.getTime()) ||
    !Number.isFinite(end.getTime()) ||
    end >= todayUtc
  ) {
    return false;
  }

  return (
    daily.every((point, index) => {
      const expected = new Date(start);
      expected.setUTCDate(expected.getUTCDate() + index);
      return point.date === expected.toISOString().slice(0, 10);
    }) && daily.at(-1)?.date === window.endDate
  );
}

function countMatches(value, pattern) {
  return [...value.matchAll(new RegExp(pattern.source, "gi"))].length;
}

function isHttpsUrl(value) {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function parseDisplayedInteger(value) {
  const normalized = value.replace(/[^\d-]/g, "");
  return normalized ? Number.parseInt(normalized, 10) : Number.NaN;
}

function sameValues(left, right) {
  return [...left].sort().join("\n") === [...right].sort().join("\n");
}

function sameAppRows(rendered, apiApps) {
  const normalize = (rows) =>
    rows
      .map((row) => ({
        name: row.name,
        requests: row.requests,
        totalTokens: row.totalTokens,
        url: row.url,
      }))
      .sort((left, right) => left.url.localeCompare(right.url));

  return (
    JSON.stringify(normalize(rendered)) === JSON.stringify(normalize(apiApps))
  );
}

function sum(values) {
  return values.reduce((total, value) => total + Number(value ?? 0), 0);
}

function check(name, passed, detail = "") {
  assertions.push({ detail, name, passed: Boolean(passed) });
}

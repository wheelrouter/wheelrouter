import { existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";

const baseUrl = (process.env.SMOKE_BASE_URL ?? "http://127.0.0.1:3000").replace(
  /\/$/,
  "",
);
const modelId = "moonshotai/kimi-k3";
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

const viewports = [
  { height: 1000, label: "desktop", width: 1440 },
  { height: 844, label: "mobile", width: 390 },
];
const sectionIds = [
  "providers",
  "pricing",
  "performance",
  "uptime",
  "benchmarks",
  "apps",
  "activity",
];
const assertions = [];
const screenshots = [];

if (!existsSync(chromePath)) {
  throw new Error(`Chrome executable not found: ${chromePath}`);
}

const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
});

try {
  const apiContext = await browser.newContext();
  const insightsResponse = await apiContext.request.get(insightsUrl, {
    failOnStatusCode: false,
    timeout: 30_000,
  });
  check(
    "real_kimi_insights_api_is_reachable",
    insightsResponse.status() === 200,
    `status=${insightsResponse.status()}`,
  );

  const insights =
    insightsResponse.status() === 200
      ? (await insightsResponse.json())?.data
      : null;
  check(
    "real_kimi_insights_identify_exact_model",
    insights?.modelId === modelId,
    `modelId=${String(insights?.modelId)}`,
  );
  check(
    "real_kimi_insights_use_completed_window",
    insights?.window?.completed === true,
    JSON.stringify(insights?.window ?? {}),
  );
  check(
    "real_kimi_activity_is_empty",
    insights?.status === "available" &&
      insights?.activity?.requests === 0 &&
      insights?.activity?.totalTokens === 0,
    JSON.stringify(insights?.activity ?? {}),
  );
  check(
    "real_kimi_effective_pricing_has_no_usage",
    insights?.effectivePricing?.status === "no_usage" &&
      insights?.effectivePricing?.observedCostPerMillionTotalTokensUsd === null,
    JSON.stringify(insights?.effectivePricing ?? {}),
  );
  check(
    "real_kimi_apps_are_empty",
    Array.isArray(insights?.apps) && insights.apps.length === 0,
    JSON.stringify(insights?.apps ?? null),
  );
  await apiContext.close();

  for (const viewport of viewports) {
    await runViewportQa(browser, viewport, insights);
  }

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

  console.log(
    JSON.stringify(
      {
        assertions: assertions.length,
        browser: "system_chrome",
        model: modelId,
        object: "models_detail_responsive_browser_smoke",
        screenshots,
        status: "passed",
        url: modelUrl,
        viewports,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}

async function runViewportQa(browserInstance, viewport, insights) {
  const context = await browserInstance.newContext({
    viewport: { height: viewport.height, width: viewport.width },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);

  const pageErrors = [];
  const serverErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("response", (response) => {
    if (
      response.url().startsWith(baseUrl) &&
      response.status() >= 500
    ) {
      serverErrors.push(`${response.status()} ${response.url()}`);
    }
  });

  const response = await page.goto(modelUrl, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  check(
    `${viewport.label}_detail_route_opens`,
    response !== null && response.status() < 400,
    `status=${response?.status() ?? "none"}`,
  );

  const detail = page.locator(`[data-model-detail-id="${modelId}"]`);
  await detail.waitFor({ state: "visible" });
  check(
    `${viewport.label}_renders_exact_kimi_detail`,
    await visibleTextMatches(detail.locator("h1"), /MoonshotAI:\s*Kimi K3/i),
  );

  await waitForEndpointState(page);
  await waitForInsightsState(page);

  const overflow = await readHorizontalOverflow(page);
  check(
    `${viewport.label}_page_has_no_horizontal_overflow`,
    overflow.documentWidth <= overflow.viewportWidth + 1,
    JSON.stringify(overflow),
  );
  check(
    `${viewport.label}_detail_stays_inside_viewport`,
    overflow.detailLeft >= -1 &&
      overflow.detailRight <= overflow.viewportWidth + 1,
    JSON.stringify(overflow),
  );

  const navigation = detail.getByRole("navigation", {
    name: /Model detail navigation|模型详情导航/i,
  });
  await navigation.waitFor({ state: "visible" });
  check(
    `${viewport.label}_core_navigation_is_reachable`,
    await navigation.isVisible(),
  );

  const heroQuickStart = detail.locator(
    '.discovery-model-detail-actions a[href="#quick-start"]',
  );
  check(
    `${viewport.label}_hero_quick_start_is_reachable`,
    (await heroQuickStart.count()) === 1 && (await heroQuickStart.isVisible()),
    `count=${await heroQuickStart.count()}`,
  );
  await heroQuickStart.click();
  await page.waitForFunction(
    () => window.location.hash === "#quick-start",
    undefined,
    { timeout: 15_000 },
  );
  const quickStart = detail.locator("#quick-start");
  await quickStart.waitFor({ state: "visible" });
  check(
    `${viewport.label}_hero_quick_start_reveals_section`,
    await quickStart.isVisible(),
  );

  for (const sectionId of sectionIds) {
    const link = navigation.locator(`a[href="#${sectionId}"]`);
    check(
      `${viewport.label}_${sectionId}_navigation_link_exists_once`,
      (await link.count()) === 1,
      `count=${await link.count()}`,
    );
    await link.scrollIntoViewIfNeeded();
    await link.click();
    await page.waitForFunction(
      (id) => window.location.hash === `#${id}`,
      sectionId,
      { timeout: 15_000 },
    );
    await page.waitForFunction(
      (id) => {
        const section = document.getElementById(id);
        if (!section) return false;
        const bounds = section.getBoundingClientRect();
        return bounds.bottom > 0 && bounds.top < window.innerHeight;
      },
      sectionId,
      { timeout: 15_000 },
    );
    check(
      `${viewport.label}_${sectionId}_section_is_reachable`,
      await detail.locator(`#${sectionId}`).isVisible(),
    );
  }

  const endpointState = await detail
    .locator("[data-provider-endpoints-state]")
    .getAttribute("data-provider-endpoints-state");
  check(
    `${viewport.label}_providers_resolve_to_truthful_terminal_state`,
    ["ready", "empty", "unavailable"].includes(endpointState),
    `state=${String(endpointState)}`,
  );

  const performance = detail.locator("#performance");
  const uptime = detail.locator("#uptime");
  check(
    `${viewport.label}_performance_has_no_synthetic_chart`,
    (await performance.locator("canvas, .model-public-insights-chart").count()) ===
      0,
  );
  check(
    `${viewport.label}_uptime_has_no_synthetic_chart`,
    (await uptime.locator("canvas, .model-public-insights-chart").count()) === 0,
  );

  const pricing = detail.locator("#pricing");
  const apps = detail.locator("#apps");
  const activity = detail.locator("#activity");
  check(
    `${viewport.label}_empty_pricing_has_no_fake_metrics`,
    (await pricing.locator(".model-public-insights-metrics").count()) === 0,
  );
  check(
    `${viewport.label}_empty_pricing_does_not_render_zero_price`,
    !/\$0(?:\.0+)?\b/.test(await pricing.innerText()),
    await pricing.innerText(),
  );
  check(
    `${viewport.label}_empty_apps_have_no_fake_app_cards`,
    (await apps.locator(".model-public-apps article").count()) === 0,
  );
  check(
    `${viewport.label}_empty_activity_has_no_fake_metrics`,
    (await activity.locator(".model-public-insights-metrics").count()) === 0,
  );
  check(
    `${viewport.label}_empty_activity_has_no_fake_chart`,
    (await activity.locator(".model-public-insights-chart").count()) === 0 &&
      (await activity.locator('[aria-label="Daily model requests"]').count()) ===
        0,
  );
  check(
    `${viewport.label}_empty_ui_matches_real_insights_api`,
    insights?.activity?.requests === 0 &&
      insights?.effectivePricing?.status === "no_usage" &&
      insights?.apps?.length === 0,
    JSON.stringify({
      apps: insights?.apps?.length,
      pricing: insights?.effectivePricing?.status,
      requests: insights?.activity?.requests,
    }),
  );

  const internalHrefs = await detail.locator('a[href^="/"]').evaluateAll(
    (links) =>
      Array.from(
        new Set(
          links
            .map((link) => link.getAttribute("href"))
            .filter((href) => typeof href === "string" && href.length > 0),
        ),
      ),
  );
  check(
    `${viewport.label}_detail_exposes_internal_links`,
    internalHrefs.length > 0,
    `count=${internalHrefs.length}`,
  );

  const linkPage = await context.newPage();
  linkPage.setDefaultTimeout(60_000);
  const linkedPageErrors = [];
  linkPage.on("pageerror", (error) => linkedPageErrors.push(error.message));
  for (const href of internalHrefs) {
    const target = new URL(href, baseUrl);
    const linkResponse = await linkPage.goto(target.href, {
      timeout: 60_000,
      waitUntil: "domcontentloaded",
    });
    check(
      `${viewport.label}_internal_link_opens_${assertionSlug(href)}`,
      linkResponse !== null &&
        linkResponse.status() < 400 &&
        !/\/(?:404|500)(?:\/|$)/.test(new URL(linkPage.url()).pathname),
      `${href} -> ${linkResponse?.status() ?? "none"} ${linkPage.url()}`,
    );
  }
  await linkPage.close();

  check(
    `${viewport.label}_linked_pages_have_no_page_errors`,
    linkedPageErrors.length === 0,
    linkedPageErrors.join(" | "),
  );
  check(
    `${viewport.label}_detail_has_no_page_errors`,
    pageErrors.length === 0,
    pageErrors.join(" | "),
  );
  check(
    `${viewport.label}_detail_has_no_local_server_errors`,
    serverErrors.length === 0,
    serverErrors.join(" | "),
  );

  await page.goto(modelUrl, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  await detail.waitFor({ state: "visible" });
  await waitForEndpointState(page);
  await waitForInsightsState(page);
  const screenshotPath = `/tmp/ai-gateway-kimi-detail-responsive-${viewport.label}.png`;
  await page.screenshot({ fullPage: true, path: screenshotPath });
  check(
    `${viewport.label}_screenshot_was_written_to_tmp`,
    screenshotPath.startsWith("/tmp/") &&
      existsSync(screenshotPath) &&
      statSync(screenshotPath).size > 0,
    screenshotPath,
  );
  screenshots.push(screenshotPath);

  await context.close();
}

async function waitForEndpointState(page) {
  await page.waitForFunction(
    () => {
      const state = document
        .querySelector("[data-provider-endpoints-state]")
        ?.getAttribute("data-provider-endpoints-state");
      return ["ready", "empty", "unavailable"].includes(state ?? "");
    },
    undefined,
    { timeout: 60_000 },
  );
}

async function waitForInsightsState(page) {
  await page.waitForFunction(
    () => {
      const sections = ["pricing", "apps", "activity"].map((id) =>
        document.getElementById(id),
      );
      return (
        sections.every(Boolean) &&
        sections.every(
          (section) =>
            !/Loading persisted model activity|正在读取已持久化的模型活动/i.test(
              section?.textContent ?? "",
            ),
        )
      );
    },
    undefined,
    { timeout: 60_000 },
  );
}

async function readHorizontalOverflow(page) {
  return page.evaluate(() => {
    const detail = document.querySelector("[data-model-detail-id]");
    const detailBounds = detail?.getBoundingClientRect();
    return {
      detailLeft: detailBounds?.left ?? Number.NaN,
      detailRight: detailBounds?.right ?? Number.NaN,
      documentWidth: Math.max(
        document.documentElement.scrollWidth,
        document.body.scrollWidth,
      ),
      viewportWidth: window.innerWidth,
    };
  });
}

async function visibleTextMatches(locator, pattern) {
  if ((await locator.count()) === 0 || !(await locator.first().isVisible())) {
    return false;
  }
  return pattern.test(await locator.first().innerText());
}

function assertionSlug(value) {
  return value
    .replace(/^\/+/, "")
    .replace(/[^a-z0-9]+/gi, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
}

function check(name, passed, detail = "") {
  assertions.push({ detail, name, passed: Boolean(passed) });
}

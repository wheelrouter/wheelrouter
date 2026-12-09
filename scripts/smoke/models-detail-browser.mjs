import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";

const baseUrl = (process.env.SMOKE_BASE_URL ?? "http://127.0.0.1:3000").replace(
  /\/$/,
  "",
);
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

if (!existsSync(chromePath)) {
  throw new Error(`Chrome executable not found: ${chromePath}`);
}

const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
});

try {
  const context = await browser.newContext();
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: baseUrl,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);

  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto(`${baseUrl}/models`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });

  const directory = page.locator(".model-directory");
  await directory.waitFor({ state: "visible" });
  const rows = directory.locator(".model-reference-row");
  await page.waitForFunction(
    () =>
      document.querySelectorAll(
        ".model-directory .model-reference-row[data-model-id]",
      ).length >= 400,
    undefined,
    { timeout: 60_000 },
  );

  const directoryCount = await rows.count();
  record(
    "directory_contains_real_openrouter_catalog",
    directoryCount >= 400 && directoryCount <= 500,
    `expected 400-500 models, received ${directoryCount}`,
  );

  const auraRow = directory.locator(
    '.model-reference-row[data-model-id="deepgram/aura-2"]',
  );
  await auraRow.waitFor({ state: "visible" });
  record("directory_contains_deepgram_aura_2", (await auraRow.count()) === 1);

  const auraTitleLink = auraRow
    .locator('a[href="/models/deepgram/aura-2"]')
    .first();
  record(
    "aura_title_uses_internal_detail_link",
    (await auraTitleLink.count()) === 1,
  );

  await Promise.all([
    page.waitForURL((url) => url.pathname === "/models/deepgram/aura-2", {
      timeout: 60_000,
    }),
    auraTitleLink.click(),
  ]);

  const detail = page.locator('[data-model-detail-id="deepgram/aura-2"]');
  await detail.waitFor({ state: "visible" });
  record(
    "internal_detail_route_opened",
    new URL(page.url()).pathname === "/models/deepgram/aura-2",
  );
  record(
    "detail_has_model_name",
    await hasVisibleText(detail.locator("h1"), /Deepgram:\s*Aura-2/i),
  );
  record(
    "detail_has_real_description",
    await hasVisibleText(
      detail.locator(".discovery-model-description"),
      /multilingual text-to-speech|多语言文本转语音/i,
    ),
  );
  record(
    "detail_has_text_to_speech_modalities",
    await hasVisibleText(
      detail.locator(".discovery-model-summary"),
      /text[\s\S]*speech/i,
    ),
  );
  record(
    "detail_has_30_per_million_character_price",
    await hasVisibleText(
      detail.locator(".discovery-model-summary"),
      /\$30(?:\.00)?\s*\/?\s*(?:M|百万)[\s\S]*character|每百万字符/i,
    ),
  );

  const providerTable = detail.locator(".discovery-provider-table");
  await providerTable.waitFor({ state: "visible" });
  await page.waitForFunction(
    () => {
      const rows = document.querySelectorAll(
        ".discovery-provider-table tbody tr[data-endpoint-source]",
      );
      const status = document.querySelector("[data-provider-endpoints-state]");
      return (
        rows.length > 0 ||
        Boolean(
          status &&
          status.getAttribute("data-provider-endpoints-state") !== "loading" &&
          !/Loading (?:official|provider) endpoints|正在加载(?:官方|服务商)端点/i.test(
            status.textContent ?? "",
          ),
        )
      );
    },
    undefined,
    { timeout: 60_000 },
  );
  const providerRows = providerTable.locator("tbody tr[data-endpoint-source]");
  if ((await providerRows.count()) > 0) {
    record(
      "provider_table_has_deepgram_endpoint",
      await hasVisibleText(providerTable, /Deepgram/i),
    );
    record(
      "provider_table_has_real_price",
      await hasVisibleText(providerTable, /\$30(?:\.00)?/),
    );
  } else {
    const endpointStatus = detail.locator("[data-provider-endpoints-state]");
    const endpointStatusText = await endpointStatus.innerText();
    record(
      "provider_endpoint_fallback_is_explicit",
      /Provider endpoint data unavailable|No public endpoint data|服务商端点数据暂时不可用|暂无公开端点数据/i.test(
        endpointStatusText,
      ),
      endpointStatusText,
    );
    record(
      "provider_endpoint_fallback_is_not_loading",
      !/Loading|正在加载/i.test(endpointStatusText),
      endpointStatusText,
    );
  }

  const endpointResponse = await context.request.get(
    `${baseUrl}/api/v1/models/openai/gpt-4.1-mini/endpoints`,
    {
      failOnStatusCode: false,
      timeout: 30_000,
    },
  );
  const endpointPayload =
    endpointResponse.status() === 200 ? await endpointResponse.json() : null;
  const endpointFact = endpointPayload?.data?.endpoints?.[0];
  record(
    "endpoint_api_does_not_synthesize_latency",
    endpointPayload?.data?.summary?.best_latency_p50 === null &&
      endpointFact?.latency_last_30m?.p50 === null,
    JSON.stringify(endpointPayload?.data?.summary ?? {}),
  );
  record(
    "endpoint_api_does_not_synthesize_throughput_or_uptime",
    endpointFact?.throughput_last_30m?.p50 === null &&
      endpointFact?.uptime_last_30m === null &&
      endpointFact?.uptime_last_1d === null &&
      endpointFact?.uptime_last_5m === null,
    JSON.stringify(endpointFact ?? {}),
  );

  const voicesSection = detail.locator("#voices");
  await voicesSection.scrollIntoViewIfNeeded();
  await page.waitForFunction(
    () => {
      const section = document.querySelector("#voices");
      return (
        section
          ?.querySelector("[data-catalog-fact-count]")
          ?.getAttribute("data-catalog-fact-count") === "90"
      );
    },
    undefined,
    { timeout: 60_000 },
  );
  const collapsedVoiceCount = await voicesSection
    .locator(".model-detail-catalog-facts-voice-list li")
    .count();
  record(
    "voices_stay_collapsed_until_requested",
    collapsedVoiceCount === 0,
    `expected 0 collapsed voice rows, received ${collapsedVoiceCount}`,
  );
  const voiceToggle = voicesSection.getByRole("button", {
    name: /View all 90 values|查看全部 90 个值/i,
  });
  await voiceToggle.click();
  const voiceCount = await voicesSection
    .locator(".model-detail-catalog-facts-voice-list li")
    .count();
  record(
    "voices_render_official_supported_voices",
    voiceCount === 90,
    `expected 90 official voices, received ${voiceCount}`,
  );

  const sources = detail.locator(".discovery-model-sources");
  const competitorHrefs = await detail
    .locator('a[href*="openrouter.ai"]')
    .evaluateAll((links) => links.map((link) => link.href));
  record(
    "detail_has_no_clickable_openrouter_links",
    competitorHrefs.length === 0,
    competitorHrefs.join(" | "),
  );

  const detailText = await detail.innerText();
  record(
    "detail_has_no_official_details_competitor_cta",
    !/(?:Official details|官方详情)/i.test(detailText),
  );

  const vendorLink = sources
    .locator('a[href="https://developers.deepgram.com/docs/text-to-speech"]')
    .first();
  record(
    "sources_link_deepgram_official_documentation",
    (await vendorLink.count()) === 1 &&
      (await vendorLink.getAttribute("target")) === "_blank",
  );
  const novaPage = await context.newPage();
  await novaPage.goto(`${baseUrl}/models/deepgram/nova-3`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  const novaDetail = novaPage.locator('[data-model-detail-id="deepgram/nova-3"]');
  await novaDetail.waitFor({ state: "visible" });
  const novaSttLink = novaDetail.locator(
    'a[href="https://developers.deepgram.com/docs/stt/getting-started"]',
  );
  const novaTtsLink = novaDetail.locator(
    'a[href="https://developers.deepgram.com/docs/text-to-speech"]',
  );
  record(
    "nova_sources_link_speech_to_text_not_tts",
    (await novaSttLink.count()) === 1 && (await novaTtsLink.count()) === 0,
  );
  await novaPage.close();

  const kimiPage = await context.newPage();
  await kimiPage.goto(`${baseUrl}/models/moonshotai/kimi-k3`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  const kimiDetail = kimiPage.locator(
    '[data-model-detail-id="moonshotai/kimi-k3"]',
  );
  await kimiDetail.waitFor({ state: "visible" });
  const coreSectionIds = [
    "providers",
    "pricing",
    "performance",
    "uptime",
    "benchmarks",
    "apps",
    "activity",
  ];
  record(
    "kimi_core_sections_follow_public_detail_order",
    await sectionsFollowOrder(kimiDetail, coreSectionIds),
    JSON.stringify(await readSectionOrder(kimiDetail, coreSectionIds)),
  );
  const kimiNavigation = kimiDetail.getByRole("navigation", {
    name: /Model detail navigation|模型详情导航/i,
  });
  record(
    "kimi_core_navigation_has_one_link_per_section",
    (
      await Promise.all(
        coreSectionIds.map((id) =>
          kimiNavigation.locator(`a[href="#${id}"]`).count(),
        ),
      )
    ).every((count) => count === 1),
  );
  const benchmarkSection = kimiDetail.locator("#benchmarks");
  await benchmarkSection.waitFor({ state: "visible" });
  const collapsedBenchmarkCount = await benchmarkSection
    .locator("[data-catalog-fact-state='published'] > div")
    .count();
  record(
    "kimi_benchmarks_default_to_at_most_six_real_facts",
    collapsedBenchmarkCount > 0 && collapsedBenchmarkCount <= 6,
    `received ${collapsedBenchmarkCount} collapsed benchmarks`,
  );
  const benchmarkToggle = benchmarkSection.getByRole("button", {
    name: /Show all \d+ benchmarks|查看全部 \d+ 项基准测试/i,
  });
  const hasBenchmarkToggle = (await benchmarkToggle.count()) === 1;
  if (hasBenchmarkToggle) {
    await benchmarkToggle.click();
  }
  const visibleBenchmarkCount = await benchmarkSection
    .locator("[data-catalog-fact-state='published'] > div")
    .count();
  record(
    "kimi_benchmark_toggle_matches_real_fact_count",
    hasBenchmarkToggle
      ? visibleBenchmarkCount > collapsedBenchmarkCount
      : visibleBenchmarkCount === collapsedBenchmarkCount &&
          collapsedBenchmarkCount <= 6,
    `toggle=${hasBenchmarkToggle}, collapsed=${collapsedBenchmarkCount}, visible=${visibleBenchmarkCount}`,
  );

  await kimiPage.goto(
    `${baseUrl}/models/moonshotai/kimi-k3#effective-pricing`,
    {
      timeout: 60_000,
      waitUntil: "domcontentloaded",
    },
  );
  await kimiPage.waitForFunction(
    () => window.location.hash === "#pricing",
    undefined,
    { timeout: 60_000 },
  );
  record(
    "legacy_effective_pricing_hash_migrates_to_canonical_pricing",
    new URL(kimiPage.url()).hash === "#pricing",
    kimiPage.url(),
  );
  record(
    "migrated_pricing_section_is_visible",
    await kimiPage.locator("#pricing").isVisible(),
  );
  await kimiPage.close();

  const insightsResponse = await context.request.get(
    `${baseUrl}/api/models/openai/gpt-4.1-mini/insights`,
    {
      failOnStatusCode: false,
      timeout: 30_000,
    },
  );
  const insightsPayload =
    insightsResponse.status() === 200 ? await insightsResponse.json() : null;
  const insights = insightsPayload?.data;
  record(
    "model_insights_api_uses_completed_30_day_window",
    insights?.status === "available" &&
      insights?.window?.completed === true &&
      insights?.activity?.daily?.length === 30,
    JSON.stringify(insights?.window ?? {}),
  );
  record(
    "model_insights_api_exposes_only_safe_app_fields",
    (insights?.apps ?? []).every(
      (app) =>
        Object.keys(app).sort().join(",") ===
          "categories,id,name,requests,totalTokens,url" &&
        /^https:\/\//.test(app.url),
    ),
    JSON.stringify(insights?.apps ?? []),
  );

  const insightsPage = await context.newPage();
  await insightsPage.goto(`${baseUrl}/models/openai/gpt-4.1-mini`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  const insightsDetail = insightsPage.locator(
    '[data-model-detail-id="openai/gpt-4.1-mini"]',
  );
  await insightsDetail.waitFor({ state: "visible" });
  const appsSection = insightsDetail.locator("#apps");
  const activitySection = insightsDetail.locator("#activity");
  await appsSection.waitFor({ state: "visible" });
  await activitySection.waitFor({ state: "visible" });
  await insightsPage.waitForFunction(
    () => {
      const activity = document.querySelector("#activity");
      return Boolean(
        activity &&
          !/Loading persisted model activity|正在读取已持久化的模型活动/i.test(
            activity.textContent ?? "",
          ),
      );
    },
    undefined,
    { timeout: 60_000 },
  );
  const expectedRequests = insights?.activity?.requests ?? 0;
  const activityText = await activitySection.innerText();
  record(
    "activity_page_matches_persisted_request_total",
    expectedRequests === 0
      ? /No persisted requests|没有已持久化请求/i.test(activityText)
      : activityText.includes(expectedRequests.toLocaleString()),
    activityText,
  );
  record(
    "activity_chart_only_renders_for_nonzero_series",
    (await activitySection.locator('[aria-label="Daily model requests"]').count()) ===
      (expectedRequests > 0 ? 1 : 0),
    `requests=${expectedRequests}`,
  );
  const publicAppHrefs = await appsSection
    .locator('a[target="_blank"]')
    .evaluateAll((links) =>
      links.map((link) => link.getAttribute("href") ?? ""),
    );
  record(
    "apps_page_only_links_https_verified_apps",
    publicAppHrefs.every((href) => href.startsWith("https://")),
    publicAppHrefs.join(" | "),
  );
  const modelInsightNav = insightsDetail.getByRole("navigation", {
    name: /Model detail navigation|模型详情导航/i,
  });
  record(
    "apps_and_activity_navigation_are_shareable",
    (await modelInsightNav.locator('a[href="#apps"]').count()) === 1 &&
      (await modelInsightNav.locator('a[href="#activity"]').count()) === 1,
  );
  await insightsPage.close();

  record(
    "sources_identify_public_routing_catalog_snapshot",
    await hasVisibleText(
      sources,
      /Public routing catalog snapshot|公开路由目录快照/i,
    ),
  );

  const copyButton = detail.getByRole("button", {
    name: /Copy model ID|复制模型 ID/i,
  });
  await copyButton.click();
  const clipboardText = await page.evaluate(() =>
    navigator.clipboard.readText(),
  );
  record(
    "copy_button_copies_exact_model_id",
    clipboardText === "deepgram/aura-2",
  );

  const descriptionButton = detail
    .locator(".discovery-model-description button")
    .first();
  if ((await descriptionButton.count()) > 0) {
    const before = await descriptionButton.textContent();
    await descriptionButton.click();
    const after = await descriptionButton.textContent();
    record(
      "description_expand_control_changes_state",
      Boolean(before && after && before.trim() !== after.trim()),
    );
  } else {
    record("short_description_needs_no_expand_control", true);
  }

  const compareLink = detail.locator('a[href^="/compare"]').first();
  const compareHref = await compareLink.getAttribute("href");
  const compareUrl = compareHref ? new URL(compareHref, baseUrl) : null;
  record(
    "compare_link_stays_inside_product",
    compareUrl?.pathname === "/compare",
    compareHref ?? "missing compare link",
  );
  record(
    "compare_link_selects_exact_model",
    compareUrl?.searchParams.get("models") === "deepgram/aura-2",
    compareHref ?? "missing compare link",
  );

  const quickStartAction = detail
    .locator('.discovery-model-detail-actions a[href="#quick-start"]')
    .first();
  record(
    "quick_start_action_is_shareable_internal_anchor",
    (await quickStartAction.count()) === 1,
  );
  await quickStartAction.click();
  await page.waitForFunction(() => window.location.hash === "#quick-start");
  record(
    "quick_start_action_reveals_real_capability_section",
    await page.locator("#quick-start").isVisible(),
  );

  const quickStart = detail.locator('[data-model-quick-start="true"]');
  await quickStart.waitFor({ state: "visible" });
  const quickStartText = await quickStart.innerText();
  record(
    "discovery_only_quick_start_states_non_executable",
    /Runtime support (?:unavailable|is planned)|运行时支持(?:不可用|尚在计划中)/i.test(
      quickStartText,
    ),
  );
  record(
    "discovery_only_quick_start_has_no_fabricated_request",
    (await quickStart.locator("pre, code").count()) === 0,
  );
  record(
    "discovery_only_quick_start_has_internal_recovery",
    (await quickStart.locator('a[href^="/dashboard"]').count()) > 0,
  );

  const performanceNav = detail
    .getByRole("navigation", {
      name: /Model detail navigation|模型详情导航/i,
    })
    .locator('a[href="#performance"]')
    .first();
  record(
    "performance_navigation_is_shareable_anchor",
    (await performanceNav.getAttribute("href")) === "#performance",
  );
  await performanceNav.click();
  await page.waitForFunction(() => window.location.hash === "#performance");
  await page.waitForFunction(
    () => {
      const section = document.querySelector("#performance");
      return Boolean(
        section &&
        section.getBoundingClientRect().top < window.innerHeight &&
        section.getBoundingClientRect().bottom > 0,
      );
    },
    undefined,
    { timeout: 15_000 },
  );
  record(
    "performance_side_navigation_marks_active_section",
    (await performanceNav.getAttribute("aria-current")) === "location",
  );
  record(
    "performance_navigation_updates_url_hash",
    new URL(page.url()).hash === "#performance",
    page.url(),
  );

  await page.goto(`${baseUrl}/models/deepgram/aura-2#voices`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  await page
    .locator('[data-model-detail-id="deepgram/aura-2"] #voices')
    .waitFor({ state: "visible" });
  record(
    "voices_hash_survives_direct_navigation",
    new URL(page.url()).hash === "#voices",
    page.url(),
  );

  const internalLinkFailures = await checkInternalLinks(context, page, detail);
  record(
    "all_detail_internal_links_avoid_http_errors",
    internalLinkFailures.length === 0,
    internalLinkFailures.join(" | "),
  );

  const allModelsLink = detail
    .getByRole("navigation", {
      name: /Model detail navigation|模型详情导航/i,
    })
    .getByRole("link", { name: /All models|全部模型/i });
  await Promise.all([
    page.waitForURL((url) => url.pathname === "/models", {
      timeout: 60_000,
    }),
    allModelsLink.click(),
  ]);
  await page.locator(".model-directory").waitFor({ state: "visible" });
  record(
    "all_models_link_returns_to_directory",
    new URL(page.url()).pathname === "/models",
  );

  record(
    "detail_flow_has_no_page_errors",
    pageErrors.length === 0,
    pageErrors.join(" | "),
  );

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
        directory_models: directoryCount,
        model: "deepgram/aura-2",
        object: "models_detail_browser_smoke",
        official_voices: voiceCount,
        status: "passed",
        url: `${baseUrl}/models/deepgram/aura-2`,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}

async function checkInternalLinks(context, page, root) {
  const hrefs = await root
    .locator('a[href^="/"]')
    .evaluateAll((links) =>
      Array.from(
        new Set(
          links
            .map((link) => link.getAttribute("href"))
            .filter((href) => typeof href === "string" && href.length > 0),
        ),
      ),
    );
  const failures = [];

  for (const href of hrefs) {
    const response = await context.request.get(new URL(href, page.url()).href, {
      failOnStatusCode: false,
      timeout: 30_000,
    });
    if (response.status() >= 400) {
      failures.push(`${href} -> ${response.status()}`);
    }
  }

  return failures;
}

async function hasVisibleText(locator, pattern) {
  if ((await locator.count()) === 0) return false;
  const text = await locator.first().innerText();
  return pattern.test(text);
}

function record(name, passed, detail = "") {
  assertions.push({ detail, name, passed: Boolean(passed) });
}

async function sectionsFollowOrder(root, sectionIds) {
  const order = await readSectionOrder(root, sectionIds);
  return (
    order.length === sectionIds.length &&
    order.every((sectionId, index) => sectionId === sectionIds[index])
  );
}

async function readSectionOrder(root, sectionIds) {
  return root.evaluate(
    (element, ids) =>
      Array.from(element.querySelectorAll(ids.map((id) => `#${id}`).join(",")))
        .sort((left, right) => {
          const position = left.compareDocumentPosition(right);
          return position & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
        })
        .map((section) => section.id),
    sectionIds,
  );
}

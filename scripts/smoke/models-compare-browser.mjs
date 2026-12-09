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

if (!existsSync(chromePath)) {
  throw new Error(`Chrome executable not found: ${chromePath}`);
}

const modelIds = ["moonshotai/kimi-k3", "meta/muse-spark-1.1"];
const maxSelectionModelIds = [
  ...modelIds,
  "deepgram/aura-2",
  "aion-labs/aion-2.0",
];
const searchedModelId = "deepgram/aura-2";
const assertions = [];
const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
});
let smokeError = null;

try {
  await runViewportQa(browser, "desktop", {
    height: 1000,
    width: 1440,
  });
  await runViewportQa(browser, "mobile", {
    height: 844,
    width: 390,
  });
  await runMaxSelectionQa(browser);

  const page = await browser.newPage();
  await page.setViewportSize({ height: 1000, width: 1440 });
  page.setDefaultTimeout(60_000);

  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto(
    `${baseUrl}/compare?models=${encodeURIComponent(modelIds.join(","))}`,
    {
      timeout: 60_000,
      waitUntil: "domcontentloaded",
    },
  );
  await waitForComparedModels(page, modelIds);
  await waitForHydration(page, '[data-compare-action="remove"]');

  const initialPickerCount = await page
    .locator("[data-compare-picker-model-id]")
    .count();
  check(
    "picker_does_not_render_the_entire_catalog_by_default",
    initialPickerCount <= 28,
    `rendered ${initialPickerCount} picker rows`,
  );
  check(
    "compact_compare_header_has_no_unrelated_cta_wall",
    (await page.locator(".compare-page-header .button-link").count()) === 0,
  );

  check(
    "query_restores_two_exact_models",
    arraysEqual(await readComparedModelIds(page), modelIds),
    await summarizeComparison(page),
  );
  check(
    "selection_summary_reports_two_models",
    (await page.locator(".compare-selection-summary").innerText()).includes(
      "2",
    ),
  );
  check(
    "unmeasured_provider_metrics_are_not_rendered_as_zero",
    !(await page.locator(".compare-grid").innerText()).includes("0ms"),
  );

  const detailLinks = page.locator(
    '.compare-card[data-compare-model-id] a[href^="/models/"]',
  );
  check(
    "each_model_has_an_internal_detail_link",
    (await detailLinks.count()) === modelIds.length,
    `received ${await detailLinks.count()} detail links`,
  );
  for (const href of await detailLinks.evaluateAll((links) =>
    links.map((link) => link.getAttribute("href")),
  )) {
    const response = await page.request.get(new URL(href, baseUrl).toString());
    check(
      `detail_link_is_reachable_${href}`,
      response.ok(),
      `${response.status()} ${href}`,
    );
  }

  await page
    .locator(
      `.compare-card[data-compare-model-id="${modelIds[0]}"] [data-compare-action="remove"]`,
    )
    .click();
  await waitForComparedModels(page, [modelIds[1]]);
  check(
    "remove_updates_query_to_remaining_model",
    new URL(page.url()).searchParams.get("models") === modelIds[1],
    page.url(),
  );

  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForComparedModels(page, [modelIds[1]]);
  await waitForHydration(page, "[data-compare-picker-search]");
  await revealPickerModel(page, modelIds[0]);
  check(
    "single_model_query_survives_reload",
    arraysEqual(await readComparedModelIds(page), [modelIds[1]]),
  );

  await page
    .locator(`[data-compare-picker-model-id="${modelIds[0]}"] input`)
    .check();
  await waitForComparedModels(page, [modelIds[1], modelIds[0]]);
  check(
    "picker_adds_a_second_real_model",
    new URL(page.url()).searchParams
      .get("models")
      ?.split(",")
      .every((modelId) => modelIds.includes(modelId)) === true,
    page.url(),
  );

  await page.locator('[data-compare-action="clear"]').click();
  await waitForComparedModels(page, []);
  check(
    "clear_preserves_explicit_empty_query",
    new URL(page.url()).searchParams.has("models") &&
      new URL(page.url()).searchParams.get("models") === "",
    page.url(),
  );

  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForComparedModels(page, []);
  await waitForHydration(page, "[data-compare-picker-search]");
  await revealPickerModel(page, modelIds[0]);
  check(
    "empty_comparison_survives_reload",
    (await page.locator(".compare-card").count()) === 0,
  );

  await page.goto(`${baseUrl}/models`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  const modelsCompareLink = page.locator(".model-directory-compare");
  await modelsCompareLink.waitFor({ state: "visible" });
  await waitForHydration(page, ".model-directory-compare");
  check(
    "models_directory_compare_entry_is_internal",
    new URL(await modelsCompareLink.getAttribute("href"), baseUrl).pathname ===
      "/compare",
  );
  await Promise.all([
    page.waitForURL((url) => url.pathname === "/compare", {
      timeout: 60_000,
    }),
    modelsCompareLink.click(),
  ]);
  await page.waitForFunction(
    () => document.querySelectorAll("[data-compare-model-id]").length >= 2,
    undefined,
    { timeout: 60_000 },
  );
  check(
    "models_directory_compare_entry_opens_multi_model_comparison",
    (await page.locator("[data-compare-model-id]").count()) >= 2,
  );
  check(
    "default_comparison_does_not_invent_zero_performance",
    !(await page.locator(".compare-grid").innerText()).includes("0ms") &&
      !(await page.locator(".compare-grid").innerText()).includes("0.0%"),
  );

  await page.goto(`${baseUrl}/models/${modelIds[0]}`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  const detailCompareLink = page.locator(
    `a[href="/compare?models=${modelIds[0].replace("/", "%2F")}"]`,
  );
  await detailCompareLink.waitFor({ state: "visible" });
  await waitForHydration(
    page,
    `a[href="/compare?models=${modelIds[0].replace("/", "%2F")}"]`,
  );
  await Promise.all([
    page.waitForURL((url) => url.pathname === "/compare", {
      timeout: 60_000,
    }),
    detailCompareLink.click(),
  ]);
  await waitForComparedModels(page, [modelIds[0]]);
  check(
    "model_detail_compare_handoff_keeps_model_identity",
    new URL(page.url()).searchParams.get("models") === modelIds[0],
    page.url(),
  );

  await revealPickerModel(page, modelIds[1]);
  await page
    .locator(`[data-compare-picker-model-id="${modelIds[1]}"] input`)
    .check();
  await waitForComparedModels(page, modelIds);
  check(
    "detail_handoff_reaches_two_model_comparison",
    arraysEqual(await readComparedModelIds(page), modelIds),
    await summarizeComparison(page),
  );
  check(
    "compare_interactions_raise_no_page_errors",
    pageErrors.length === 0,
    pageErrors.join(" | "),
  );

  console.log(
    JSON.stringify(
      {
        assertions: assertions.length,
        browser: "system_chrome",
        models: modelIds,
        object: "models_compare_browser_gate",
        status: "passed",
        url: `${baseUrl}/compare`,
      },
      null,
      2,
    ),
  );
} catch (error) {
  smokeError = error;
} finally {
  await Promise.race([
    browser.close(),
    new Promise((resolve) => setTimeout(resolve, 5_000)),
  ]);
}

if (smokeError) {
  console.error(
    JSON.stringify(
      {
        assertions_passed: assertions.length,
        error:
          smokeError instanceof Error ? smokeError.message : String(smokeError),
        object: "models_compare_browser_gate",
        status: "failed",
      },
      null,
      2,
    ),
  );
  process.exit(1);
}

function check(name, passed, detail = "") {
  if (!passed) {
    throw new Error(`${name}${detail ? `: ${detail}` : ""}`);
  }
  assertions.push(name);
}

async function runViewportQa(browserInstance, label, viewport) {
  const page = await browserInstance.newPage();
  await page.setViewportSize(viewport);
  page.setDefaultTimeout(60_000);

  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  try {
    await page.goto(
      `${baseUrl}/compare?models=${encodeURIComponent(modelIds.join(","))}`,
      {
        timeout: 60_000,
        waitUntil: "domcontentloaded",
      },
    );
    await waitForComparedModels(page, modelIds);
    await waitForHydration(page, "[data-compare-picker-search]");

    const defaultPickerCount = await page
      .locator("[data-compare-picker-model-id]")
      .count();
    check(
      `${label}_default_picker_is_capped_to_24_plus_selected`,
      defaultPickerCount <= 24 + modelIds.length,
      `rendered ${defaultPickerCount} picker rows`,
    );

    const layout = await readCompareLayout(page);
    check(
      `${label}_two_compare_cards_fill_the_grid_width`,
      layout.cardCount === 2 &&
        layout.horizontalCoverage >= layout.gridWidth - 2,
      JSON.stringify(layout),
    );
    check(
      `${label}_compare_card_columns_match_the_viewport`,
      label === "mobile"
        ? layout.cards.every((card) => card.width >= layout.gridWidth * 0.95) &&
            layout.cards[0].top < layout.cards[1].top
        : layout.cards.every((card) => card.width >= layout.gridWidth * 0.45) &&
            Math.abs(layout.cards[0].top - layout.cards[1].top) <= 1,
      JSON.stringify(layout),
    );
    check(
      `${label}_page_has_no_horizontal_overflow`,
      await hasNoHorizontalOverflow(page),
      await summarizeOverflow(page),
    );

    await tabTo(page, "[data-compare-picker-search]");
    check(
      `${label}_keyboard_tab_reaches_picker_search`,
      await activeElementMatches(page, "[data-compare-picker-search]"),
    );
    await tabTo(page, "[data-compare-picker-model-id] input");
    check(
      `${label}_keyboard_tab_reaches_picker_candidate`,
      await activeElementMatches(page, "[data-compare-picker-model-id] input"),
    );

    const searchInput = page.locator("[data-compare-picker-search]");
    await searchInput.fill(searchedModelId);
    const searchedModel = page.locator(
      `[data-compare-picker-model-id="${searchedModelId}"]`,
    );
    await searchedModel.waitFor({ state: "visible" });

    const exactSearchState = await readPickerState(page);
    check(
      `${label}_exact_search_reveals_the_requested_model`,
      exactSearchState.unselectedIds.length === 1 &&
        exactSearchState.unselectedIds[0] === searchedModelId,
      JSON.stringify(exactSearchState),
    );
    check(
      `${label}_selected_models_remain_visible_during_search`,
      arraysEqual(exactSearchState.selectedIds, modelIds),
      JSON.stringify(exactSearchState),
    );

    await searchInput.fill("definitely-no-such-model-qa");
    await page.waitForFunction(
      (selectedCount) =>
        document.querySelectorAll("[data-compare-picker-model-id]").length ===
        selectedCount,
      modelIds.length,
      { timeout: 60_000 },
    );
    const selectedNoMatchState = await readPickerState(page);
    check(
      `${label}_no_match_search_keeps_only_selected_models`,
      arraysEqual(selectedNoMatchState.selectedIds, modelIds) &&
        selectedNoMatchState.unselectedIds.length === 0,
      JSON.stringify(selectedNoMatchState),
    );

    await page.goto(`${baseUrl}/compare?models=`, {
      timeout: 60_000,
      waitUntil: "domcontentloaded",
    });
    await waitForComparedModels(page, []);
    await waitForHydration(page, "[data-compare-picker-search]");
    await page
      .locator("[data-compare-picker-search]")
      .fill("definitely-no-such-model-qa");
    await page.locator(".compare-picker-empty").waitFor({ state: "visible" });
    check(
      `${label}_empty_selection_no_match_renders_empty_state`,
      (await page.locator("[data-compare-picker-model-id]").count()) === 0,
    );
    check(
      `${label}_qa_flow_raises_no_page_errors`,
      pageErrors.length === 0,
      pageErrors.join(" | "),
    );
  } finally {
    await page.close();
  }
}

async function runMaxSelectionQa(browserInstance) {
  const page = await browserInstance.newPage();
  page.setDefaultTimeout(60_000);

  try {
    await page.goto(
      `${baseUrl}/compare?models=${encodeURIComponent(maxSelectionModelIds.join(","))}`,
      {
        timeout: 60_000,
        waitUntil: "domcontentloaded",
      },
    );
    await waitForComparedModels(page, maxSelectionModelIds);
    await waitForHydration(page, "[data-compare-picker-search]");

    check(
      "four_model_query_restores_the_exact_maximum_selection",
      arraysEqual(await readComparedModelIds(page), maxSelectionModelIds),
      await summarizeComparison(page),
    );

    const disabledCandidate = page.locator(
      "[data-compare-picker-model-id] input:disabled",
    );
    check(
      "maximum_selection_disables_unselected_candidates",
      (await disabledCandidate.count()) > 0,
      `disabled candidates: ${await disabledCandidate.count()}`,
    );
  } finally {
    await page.close();
  }
}

async function waitForComparedModels(page, expectedIds) {
  await page.waitForFunction(
    (ids) => {
      const renderedIds = Array.from(
        document.querySelectorAll("[data-compare-model-id]"),
      ).map((element) => element.getAttribute("data-compare-model-id"));
      return JSON.stringify(renderedIds) === JSON.stringify(ids);
    },
    expectedIds,
    { timeout: 60_000 },
  );
}

async function waitForHydration(page, selector) {
  await page.waitForFunction(
    (targetSelector) => {
      const element = document.querySelector(targetSelector);
      return (
        element &&
        Object.keys(element).some((key) => key.startsWith("__reactProps$"))
      );
    },
    selector,
    { timeout: 60_000 },
  );
}

async function readComparedModelIds(page) {
  return page
    .locator("[data-compare-model-id]")
    .evaluateAll((cards) =>
      cards.map((card) => card.getAttribute("data-compare-model-id")),
    );
}

async function revealPickerModel(page, modelId) {
  const modelPicker = page.locator(
    `[data-compare-picker-model-id="${modelId}"] input`,
  );

  if ((await modelPicker.count()) > 0) {
    return;
  }

  await page.locator("[data-compare-picker-search]").fill(modelId);
  await modelPicker.waitFor({ state: "visible" });
}

async function summarizeComparison(page) {
  return JSON.stringify({
    models: await readComparedModelIds(page),
    url: page.url(),
  });
}

async function readCompareLayout(page) {
  return page.locator(".compare-grid").evaluate((grid) => {
    const gridRect = grid.getBoundingClientRect();
    const cards = Array.from(grid.querySelectorAll(".compare-card")).map(
      (card) => {
        const rect = card.getBoundingClientRect();

        return {
          left: rect.left,
          right: rect.right,
          top: rect.top,
          width: rect.width,
        };
      },
    );

    return {
      cardCount: cards.length,
      cards,
      gridWidth: gridRect.width,
      horizontalCoverage:
        cards.length > 0
          ? Math.max(...cards.map((card) => card.right)) -
            Math.min(...cards.map((card) => card.left))
          : 0,
    };
  });
}

async function readPickerState(page) {
  return page
    .locator("[data-compare-picker-model-id]")
    .evaluateAll((models) => {
      const state = {
        selectedIds: [],
        unselectedIds: [],
      };

      for (const model of models) {
        const modelId = model.getAttribute("data-compare-picker-model-id");
        const bucket =
          model.getAttribute("data-selected") === "true"
            ? state.selectedIds
            : state.unselectedIds;

        bucket.push(modelId);
      }

      return state;
    });
}

async function hasNoHorizontalOverflow(page) {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth <=
      document.documentElement.clientWidth + 1,
  );
}

async function summarizeOverflow(page) {
  return page.evaluate(() =>
    JSON.stringify({
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }),
  );
}

async function tabTo(page, selector, maxTabs = 60) {
  for (let index = 0; index < maxTabs; index += 1) {
    await page.keyboard.press("Tab");

    if (await activeElementMatches(page, selector)) {
      return;
    }
  }

  throw new Error(
    `keyboard_tab_did_not_reach_${selector}: ${await activeElementSummary(page)}`,
  );
}

async function activeElementMatches(page, selector) {
  return page.evaluate(
    (targetSelector) =>
      document.activeElement?.matches(targetSelector) ?? false,
    selector,
  );
}

async function activeElementSummary(page) {
  return page.evaluate(() => {
    const active = document.activeElement;

    return JSON.stringify({
      className: active?.className ?? null,
      dataComparePickerModelId:
        active
          ?.closest("[data-compare-picker-model-id]")
          ?.getAttribute("data-compare-picker-model-id") ?? null,
      dataComparePickerSearch:
        active?.hasAttribute("data-compare-picker-search") ?? false,
      tagName: active?.tagName ?? null,
    });
  });
}

function arraysEqual(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

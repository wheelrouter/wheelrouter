import { existsSync } from "node:fs";
import { createRequire } from "node:module";

import { resolvePlaywrightModule } from "./resolve-playwright-module.mjs";

const baseUrl = (process.env.SMOKE_BASE_URL ?? "http://127.0.0.1:3000").replace(
  /\/$/,
  "",
);
const chromePath =
  process.env.PLAYWRIGHT_CHROME_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const runtimeRequire = createRequire(import.meta.url);
const { chromium } = runtimeRequire(resolvePlaywrightModule());

if (!existsSync(chromePath)) {
  throw new Error(`Chrome executable not found: ${chromePath}`);
}

const assertions = [];
const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
});
let smokeError = null;

try {
  const page = await browser.newPage();
  page.setDefaultTimeout(60_000);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: new URL(baseUrl).origin,
  });

  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  await page.goto(`${baseUrl}/models`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });

  const directory = page.locator(".model-directory");
  await directory.waitFor({ state: "visible" });
  await waitForDirectoryHydration(page);
  await page.waitForFunction(
    () => {
      const root = document.querySelector(".model-directory");
      return (
        root?.getAttribute("data-model-catalog-unified") ===
          "discovery-and-callable" &&
        root.querySelectorAll(".model-reference-row[data-model-id]").length > 1
      );
    },
    undefined,
    { timeout: 60_000 },
  );

  const rows = directory.locator(".model-reference-row[data-model-id]");
  const initialCount = await rows.count();
  check(
    "directory_loaded_multiple_real_models",
    initialCount > 1,
    `received ${initialCount} rows`,
  );
  check(
    "directory_uses_live_discovery_catalog",
    (await directory.getAttribute("data-model-catalog-unified")) ===
      "discovery-and-callable",
  );

  const initialModelId = await rows.first().getAttribute("data-model-id");
  const search = directory.locator(".model-directory-search input");
  check(
    "directory_search_is_a_real_search_input",
    (await search.getAttribute("type")) === "search",
  );
  check(
    "first_directory_row_exposes_model_identity",
    Boolean(initialModelId?.includes("/")),
    initialModelId ?? "missing data-model-id",
  );

  await search.focus();
  await page.keyboard.press("Tab");
  check(
    "desktop_toolbar_has_logical_keyboard_focus_order",
    await page.evaluate(() =>
      document.activeElement?.matches(".model-directory-sort select"),
    ),
  );

  await search.fill(initialModelId);
  await waitForRowCount(page, 1);
  check(
    "search_narrows_directory_to_exact_model_id",
    (await rows.count()) === 1 &&
      (await rows.first().getAttribute("data-model-id")) === initialModelId,
    await summarizeRows(rows),
  );
  await search.fill("");
  await waitForRowCount(page, initialCount);
  check(
    "clearing_search_restores_directory",
    (await rows.count()) === initialCount,
  );

  const modalityTabs = directory.locator(
    ".model-directory-modalities button",
  );
  check(
    "output_modality_navigation_has_filter_tabs",
    (await modalityTabs.count()) > 1,
  );
  const modalityCandidate = await findNarrowingModalityTab(
    modalityTabs,
    initialCount,
  );
  check(
    "output_modality_has_a_nonempty_narrowing_tab",
    modalityCandidate !== null,
  );
  await modalityCandidate.locator.click();
  await waitForRowCount(page, modalityCandidate.count);
  check(
    "output_modality_tab_becomes_pressed",
    (await modalityCandidate.locator.getAttribute("aria-pressed")) === "true",
  );
  check(
    "output_modality_tab_count_matches_visible_rows",
    (await rows.count()) === modalityCandidate.count,
    `tab advertised ${modalityCandidate.count}, rendered ${await rows.count()}`,
  );
  check(
    "output_modality_filter_keeps_nonempty_subset",
    modalityCandidate.count > 0 && modalityCandidate.count < initialCount,
  );

  const allModalityTab = modalityTabs.first();
  await allModalityTab.click();
  await waitForRowCount(page, initialCount);
  check(
    "all_output_modalities_restores_directory",
    (await allModalityTab.getAttribute("aria-pressed")) === "true" &&
      (await rows.count()) === initialCount,
  );

  const inputRadios = directory.locator(
    '.model-directory-filters input[name="input-modality"]',
  );
  check(
    "input_modality_sidebar_has_specific_choices",
    (await inputRadios.count()) > 0,
  );
  const inputCandidate = await findNarrowingInputModality(
    page,
    inputRadios,
    rows,
    initialCount,
  );
  check(
    "input_modality_has_a_nonempty_narrowing_choice",
    inputCandidate !== null,
  );
  check(
    "input_modality_choice_is_checked",
    await inputCandidate.locator.isChecked(),
  );
  check(
    "input_modality_filter_changes_visible_rows",
    inputCandidate.count > 0 && inputCandidate.count < initialCount,
    `filtered count ${inputCandidate.count}, initial count ${initialCount}`,
  );

  await inputCandidate.locator.uncheck();
  await waitForRowCount(page, initialCount);
  check(
    "clearing_input_modalities_restores_directory",
    !(await inputCandidate.locator.isChecked()) &&
      (await rows.count()) === initialCount,
  );

  const sort = directory.locator(".model-directory-sort select");
  await sort.selectOption("context");
  check(
    "sort_control_accepts_context_order",
    (await sort.inputValue()) === "context",
  );
  const contextValues = await rows
    .locator(".model-reference-actions > strong")
    .evaluateAll((elements) =>
      elements.map((element) => element.textContent?.trim() ?? ""),
    );
  const parsedContexts = contextValues.map(parseCompactContext);
  check(
    "context_sort_renders_descending_model_rows",
    isNonIncreasing(parsedContexts),
    contextValues.slice(0, 12).join(" | "),
  );

  const displayButtons = directory.locator(
    ".model-directory-display button",
  );
  check(
    "directory_has_list_and_table_display_controls",
    (await displayButtons.count()) === 2,
  );
  const listButton = displayButtons.first();
  const tableButton = displayButtons.nth(1);
  await tableButton.focus();
  await page.keyboard.press("Enter");
  await directory
    .locator('.model-reference-list[data-model-display="table"]')
    .waitFor({ state: "visible" });
  check(
    "keyboard_activates_table_directory_display",
    (await tableButton.getAttribute("aria-pressed")) === "true" &&
      (await listButton.getAttribute("aria-pressed")) === "false",
  );
  check(
    "table_display_preserves_filtered_model_rows",
    (await rows.count()) === initialCount,
  );
  await listButton.click();
  await directory
    .locator('.model-reference-list[data-model-display="list"]')
    .waitFor({ state: "visible" });
  check(
    "list_control_restores_directory_display",
    (await listButton.getAttribute("aria-pressed")) === "true" &&
      (await tableButton.getAttribute("aria-pressed")) === "false",
  );

  const copyTargetRow = rows.first();
  const copyTargetModelId = await copyTargetRow.getAttribute("data-model-id");
  const copyButton = copyTargetRow
    .locator(".model-directory-row-tools button")
    .first();
  await copyButton.click();
  const copyStatus = copyTargetRow.locator(
    '.model-directory-copy-status[role="status"]',
  );
  await copyStatus.waitFor({ state: "visible" });
  check(
    "copy_action_writes_exact_model_id",
    (await page.evaluate(() => navigator.clipboard.readText())) ===
      copyTargetModelId,
    copyTargetModelId ?? "missing data-model-id",
  );
  check(
    "copy_action_exposes_accessible_success_feedback",
    (await copyStatus.innerText()).trim().length > 0 &&
      (await copyStatus.getAttribute("class"))?.includes("is-copied"),
    await copyStatus.innerText(),
  );

  const sampledDetailLinks = await rows
    .locator(".model-reference-title a")
    .evaluateAll((links) =>
      links.slice(0, 20).map((link) => link.getAttribute("href")),
    );
  check(
    "sampled_model_titles_use_internal_detail_routes",
    sampledDetailLinks.length > 0 &&
      sampledDetailLinks.every(
        (href) =>
          typeof href === "string" &&
          /^\/models\/[^/?#]+\/[^?#]+/.test(href) &&
          !href.startsWith("//"),
      ),
    sampledDetailLinks.join(" | "),
  );

  const targetRow = rows.first();
  const targetModelId = await targetRow.getAttribute("data-model-id");
  const targetDetailLink = targetRow
    .locator(".model-reference-title a")
    .first();
  const targetDetailHref = await targetDetailLink.getAttribute("href");
  check(
    "selected_model_has_internal_detail_link",
    Boolean(targetModelId && targetDetailHref),
    `${targetModelId ?? "missing id"} -> ${targetDetailHref ?? "missing href"}`,
  );
  await Promise.all([
    page.waitForURL(
      (url) =>
        url.origin === new URL(baseUrl).origin &&
        url.pathname === new URL(targetDetailHref, baseUrl).pathname,
      { timeout: 60_000 },
    ),
    targetDetailLink.click(),
  ]);
  const detail = page.locator("[data-model-detail-id]");
  await detail.waitFor({ state: "visible" });
  check(
    "internal_detail_link_opens_matching_model",
    (await detail.getAttribute("data-model-detail-id")) === targetModelId,
    `${await detail.getAttribute("data-model-detail-id")} !== ${targetModelId}`,
  );
  check(
    "detail_navigation_stays_on_local_origin",
    new URL(page.url()).origin === new URL(baseUrl).origin,
    page.url(),
  );

  await page.goto(`${baseUrl}/models`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  await page.locator(".model-directory").waitFor({ state: "visible" });
  await waitForDirectoryHydration(page);
  const compareLink = page.locator(".model-directory-compare");
  const compareHref = await compareLink.getAttribute("href");
  check(
    "compare_entry_uses_internal_compare_route",
    typeof compareHref === "string" &&
      new URL(compareHref, baseUrl).origin === new URL(baseUrl).origin &&
      new URL(compareHref, baseUrl).pathname === "/compare",
    compareHref ?? "missing href",
  );
  await Promise.all([
    page.waitForURL((url) => url.pathname === "/compare", {
      timeout: 60_000,
    }),
    compareLink.click(),
  ]);
  check(
    "compare_entry_opens_compare_surface",
    new URL(page.url()).pathname === "/compare",
    page.url(),
  );
  check(
    "browser_interactions_raise_no_page_errors",
    pageErrors.length === 0,
    pageErrors.join(" | "),
  );
  check(
    "browser_interactions_log_no_console_errors",
    consoleErrors.length === 0,
    consoleErrors.join(" | "),
  );

  const mobilePage = await browser.newPage({
    viewport: { height: 844, width: 390 },
  });
  mobilePage.setDefaultTimeout(60_000);
  const mobilePageErrors = [];
  const mobileConsoleErrors = [];
  mobilePage.on("pageerror", (error) => mobilePageErrors.push(error.message));
  mobilePage.on("console", (message) => {
    if (message.type() === "error") mobileConsoleErrors.push(message.text());
  });
  await mobilePage.goto(`${baseUrl}/models`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  const mobileDirectory = mobilePage.locator(".model-directory");
  await mobileDirectory.waitFor({ state: "visible" });
  await waitForDirectoryHydration(mobilePage);
  const mobileRows = mobileDirectory.locator(
    ".model-reference-row[data-model-id]",
  );
  await mobilePage.waitForFunction(
    () =>
      document.querySelectorAll(
        ".model-directory .model-reference-row[data-model-id]",
      ).length > 1,
  );
  const mobileInitialCount = await mobileRows.count();
  const mobileFilterToggle = mobileDirectory.locator(
    ".model-directory-filter-toggle",
  );
  const mobileFilters = mobileDirectory.locator("#model-directory-filters");
  const mobileActiveCount = mobileFilterToggle.locator(
    ".model-directory-filter-count",
  );
  check(
    "mobile_filter_toggle_is_visible",
    await mobileFilterToggle.isVisible(),
  );
  check(
    "mobile_filters_are_collapsed_by_default",
    (await mobileFilterToggle.getAttribute("aria-expanded")) === "false" &&
      !(await mobileFilters.isVisible()),
  );
  check(
    "mobile_active_filter_count_starts_at_zero",
    (await mobileActiveCount.innerText()).trim() === "0",
  );
  await mobileFilterToggle.click();
  await mobilePage.waitForTimeout(250);
  if ((await mobileFilterToggle.getAttribute("aria-expanded")) !== "true") {
    await mobileFilterToggle.click();
  }
  await mobileFilters.waitFor({ state: "visible" });
  check(
    "mobile_filter_toggle_expands_sidebar",
    (await mobileFilterToggle.getAttribute("aria-expanded")) === "true" &&
      (await mobileFilters.isVisible()),
  );
  const mobileInputChoices = mobileFilters.locator(
    'input[name="input-modality"]',
  );
  const mobileInputCandidate = await findNarrowingInputModality(
    mobilePage,
    mobileInputChoices,
    mobileRows,
    mobileInitialCount,
  );
  check(
    "mobile_input_filter_has_a_nonempty_narrowing_choice",
    mobileInputCandidate !== null,
  );
  check(
    "mobile_active_filter_count_updates",
    (await mobileActiveCount.innerText()).trim() === "1",
  );

  await mobileFilters.locator(".model-directory-reset").click();
  await waitForRowCount(mobilePage, mobileInitialCount);
  await mobileFilters.waitFor({ state: "hidden" });
  check(
    "mobile_reset_clears_and_collapses_filters",
    (await mobileFilterToggle.getAttribute("aria-expanded")) === "false" &&
      (await mobileActiveCount.innerText()).trim() === "0" &&
      !(await mobileInputCandidate.locator.isChecked()),
  );
  check(
    "mobile_reset_returns_to_complete_results",
    (await mobileRows.count()) === mobileInitialCount &&
      (await mobilePage.evaluate(
        () => document.activeElement?.id === "model-directory-results",
      )),
  );
  check(
    "mobile_interactions_raise_no_page_errors",
    mobilePageErrors.length === 0,
    mobilePageErrors.join(" | "),
  );
  check(
    "mobile_interactions_log_no_console_errors",
    mobileConsoleErrors.length === 0,
    mobileConsoleErrors.join(" | "),
  );
  check(
    "mobile_390px_directory_has_no_horizontal_overflow",
    await mobilePage.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    await summarizeHorizontalOverflow(mobilePage),
  );
  await mobilePage.close();

  console.log(
    JSON.stringify(
      {
        assertions: assertions.length,
        browser: "system_chrome",
        initial_models: initialCount,
        input_filter_models: inputCandidate.count,
        mobile_initial_models: mobileInitialCount,
        mobile_input_filter_models: mobileInputCandidate.count,
        object: "models_directory_interactions_browser_gate",
        output_filter_models: modalityCandidate.count,
        status: "passed",
        url: `${baseUrl}/models`,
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
        object: "models_directory_interactions_browser_gate",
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

async function findNarrowingModalityTab(tabs, initialCount) {
  const tabCount = await tabs.count();
  for (let index = 1; index < tabCount; index += 1) {
    const locator = tabs.nth(index);
    const count = parseCount(await locator.locator("span").innerText());
    if (count > 0 && count < initialCount) return { count, locator };
  }
  return null;
}

async function findNarrowingInputModality(
  page,
  radios,
  rows,
  initialCount,
) {
  const radioCount = await radios.count();
  for (let index = 0; index < radioCount; index += 1) {
    const locator = radios.nth(index);
    await locator.check();
    await page.waitForTimeout(100);
    const count = await rows.count();
    if (count > 0 && count < initialCount) return { count, locator };
    await locator.uncheck();
    await waitForRowCount(page, initialCount);
  }
  return null;
}

function isNonIncreasing(values) {
  return values.every(
    (value, index) => index === 0 || values[index - 1] >= value,
  );
}

function parseCompactContext(value) {
  const normalized = value.replaceAll(",", "").trim().toLowerCase();
  const match = normalized.match(/^([\d.]+)\s*([km])?\b/);
  if (!match) return 0;
  const number = Number(match[1]);
  if (!Number.isFinite(number)) return 0;
  if (match[2] === "m") return number * 1_000_000;
  if (match[2] === "k") return number * 1_000;
  return number;
}

function parseCount(value) {
  const parsed = Number(value.replace(/[^\d]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

async function summarizeRows(rows) {
  return (
    await rows.evaluateAll((elements) =>
      elements
        .slice(0, 10)
        .map((element) => element.getAttribute("data-model-id")),
    )
  ).join(" | ");
}

async function waitForDirectoryHydration(page) {
  await page.waitForFunction(
    (selector) => {
      const element = document.querySelector(selector);
      return (
        element &&
        Object.keys(element).some((key) => key.startsWith("__reactProps$"))
      );
    },
    ".model-directory-display button",
    { timeout: 60_000 },
  );
}

async function waitForRowCount(page, expected) {
  await page.waitForFunction(
    (count) =>
      document.querySelectorAll(
        ".model-directory .model-reference-row[data-model-id]",
      ).length === count,
    expected,
    { timeout: 60_000 },
  );
}

async function summarizeHorizontalOverflow(page) {
  return page.evaluate(() => {
    const viewportWidth = window.innerWidth;
    const selectorSegment = (element) => {
      const id = element.id ? `#${element.id}` : "";
      const classes = [...element.classList]
        .slice(0, 3)
        .map((className) => `.${className}`)
        .join("");
      return `${element.tagName.toLowerCase()}${id}${classes}`;
    };
    const overflowing = [...document.querySelectorAll("body *")]
      .map((element) => {
        const bounds = element.getBoundingClientRect();
        const selector = [element.parentElement?.parentElement, element.parentElement, element]
          .filter(Boolean)
          .map(selectorSegment)
          .join(" > ");
        return {
          right: Math.round(bounds.right),
          selector,
          text: element.textContent?.trim().replaceAll(/\s+/g, " ").slice(0, 28) ?? "",
          width: Math.round(bounds.width),
        };
      })
      .filter(({ right, width }) => right > viewportWidth + 1 || width > viewportWidth + 1)
      .slice(0, 8)
      .map(
        ({ right, selector, text, width }) =>
          `${selector}[width=${width},right=${right},text=${JSON.stringify(text)}]`,
      );
    return `scrollWidth=${document.documentElement.scrollWidth}, innerWidth=${viewportWidth}; ${overflowing.join(" | ")}`;
  });
}

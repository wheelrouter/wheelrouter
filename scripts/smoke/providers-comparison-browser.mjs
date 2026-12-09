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
const pageErrors = [];
const browser = await chromium.launch({ executablePath: chromePath, headless: true });
let smokeError = null;

try {
  const context = await browser.newContext({ viewport: { height: 844, width: 390 } });
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto(`${baseUrl}/providers?locale=en`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  const directory = page.locator(".provider-directory");
  await directory.waitFor({ state: "visible" });
  record(
    "english_directory_copy_is_visible",
    (await directory.getByRole("heading", { name: "Providers", exact: true }).innerText()).trim() === "Providers" &&
      (await directory.getByRole("link", { name: "Compare" }).count()) === 1,
  );
  record(
    "english_directory_has_no_page_overflow_at_390px",
    await hasNoPageOverflow(page),
    await pageOverflowDetail(page),
  );

  const resultCount = directory.locator(".provider-result-count");
  const initialResultCount = parseResultCount(await resultCount.innerText());
  const directorySearch = directory.locator(
    'input[name="providers-directory-search"]',
  );
  await page.waitForFunction(() => {
    const element = document.querySelector(
      'input[name="providers-directory-search"]',
    );
    return Boolean(
      element &&
        Object.keys(element).some((key) => key.startsWith("__reactProps$")),
    );
  });
  await directorySearch.fill("OpenAI");
  await page.waitForFunction(
    (initialCount) => {
      const value = document.querySelector(".provider-result-count")?.textContent;
      const nextCount = Number(value?.match(/^\s*(\d+)/)?.[1]);
      return Number.isFinite(nextCount) && nextCount > 0 && nextCount < initialCount;
    },
    initialResultCount,
  );
  const searchedResultCount = parseResultCount(await resultCount.innerText());
  record(
    "directory_search_narrows_provider_results",
    searchedResultCount > 0 && searchedResultCount < initialResultCount,
    `${searchedResultCount} of ${initialResultCount}`,
  );
  record(
    "directory_search_keeps_matching_provider",
    (await directory.locator(".provider-directory-name").allInnerTexts()).some(
      (name) => name.toLowerCase().includes("openai"),
    ),
  );
  await directorySearch.fill("");
  await expectResultCount(page, initialResultCount);

  const filterToggle = directory.locator("button.provider-mobile-filter");
  await filterToggle.click();
  const filterPanel = directory.locator("#provider-directory-filters");
  record(
    "mobile_filter_panel_opens_and_moves_focus",
    (await filterToggle.getAttribute("aria-expanded")) === "true" &&
      (await isFocused(filterPanel.getByRole("button", { name: "Close filters" }))),
  );
  await filterPanel.getByText("Zero retention", { exact: true }).click();
  await page.waitForFunction(() => {
    const badge = document.querySelector(".provider-mobile-filter-count");
    const value = document.querySelector(".provider-result-count")?.textContent;
    return badge?.textContent?.trim() === "1" && /^\s*\d+/.test(value ?? "");
  });
  const filteredResultCount = parseResultCount(await resultCount.innerText());
  record(
    "directory_filter_updates_results_and_badge",
    filteredResultCount > 0 &&
      filteredResultCount < initialResultCount &&
      (await directory.locator(".provider-mobile-filter-count").innerText()).trim() ===
        "1",
    `${filteredResultCount} of ${initialResultCount}`,
  );
  await filterPanel.getByRole("button", { name: "Close filters" }).click();
  record(
    "mobile_filter_panel_closes_and_restores_focus",
    (await filterToggle.getAttribute("aria-expanded")) === "false" &&
      (await isFocused(filterToggle)),
  );
  await filterToggle.click();
  await directory.getByRole("button", { name: "Clear filters" }).click();
  await expectResultCount(page, initialResultCount);
  await filterPanel.getByRole("button", { name: "Close filters" }).click();

  const providerSort = directory
    .locator(".provider-directory-table thead th")
    .first();
  const providerSortButton = providerSort.getByRole("button");
  await providerSortButton.click();
  record(
    "directory_provider_sort_changes_to_ascending",
    (await providerSort.getAttribute("aria-sort")) === "ascending",
  );
  const ascendingFirstProvider = (
    await directory.locator(".provider-directory-table tbody tr").first().locator("td").first().innerText()
  ).trim();
  await providerSortButton.click();
  const descendingFirstProvider = (
    await directory.locator(".provider-directory-table tbody tr").first().locator("td").first().innerText()
  ).trim();
  record(
    "directory_provider_sort_reverses_results",
    (await providerSort.getAttribute("aria-sort")) === "descending" &&
      descendingFirstProvider !== ascendingFirstProvider,
    `${ascendingFirstProvider} -> ${descendingFirstProvider}`,
  );

  await page.goto(`${baseUrl}/providers?locale=zh-CN`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  await directory.waitFor({ state: "visible" });
  record(
    "chinese_directory_copy_is_visible",
    (await directory.getByRole("heading", { name: "服务商", exact: true }).innerText()).trim() === "服务商" &&
      (await directory.getByRole("link", { name: "比较" }).count()) === 1 &&
      (await directory.locator('input[name="providers-directory-search"]').getAttribute("placeholder")) ===
        "搜索服务商…",
  );
  record(
    "chinese_directory_has_no_page_overflow_at_390px",
    await hasNoPageOverflow(page),
    await pageOverflowDetail(page),
  );

  await page.goto(
    `${baseUrl}/providers/compare?source=openrouter&providers=openai,together&locale=en`,
    { timeout: 60_000, waitUntil: "domcontentloaded" },
  );

  const comparison = page.locator(".provider-comparison-page");
  await comparison.waitFor({ state: "visible" });
  const region = comparison.locator(".provider-comparison-scroll");
  const table = region.locator("table");
  await table.waitFor({ state: "visible" });

  record("comparison_keeps_two_selected_providers", (await comparison.locator("thead .provider-comparison-column").count()) === 2);
  record("comparison_scroll_region_is_named", (await region.getAttribute("role")) === "region" && (await region.getAttribute("aria-label"))?.length > 0);
  record("comparison_scroll_region_is_keyboard_focusable", (await region.getAttribute("tabindex")) === "0");
  record("comparison_table_has_accessible_caption", (await table.locator("caption").innerText()).trim().length > 0);
  record("comparison_overflows_horizontally_on_mobile", await region.evaluate((element) => element.scrollWidth > element.clientWidth));

  const header = table.locator("thead th").nth(1);
  const metric = table.locator("tbody tr:not(.provider-comparison-section) > th").first();
  record("comparison_header_stays_sticky", (await header.evaluate((element) => getComputedStyle(element).position)) === "sticky");
  record("comparison_metric_column_stays_sticky", (await metric.evaluate((element) => getComputedStyle(element).position)) === "sticky");

  await region.focus();
  record("comparison_region_accepts_keyboard_focus", await region.evaluate((element) => document.activeElement === element));
  await region.evaluate((element) => { element.scrollLeft = element.scrollWidth; });
  record("comparison_region_scrolls_horizontally", await region.evaluate((element) => element.scrollLeft > 0));
  record(
    "comparison_has_no_page_overflow_at_390px",
    await hasNoPageOverflow(page),
    await pageOverflowDetail(page),
  );

  const initialProviderNames = await table
    .locator("thead .provider-comparison-column strong")
    .allInnerTexts();
  const changeProvider = table
    .locator(
      "thead .provider-comparison-column button:not(.provider-comparison-remove)",
    )
    .first();
  await waitForReactHydration(page, changeProvider);
  await changeProvider.click();
  const picker = page.getByRole("dialog");
  await picker.waitFor({ state: "visible" });
  const search = picker.locator('input[name="provider-comparison-search"]');
  const allOptions = picker.locator('[data-provider-picker-option="true"]');
  const enabledOptions = picker.locator(
    '[data-provider-picker-option="true"]:not(:disabled)',
  );
  const disabledOptions = picker.locator(
    '[data-provider-picker-option="true"]:disabled',
  );
  record(
    "picker_disables_already_selected_providers",
    (await disabledOptions.count()) === 2,
  );
  record(
    "picker_keeps_multiple_enabled_candidates",
    (await enabledOptions.count()) > 2,
  );

  await search.press("ArrowDown");
  record(
    "picker_arrow_down_skips_selected_disabled_options",
    await isFocused(enabledOptions.first()),
  );
  await enabledOptions.first().press("End");
  record(
    "picker_end_moves_to_last_enabled_option",
    await isFocused(enabledOptions.last()),
  );
  await enabledOptions.last().press("Home");
  record(
    "picker_home_moves_to_first_enabled_option",
    await isFocused(enabledOptions.first()),
  );
  await enabledOptions.first().press("ArrowDown");
  record(
    "picker_arrow_down_moves_to_next_enabled_option",
    await isFocused(enabledOptions.nth(1)),
  );
  await enabledOptions.nth(1).press("ArrowUp");
  record(
    "picker_arrow_up_moves_to_previous_enabled_option",
    await isFocused(enabledOptions.first()),
  );

  const initialOptionCount = await allOptions.count();
  const targetName = (
    await enabledOptions.first().locator("span").innerText()
  ).trim();
  await search.fill(targetName);
  await page.waitForFunction(
    ({ count, name }) => {
      const options = Array.from(
        document.querySelectorAll('[data-provider-picker-option="true"]'),
      );
      return (
        options.length > 0 &&
        options.length < count &&
        options.some(
          (option) => option.querySelector("span")?.textContent?.trim() === name,
        )
      );
    },
    { count: initialOptionCount, name: targetName },
  );
  record(
    "picker_search_narrows_to_requested_provider",
    (await allOptions.count()) < initialOptionCount &&
      (await allOptions.locator("span").allInnerTexts()).includes(targetName),
  );

  await search.press("ArrowDown");
  const filteredTarget = picker
    .locator('[data-provider-picker-option="true"]:not(:disabled)')
    .first();
  record(
    "filtered_picker_focuses_requested_provider",
    (await isFocused(filteredTarget)) &&
      (await filteredTarget.locator("span").innerText()).trim() === targetName,
  );
  await page.keyboard.press("Enter");
  await picker.waitFor({ state: "hidden" });
  await page.waitForFunction(
    ({ previousName, targetName: nextName }) => {
      const params = new URL(window.location.href).searchParams
        .get("providers")
        ?.split(",");
      const heading = document.querySelector(".provider-comparison-page h1");
      return (
        params?.length === 2 &&
        params[0] !== "openai" &&
        heading?.textContent?.includes(nextName) &&
        heading.textContent.includes(previousName)
      );
    },
    { previousName: initialProviderNames[1], targetName },
  );
  const selectedProviderIds = new URL(page.url()).searchParams
    .get("providers")
    ?.split(",");
  record(
    "provider_selection_updates_shareable_url",
    selectedProviderIds?.length === 2 &&
      selectedProviderIds[0] !== "openai" &&
      selectedProviderIds[1] === "together",
    selectedProviderIds?.join(",") ?? "missing providers query",
  );
  const updatedProviderNames = await table
    .locator("thead .provider-comparison-column strong")
    .allInnerTexts();
  record(
    "provider_selection_updates_heading_and_table",
    (await comparison.locator("h1").innerText()).includes(targetName) &&
      updatedProviderNames[0] === targetName &&
      updatedProviderNames[1] === initialProviderNames[1],
    updatedProviderNames.join(" | "),
  );

  await page.goto(
    `${baseUrl}/providers/compare?source=openrouter&providers=openai,together&locale=zh-CN`,
    { timeout: 60_000, waitUntil: "domcontentloaded" },
  );
  await comparison.waitFor({ state: "visible" });
  record(
    "chinese_comparison_copy_is_visible",
    (await comparison.locator("h1").innerText()).includes("服务商比较") &&
      (await comparison.getByRole("button", { name: /更换服务商/ }).count()) === 2,
  );
  record(
    "chinese_comparison_has_no_page_overflow_at_390px",
    await hasNoPageOverflow(page),
    await pageOverflowDetail(page),
  );
  record("comparison_page_has_no_runtime_errors", pageErrors.length === 0, pageErrors.join(" | "));

  console.log(JSON.stringify({ assertions: assertions.length, object: "providers_comparison_browser_gate", status: "passed", url: page.url() }, null, 2));
} catch (error) {
  smokeError = error;
} finally {
  await Promise.race([browser.close(), new Promise((resolveTimeout) => setTimeout(resolveTimeout, 5_000))]);
}

if (smokeError) {
  console.error(JSON.stringify({ assertions_passed: assertions.length, error: smokeError instanceof Error ? smokeError.message : String(smokeError), object: "providers_comparison_browser_gate", status: "failed" }, null, 2));
  process.exit(1);
}

function record(name, passed, detail = "") {
  if (!passed) throw new Error(`${name}${detail ? `: ${detail}` : ""}`);
  assertions.push(name);
}

async function isFocused(locator) {
  return locator.evaluate((element) => document.activeElement === element);
}

async function expectResultCount(page, expected) {
  await page.waitForFunction(
    (count) => {
      const value = document.querySelector(".provider-result-count")?.textContent;
      return Number(value?.match(/^\s*(\d+)/)?.[1]) === count;
    },
    expected,
  );
}

function parseResultCount(value) {
  const count = Number(value.match(/^\s*(\d+)/)?.[1]);
  if (!Number.isFinite(count)) throw new Error(`Invalid provider result count: ${value}`);
  return count;
}

async function hasNoPageOverflow(page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
}

async function pageOverflowDetail(page) {
  return page.evaluate(
    () =>
      `${document.documentElement.scrollWidth}px scroll / ${document.documentElement.clientWidth}px client`,
  );
}

async function waitForReactHydration(page, locator) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (
      await locator.evaluate((element) =>
        Object.keys(element).some((key) => key.startsWith("__reactProps$")),
      )
    ) {
      return;
    }
    await page.waitForTimeout(25);
  }
  throw new Error("Timed out waiting for provider comparison hydration");
}

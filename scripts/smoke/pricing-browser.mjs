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

const assertions = [];
const pageErrors = [];
const consoleErrors = [];
const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
});
let smokeError = null;

try {
  const context = await browser.newContext({
    viewport: { height: 844, width: 390 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  await page.goto(`${baseUrl}/pricing?locale=en`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });

  const pricing = page.locator(".price-page");
  await pricing.waitFor({ state: "visible" });
  await waitForReactHydration(page, ".language-switcher__trigger");
  const tableRegion = pricing.locator(".price-table-scroll");
  const table = tableRegion.locator("table");

  record(
    "pricing_has_single_primary_heading",
    (await pricing.locator("h1").count()) === 1,
  );
  record(
    "pricing_has_primary_and_sales_actions",
    (await pricing.locator(".price-hero .price-actions a").count()) === 2,
  );
  record(
    "pricing_hero_copy_is_visible",
    (await pricing.locator("h1").innerText()) === "Pricing" &&
      (await pricing.locator(".price-hero > p").isVisible()),
  );
  const heroActions = pricing.locator(".price-hero .price-actions a");
  record(
    "pricing_hero_actions_preserve_locale",
    (await heroActions.nth(0).getAttribute("href")) ===
      "/register?locale=en" &&
      (await heroActions.nth(1).getAttribute("href")) ===
        "/enterprise?locale=en",
  );
  record(
    "pricing_table_region_is_named",
    (await tableRegion.getAttribute("role")) === "region" &&
      Boolean(await tableRegion.getAttribute("aria-label")),
  );
  record(
    "pricing_table_region_is_keyboard_focusable",
    (await tableRegion.getAttribute("tabindex")) === "0",
  );
  record(
    "pricing_table_has_feature_rows",
    (await table.locator("tbody tr[data-pricing-feature]").count()) >= 20,
  );
  record(
    "pricing_preserves_dynamic_byok_copy",
    (
      await table
        .locator('[data-pricing-feature="byok"] td')
        .first()
        .innerText()
    ).includes("1,000") &&
      (
        await table
          .locator('[data-pricing-feature="byok"] td')
          .first()
          .innerText()
      ).includes("5%"),
  );

  const modelsLink = table.locator('[data-pricing-feature="models"] a');
  record(
    "pricing_internal_links_preserve_locale",
    (await modelsLink.getAttribute("href")) === "/models?locale=en",
  );
  const billingLink = table.locator('[data-pricing-feature="fees"] a');
  record(
    "pricing_same_page_links_target_faq_sections",
    (await billingLink.getAttribute("href")) === "#billing",
  );

  await tableRegion.focus();
  record(
    "pricing_table_region_accepts_keyboard_focus",
    await tableRegion.evaluate((element) => document.activeElement === element),
  );
  record(
    "pricing_table_overflows_horizontally_on_mobile",
    await tableRegion.evaluate(
      (element) => element.scrollWidth > element.clientWidth,
    ),
  );
  const mobileOverflow = await page.evaluate(() => ({
    offenders: Array.from(document.querySelectorAll("body *"))
      .map((element) => ({
        className:
          element instanceof HTMLElement ? element.className : "",
        inExpectedScrollRegion: Boolean(
          element.closest(".price-table-scroll"),
        ),
        right: element.getBoundingClientRect().right,
        tagName: element.tagName,
      }))
      .filter(
        (element) =>
          !element.inExpectedScrollRegion &&
          element.right > window.innerWidth + 1,
      )
      .slice(0, 5),
    bodyScrollWidth: document.body.scrollWidth,
    scrollWidth: document.documentElement.scrollWidth,
    viewportWidth: window.innerWidth,
  }));
  await tableRegion.evaluate((element) => {
    element.scrollLeft = element.scrollWidth;
  });
  record(
    "pricing_table_scrolls_horizontally",
    await tableRegion.evaluate((element) => element.scrollLeft > 0),
  );
  record(
    "pricing_mobile_table_stays_within_viewport",
    await tableRegion.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      return bounds.left >= 0 && bounds.right <= window.innerWidth;
    }),
  );

  const firstFaq = pricing.locator(".price-faq details").first();
  await waitForReactHydration(page, ".price-faq details");
  record(
    "pricing_exposes_multiple_faq_answers",
    (await pricing.locator(".price-faq details").count()) >= 4,
  );
  await firstFaq.locator("summary").click();
  record(
    "pricing_faq_opens_to_visible_answer",
    (await firstFaq.getAttribute("open")) !== null &&
      (await firstFaq.locator("p").isVisible()),
  );

  await page.setViewportSize({ height: 900, width: 1440 });
  record(
    "pricing_desktop_table_fits_without_internal_overflow",
    await tableRegion.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  );
  const publicNavigation = page.locator("#site-public-navigation");
  record(
    "pricing_desktop_key_navigation_is_visible",
    (await publicNavigation.getByRole("link", { name: "Models" }).isVisible()) &&
      (await publicNavigation.getByRole("link", { name: "Pricing" }).isVisible()) &&
      (await publicNavigation.getByRole("link", { name: "Docs" }).isVisible()),
  );
  record(
    "pricing_desktop_key_navigation_targets_are_correct",
    (await publicNavigation
      .getByRole("link", { name: "Models" })
      .getAttribute("href")) === "/models" &&
      (await publicNavigation
        .getByRole("link", { name: "Pricing" })
        .getAttribute("href")) === "/pricing" &&
      (await publicNavigation
        .getByRole("link", { name: "Docs" })
        .getAttribute("href")) === "/docs",
  );
  record(
    "pricing_desktop_page_has_no_horizontal_overflow",
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );

  await page.locator(".language-switcher__trigger").click();
  const chineseOption = page.locator(
    '.language-switcher__option[href*="locale=zh-CN"]',
  );
  await chineseOption.waitFor({ state: "visible" });
  await chineseOption.click();
  await page.waitForURL(/\/pricing\?locale=zh-CN$/);
  await page.getByRole("heading", { level: 1, name: "价格" }).waitFor({
    state: "visible",
  });
  record(
    "pricing_language_switch_localizes_commercial_copy",
    (await pricing.locator("h1").innerText()) === "价格" &&
      (await pricing.locator(".price-faq > h2").innerText()) === "常见问题" &&
      (await pricing.locator(".price-hero .price-primary").innerText()) ===
        "开始使用",
  );
  record(
    "pricing_language_switch_updates_locale_targets",
    (await pricing
      .locator('[data-pricing-feature="models"] a')
      .getAttribute("href")) === "/models?locale=zh-CN" &&
      (await pricing.locator(".price-hero .price-primary").getAttribute("href")) ===
        "/register?locale=zh-CN",
  );
  record(
    "pricing_page_has_no_runtime_errors",
    pageErrors.length === 0,
    pageErrors.join(" | "),
  );
  record(
    "pricing_page_has_no_console_errors",
    consoleErrors.length === 0,
    consoleErrors.join(" | "),
  );
  record(
    "pricing_mobile_page_has_no_horizontal_overflow",
    mobileOverflow.bodyScrollWidth <= mobileOverflow.viewportWidth + 1 &&
      mobileOverflow.offenders.length === 0,
    JSON.stringify(mobileOverflow),
  );

  console.log(
    JSON.stringify(
      {
        assertions: assertions.length,
        object: "pricing_browser_gate",
        status: "passed",
        url: page.url(),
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
    new Promise((resolveTimeout) => setTimeout(resolveTimeout, 5_000)),
  ]);
}

if (smokeError) {
  console.error(
    JSON.stringify(
      {
        assertions_passed: assertions.length,
        error:
          smokeError instanceof Error ? smokeError.message : String(smokeError),
        object: "pricing_browser_gate",
        status: "failed",
      },
      null,
      2,
    ),
  );
  process.exit(1);
}

function record(name, passed, detail = "") {
  if (!passed) throw new Error(`${name}${detail ? `: ${detail}` : ""}`);
  assertions.push(name);
}

async function waitForReactHydration(page, selector) {
  await page.waitForFunction(
    (targetSelector) => {
      const element = document.querySelector(targetSelector);
      return Boolean(
        element &&
          Object.keys(element).some((key) => key.startsWith("__reactProps$")),
      );
    },
    selector,
  );
}

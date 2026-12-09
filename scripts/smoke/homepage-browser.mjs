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
const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
});
let smokeError = null;

try {
  const desktop = await browser.newPage({
    viewport: { height: 900, width: 1440 },
  });
  desktop.setDefaultTimeout(60_000);
  const desktopNetworkGuard = await installLocalOnlyNetworkGuard(desktop);
  const desktopErrors = collectPageErrors(desktop);
  await openHomepage(desktop);

  const desktopHome = desktop.locator(".home-reference-page");
  const desktopHero = desktopHome.locator(".home-hero");
  const desktopHeading = desktopHero.locator("h1");
  const desktopPrimary = desktopHero.locator(".home-primary");
  const desktopDiscover = desktopHero.locator(".home-secondary");
  record(
    "desktop_homepage_renders_core_hero",
    (await desktopHeading.isVisible()) &&
      (await desktopHeading.locator("span").count()) >= 1 &&
      (await desktopHeading.innerText()).trim().length > 0,
  );
  record(
    "desktop_primary_cta_targets_account_entry",
    isInternalPath(await desktopPrimary.getAttribute("href"), [
      "/register",
      "/dashboard",
    ]),
    (await desktopPrimary.getAttribute("href")) ?? "missing href",
  );
  record(
    "desktop_discovery_cta_targets_models",
    isInternalPath(await desktopDiscover.getAttribute("href"), ["/models"]),
    (await desktopDiscover.getAttribute("href")) ?? "missing href",
  );
  const desktopHeroBox = await desktopHero.boundingBox();
  record(
    "desktop_core_hero_and_ctas_fit_first_viewport",
    Boolean(
      desktopHeroBox &&
        desktopHeroBox.y >= 0 &&
        desktopHeroBox.y + desktopHeroBox.height <= 900,
    ),
    desktopHeroBox ? JSON.stringify(desktopHeroBox) : "missing hero bounds",
  );

  const stats = desktopHome.locator(".home-stats article");
  record(
    "desktop_homepage_exposes_catalog_statistics",
    (await stats.count()) === 4 &&
      (await stats.nth(2).locator("strong").innerText()).trim().length > 0,
  );
  record(
    "desktop_homepage_exposes_model_discovery_surfaces",
    (await desktopHome.locator('[data-home-feature="models"]').getAttribute(
      "href",
    ))?.startsWith("/models") === true &&
      (await desktopHome.locator(".home-model-card").count()) >= 4,
  );
  const desktopNavigationHrefs = await desktop
    .locator("#site-public-navigation a")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
  record(
    "desktop_primary_navigation_exposes_product_destinations",
    [
      "/models",
      "/benchmarks",
      "/chat",
      "/rankings",
      "/apps",
      "/enterprise",
      "/pricing",
      "/docs",
    ].every((path) =>
      desktopNavigationHrefs.some((href) =>
        isInternalPath(href, [path]),
      ),
    ),
    desktopNavigationHrefs.join(" | "),
  );

  const alternateLocales = await desktop
    .locator('head link[rel="alternate"][hreflang]')
    .evaluateAll((links) =>
      links.map((link) => ({
        href: link.getAttribute("href"),
        locale: link.getAttribute("hreflang"),
      })),
    );
  record(
    "homepage_publishes_locale_alternate_links",
    ["en", "zh-CN", "x-default"].every((locale) =>
      alternateLocales.some(
        (link) => link.locale === locale && link.href?.startsWith("/"),
      ),
    ),
    JSON.stringify(alternateLocales),
  );
  const languageTrigger = desktop.locator(".language-switcher__trigger");
  await waitForReactHydration(desktop, ".language-switcher__trigger");
  await languageTrigger.click();
  const localeOptions = desktop.locator(
    '.language-switcher__panel [role="menuitem"]',
  );
  await localeOptions.first().waitFor({ state: "visible" });
  const localeHrefs = await localeOptions.evaluateAll((links) =>
    links.map((link) => link.getAttribute("href")),
  );
  record(
    "homepage_language_menu_exposes_both_locales",
    localeHrefs.some((href) => href?.includes("locale=en")) &&
      localeHrefs.some((href) => href?.includes("locale=zh-CN")),
    localeHrefs.join(" | "),
  );
  const englishHeading = (await desktopHeading.innerText()).trim();
  await desktop
    .locator('.language-switcher__panel a[role="menuitem"][href*="locale=zh-CN"]')
    .click();
  await desktop.waitForFunction(
    () => new URL(window.location.href).searchParams.get("locale") === "zh-CN",
  );
  const chineseHeading = (await desktopHeading.innerText()).trim();
  record(
    "homepage_language_switch_updates_url_document_and_copy",
    new URL(desktop.url()).searchParams.get("locale") === "zh-CN" &&
      (await desktop.locator("html").getAttribute("lang")) === "zh-CN" &&
      chineseHeading.length > 0 &&
      chineseHeading !== englishHeading,
    `${desktop.url()} | ${chineseHeading}`,
  );
  await languageTrigger.click();
  await desktop
    .locator('.language-switcher__panel [role="menuitem"][href*="locale=en"]')
    .click();
  await desktop.waitForFunction(
    () => new URL(window.location.href).searchParams.get("locale") === "en",
  );
  record(
    "homepage_language_switch_round_trips_to_english",
    (await desktop.locator("html").getAttribute("lang")) === "en" &&
      (await desktopHeading.innerText()).trim() === englishHeading,
    desktop.url(),
  );
  const ctaResults = await Promise.all([
    exerciseHomepageLink(browser, ".home-primary", ["/register", "/dashboard"]),
    exerciseHomepageLink(browser, ".home-secondary", ["/models"]),
  ]);
  record(
    "desktop_primary_and_discovery_ctas_navigate_locally",
    ctaResults.every((result) => result.passed),
    ctaResults.map((result) => result.detail).join(" | "),
  );
  record(
    "desktop_homepage_has_no_horizontal_page_overflow",
    await hasNoHorizontalPageOverflow(desktop),
  );
  record(
    "desktop_external_requests_are_blocked_before_network",
    desktopNetworkGuard.attempted.length === desktopNetworkGuard.blocked.length,
    `${desktopNetworkGuard.blocked.length} blocked`,
  );
  record(
    "desktop_homepage_has_no_runtime_errors",
    desktopErrors.length === 0,
    desktopErrors.join(" | "),
  );

  const mobile = await browser.newPage({
    viewport: { height: 844, width: 390 },
  });
  mobile.setDefaultTimeout(60_000);
  const mobileNetworkGuard = await installLocalOnlyNetworkGuard(mobile);
  const mobileErrors = collectPageErrors(mobile);
  await openHomepage(mobile);

  const mobileHome = mobile.locator(".home-reference-page");
  const mobileHero = mobileHome.locator(".home-hero");
  const mobilePrimary = mobileHero.locator(".home-primary");
  const mobileDiscover = mobileHero.locator(".home-secondary");
  const mobileHeroBox = await mobileHero.boundingBox();
  record(
    "mobile_core_hero_and_ctas_fit_first_viewport",
    Boolean(
      mobileHeroBox &&
        mobileHeroBox.y >= 0 &&
        mobileHeroBox.y + mobileHeroBox.height <= 844 &&
        (await mobilePrimary.isVisible()) &&
        (await mobileDiscover.isVisible()),
    ),
    mobileHeroBox ? JSON.stringify(mobileHeroBox) : "missing hero bounds",
  );
  const [mobilePrimaryBox, mobileDiscoverBox] = await Promise.all([
    mobilePrimary.boundingBox(),
    mobileDiscover.boundingBox(),
  ]);
  record(
    "mobile_ctas_are_stacked_and_within_viewport",
    Boolean(
      mobilePrimaryBox &&
        mobileDiscoverBox &&
        mobileDiscoverBox.y > mobilePrimaryBox.y &&
        mobilePrimaryBox.x >= 0 &&
        mobileDiscoverBox.x >= 0 &&
        mobilePrimaryBox.x + mobilePrimaryBox.width <= 390 &&
        mobileDiscoverBox.x + mobileDiscoverBox.width <= 390,
    ),
  );
  const mobileStats = mobileHome.locator(".home-stats article");
  const [firstStat, secondStat, thirdStat] = await Promise.all([
    mobileStats.nth(0).boundingBox(),
    mobileStats.nth(1).boundingBox(),
    mobileStats.nth(2).boundingBox(),
  ]);
  record(
    "mobile_catalog_statistics_use_two_column_layout",
    Boolean(
      firstStat &&
        secondStat &&
        thirdStat &&
        secondStat.x > firstStat.x &&
        Math.abs(thirdStat.x - firstStat.x) < 2 &&
        thirdStat.y > firstStat.y,
    ),
  );

  const mobileMenu = mobile.locator(".site-mobile-menu-toggle");
  const mobileNavigation = mobile.locator("#site-public-navigation");
  await waitForReactHydration(mobile, ".site-mobile-menu-toggle");
  record(
    "mobile_navigation_starts_collapsed",
    (await mobileMenu.isVisible()) &&
      (await mobileMenu.getAttribute("aria-expanded")) === "false" &&
      !(await mobileNavigation.isVisible()),
  );
  await mobileMenu.click();
  await mobileNavigation.waitFor({ state: "visible" });
  record(
    "mobile_navigation_expands_accessibly",
    (await mobileMenu.getAttribute("aria-expanded")) === "true" &&
      (await mobileNavigation.locator("a").count()) >= 8,
  );
  await mobile.keyboard.press("Escape");
  record(
    "mobile_navigation_escape_closes_and_restores_focus",
    (await mobileMenu.getAttribute("aria-expanded")) === "false" &&
      !(await mobileNavigation.isVisible()) &&
      (await mobileMenu.evaluate((element) => element === document.activeElement)),
  );
  await mobileMenu.click();
  const mobileModelsLink = mobileNavigation.locator('a[href^="/models"]');
  await mobileModelsLink.click();
  await mobile.waitForFunction(() => window.location.pathname === "/models");
  record(
    "mobile_primary_navigation_reaches_models",
    new URL(mobile.url()).pathname === "/models",
    mobile.url(),
  );
  await openHomepage(mobile);
  record(
    "mobile_homepage_has_no_horizontal_page_overflow",
    await hasNoHorizontalPageOverflow(mobile),
  );
  record(
    "mobile_external_requests_are_blocked_before_network",
    mobileNetworkGuard.attempted.length === mobileNetworkGuard.blocked.length,
    `${mobileNetworkGuard.blocked.length} blocked`,
  );
  record(
    "mobile_homepage_has_no_runtime_errors",
    mobileErrors.length === 0,
    mobileErrors.join(" | "),
  );

  console.log(
    JSON.stringify(
      {
        assertions: assertions.length,
        desktop_url: desktop.url(),
        mobile_url: mobile.url(),
        object: "homepage_browser_gate",
        status: "passed",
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
        object: "homepage_browser_gate",
        status: "failed",
      },
      null,
      2,
    ),
  );
  process.exit(1);
}

function collectPageErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      !message.text().includes("net::ERR_BLOCKED_BY_CLIENT.Inspector")
    ) {
      errors.push(message.text());
    }
  });
  return errors;
}

async function installLocalOnlyNetworkGuard(page) {
  const networkGuard = { attempted: [], blocked: [] };
  const allowedOrigin = new URL(baseUrl).origin;
  await page.route("**/*", async (route) => {
    const requestUrl = route.request().url();
    const protocol = new URL(requestUrl).protocol;
    if (
      (protocol === "http:" || protocol === "https:") &&
      new URL(requestUrl).origin !== allowedOrigin
    ) {
      networkGuard.attempted.push(requestUrl);
      await route.abort("blockedbyclient");
      networkGuard.blocked.push(requestUrl);
      return;
    }
    await route.continue();
  });
  return networkGuard;
}

async function exerciseHomepageLink(browserInstance, selector, expectedPaths) {
  const page = await browserInstance.newPage({
    viewport: { height: 900, width: 1440 },
  });
  page.setDefaultTimeout(60_000);
  const networkGuard = await installLocalOnlyNetworkGuard(page);
  const errors = collectPageErrors(page);
  try {
    await openHomepage(page);
    await waitForReactHydration(page, selector);
    await page.locator(selector).click();
    await page.waitForFunction(
      (paths) => paths.includes(window.location.pathname),
      expectedPaths,
    );
    const pathname = new URL(page.url()).pathname;
    return {
      detail: `${selector} -> ${pathname}; external_blocked=${networkGuard.blocked.length}; errors=${errors.join(",") || "none"}`,
      passed:
        expectedPaths.includes(pathname) &&
        networkGuard.attempted.length === networkGuard.blocked.length &&
        errors.length === 0,
    };
  } finally {
    await page.close();
  }
}

function record(name, passed, detail = "") {
  if (!passed) {
    throw new Error(`${name}${detail ? `: ${detail}` : ""}`);
  }
  assertions.push(name);
}

function isInternalPath(href, expectedPaths) {
  if (typeof href !== "string") return false;
  const url = new URL(href, baseUrl);
  return (
    url.origin === new URL(baseUrl).origin && expectedPaths.includes(url.pathname)
  );
}

async function hasNoHorizontalPageOverflow(page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  );
}

async function openHomepage(page) {
  await page.goto(`${baseUrl}/?locale=en`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  await page.locator(".home-reference-page").waitFor({ state: "visible" });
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

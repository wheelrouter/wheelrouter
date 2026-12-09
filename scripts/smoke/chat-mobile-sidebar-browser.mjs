import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";

import { getAuthCookie } from "./auth.ts";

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
  const authCookie = await getAuthCookie({
    authEmail: process.env.SMOKE_AUTH_EMAIL,
    authPassword: process.env.SMOKE_AUTH_PASSWORD,
    authStorageStatePath: process.env.SMOKE_AUTH_STORAGE_STATE,
  });
  const cookieSeparator = authCookie.indexOf("=");
  if (cookieSeparator < 1) throw new Error("auth smoke returned an invalid cookie");
  const context = await browser.newContext({
    viewport: { height: 844, width: 390 },
  });
  await context.addCookies([
    {
      name: authCookie.slice(0, cookieSeparator),
      url: baseUrl,
      value: authCookie.slice(cookieSeparator + 1),
    },
  ]);
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);

  await page.goto(`${baseUrl}/chat`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });

  const workbench = page.locator('[data-chat-workbench="ready"]');
  const sidebar = page.locator("#chat-room-sidebar");
  const composer = page.locator(".chat-composer-textarea");
  const composerShell = page.locator('footer[data-chat-composer="true"]');
  const selectedModels = page.locator('[data-chat-selected-models="true"]');
  const selectedModelAction = selectedModels.locator(
    'button[data-slot="chat-model-action"]',
  );
  const addModel = page.locator('[data-chat-add-model-tab="true"]');
  const viewMode = page.locator('.chat-toolbar-end select[aria-label]');
  await workbench.waitFor({ state: "visible" });
  await composer.waitFor({ state: "visible" });
  await page.waitForFunction(() =>
    document
      .querySelector('[data-chat-workbench="ready"]')
      ?.classList.contains("sidebar-collapsed"),
  );

  record("mobile_selected_models_region_is_visible", await selectedModels.isVisible());
  record(
    "mobile_selected_model_action_is_visible",
    (await selectedModelAction.count()) > 0 &&
      (await selectedModelAction.first().isVisible()),
  );
  record("mobile_add_model_is_visible", await addModel.isVisible());
  record("mobile_view_mode_is_visible", await viewMode.isVisible());

  const viewportLayout = await page.evaluate(() => {
    const composerElement = document.querySelector(
      'footer[data-chat-composer="true"]',
    );
    if (!(composerElement instanceof HTMLElement)) return null;
    const composerRect = composerElement.getBoundingClientRect();
    return {
      composer: {
        bottom: composerRect.bottom,
        left: composerRect.left,
        right: composerRect.right,
        top: composerRect.top,
      },
      documentClientWidth: document.documentElement.clientWidth,
      documentScrollWidth: document.documentElement.scrollWidth,
      viewportHeight: window.innerHeight,
      viewportWidth: window.innerWidth,
    };
  });
  if (!viewportLayout) throw new Error("mobile composer shell was not found");
  record(
    "mobile_page_has_no_horizontal_overflow",
    viewportLayout.documentScrollWidth <= viewportLayout.documentClientWidth,
    `${viewportLayout.documentScrollWidth}px scroll width exceeds ${viewportLayout.documentClientWidth}px client width`,
  );
  record(
    "mobile_composer_is_fully_inside_viewport",
    viewportLayout.composer.left >= 0 &&
      viewportLayout.composer.top >= 0 &&
      viewportLayout.composer.right <= viewportLayout.viewportWidth &&
      viewportLayout.composer.bottom <= viewportLayout.viewportHeight,
    JSON.stringify(viewportLayout.composer),
  );
  record("mobile_composer_shell_is_visible", await composerShell.isVisible());

  record(
    "mobile_sidebar_defaults_closed",
    await workbench.evaluate((element) =>
      element.classList.contains("sidebar-collapsed"),
    ),
  );
  record("mobile_sidebar_is_hidden_by_default", !(await sidebar.isVisible()));

  const opener = page.locator(
    '.chat-topbar button[aria-controls="chat-room-sidebar"]',
  );
  await opener.click();
  await sidebar.waitFor({ state: "visible" });

  record("mobile_sidebar_opens_as_dialog", (await sidebar.getAttribute("role")) === "dialog");
  record("mobile_sidebar_is_modal", (await sidebar.getAttribute("aria-modal")) === "true");

  const closeButton = sidebar.locator(
    'button[aria-controls="chat-room-sidebar"]',
  );
  record(
    "mobile_sidebar_focus_enters_close_control",
    await closeButton.evaluate((element) => document.activeElement === element),
  );

  const focusable = sidebar.locator(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  );
  const firstFocusable = focusable.first();
  const lastFocusable = focusable.last();
  record("mobile_sidebar_has_multiple_focus_targets", (await focusable.count()) > 1);

  await firstFocusable.focus();
  await page.keyboard.press("Shift+Tab");
  record(
    "mobile_sidebar_shift_tab_wraps_to_last_control",
    await lastFocusable.evaluate((element) => document.activeElement === element),
  );
  await page.keyboard.press("Tab");
  record(
    "mobile_sidebar_tab_wraps_to_first_control",
    await firstFocusable.evaluate((element) => document.activeElement === element),
  );

  await composer.focus();
  await page.keyboard.press("Tab");
  record(
    "mobile_sidebar_prevents_focus_from_entering_main_content",
    await firstFocusable.evaluate((element) => document.activeElement === element),
  );

  await page.keyboard.press("Escape");
  await sidebar.waitFor({ state: "hidden" });
  record(
    "mobile_sidebar_escape_restores_opener_focus",
    await opener.evaluate((element) => document.activeElement === element),
  );

  await opener.click();
  await sidebar.waitFor({ state: "visible" });
  const scrim = page.locator('[data-chat-sidebar-scrim="true"]');
  const scrimBox = await scrim.boundingBox();
  if (!scrimBox) throw new Error("mobile sidebar scrim has no bounding box");
  await page.mouse.click(scrimBox.x + scrimBox.width - 8, scrimBox.y + scrimBox.height / 2);
  await sidebar.waitFor({ state: "hidden" });
  record("mobile_sidebar_scrim_click_closes_drawer", !(await sidebar.isVisible()));
  record(
    "mobile_sidebar_scrim_restores_opener_focus",
    await opener.evaluate((element) => document.activeElement === element),
  );

  await opener.click();
  await sidebar.waitFor({ state: "visible" });
  const roomButtons = sidebar.locator(".chat-room-open");
  await roomButtons.first().waitFor({ state: "visible" });
  record(
    "mobile_sidebar_uses_existing_local_room_flow",
    (await roomButtons.count()) > 0,
  );
  const room = roomButtons.first();
  await room.waitFor({ state: "visible" });
  await room.click();
  await sidebar.waitFor({ state: "hidden" });
  record(
    "mobile_room_selection_closes_sidebar",
    await workbench.evaluate((element) =>
      element.classList.contains("sidebar-collapsed"),
    ),
  );
  record(
    "mobile_room_selection_focuses_composer",
    await composer.evaluate((element) => document.activeElement === element),
  );

  console.log(
    JSON.stringify(
      {
        assertions: assertions.length,
        object: "chat_mobile_sidebar_browser_smoke",
        status: "passed",
        url: page.url(),
        viewport: { height: 844, width: 390 },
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
        object: "chat_mobile_sidebar_browser_smoke",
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

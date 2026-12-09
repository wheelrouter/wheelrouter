import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";

const baseUrl = normalizeLocalBaseUrl(
  process.env.SMOKE_BASE_URL ?? "http://127.0.0.1:3000",
);
const chromePath = process.env.PLAYWRIGHT_CHROME_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const playwrightPath = resolve(dirname(process.execPath), "..", "node_modules", "playwright");
const { chromium } = createRequire(import.meta.url)(playwrightPath);

if (!existsSync(chromePath)) throw new Error(`Chrome executable not found: ${chromePath}`);

const assertions = [];
const room = {
  id: "room-settings-smoke",
  title: "Room settings smoke",
  updatedAt: "2026-09-23T00:00:00.000Z",
  modelIds: ["openai/gpt-4.1-mini"],
  modelInstances: [{ id: "openai/gpt-4.1-mini", modelId: "openai/gpt-4.1-mini" }],
  messages: [{
    id: "message-settings-smoke",
    role: "user",
    content: "Keep this message while clearing models",
    createdAt: "2026-09-23T00:00:00.000Z",
    status: "sent",
  }],
};

function record(name, passed, detail) {
  assertions.push({ name, passed, ...(detail ? { detail } : {}) });
  if (!passed) throw new Error(`${name}${detail ? `: ${detail}` : ""}`);
}

async function createFixtureContext(browser, viewport) {
  const context = await browser.newContext({ viewport });
  await context.addInitScript((fixture) => {
    window.localStorage.setItem("ai-gateway-chat-rooms:v2:guest", JSON.stringify([fixture]));
  }, room);
  const page = await context.newPage();
  const browserErrors = [];
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      !message.text().includes("the server responded with a status of 401")
    ) {
      browserErrors.push(message.text());
    }
  });
  page.on("pageerror", (error) => browserErrors.push(error.message));
  page.setDefaultTimeout(30_000);
  await page.goto(`${baseUrl}/chat`, { waitUntil: "domcontentloaded" });
  await page.locator('[data-chat-workbench="ready"]').waitFor({ state: "visible" });
  await page.locator('[data-model-selection-state="signed_out"]').waitFor({ state: "visible" });
  await page.locator('[data-chat-room-settings-trigger="true"]').waitFor({ state: "visible" });
  return { browserErrors, context, page };
}

async function verifyDisplayPreferences(page, viewportLabel) {
  const trigger = page.locator('[data-chat-room-settings-trigger="true"]');
  const transcript = page.locator('[data-chat-transcript="true"]');

  await trigger.click();
  await page.locator('[data-chat-room-settings-action="display-preferences"]').click();
  const dialog = page.locator('[data-chat-display-preferences="dialog"]');
  await dialog.waitFor({ state: "visible" });
  record(`${viewportLabel}_display_preferences_opens`, await dialog.isVisible());
  record(
    `${viewportLabel}_display_preferences_initial_focus_inside`,
    await dialog.evaluate((element) => element.contains(document.activeElement)),
  );

  await dialog
    .locator('label:has(input[name="chat-display-density"][value="compact"])')
    .click();
  await dialog
    .locator('label:has(input[name="chat-display-line-width"][value="wide"])')
    .click();
  record(
    `${viewportLabel}_compact_wide_apply_immediately`,
    await transcript.evaluate(
      (element) =>
        element.getAttribute("data-chat-display-density") === "compact" &&
        element.getAttribute("data-chat-display-line-width") === "wide",
    ),
  );
  record(
    `${viewportLabel}_display_preferences_have_no_horizontal_overflow`,
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  );

  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  record(
    `${viewportLabel}_display_preferences_escape_restores_focus`,
    await trigger.evaluate((element) => document.activeElement === element),
  );

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator('[data-chat-workbench="ready"]').waitFor({ state: "visible" });
  await transcript.waitFor({ state: "visible" });
  record(
    `${viewportLabel}_display_preferences_persist_after_refresh`,
    await transcript.evaluate(
      (element) =>
        element.getAttribute("data-chat-display-density") === "compact" &&
        element.getAttribute("data-chat-display-line-width") === "wide",
    ),
  );

  await trigger.click();
  await page.locator('[data-chat-room-settings-action="display-preferences"]').click();
  await dialog.waitFor({ state: "visible" });
  await dialog.locator(".chat-display-preferences-close").click();
  await dialog.waitFor({ state: "hidden" });
  record(
    `${viewportLabel}_display_preferences_close_restores_focus`,
    await trigger.evaluate((element) => document.activeElement === element),
  );
}

async function verifySessionZdr(page, viewportLabel) {
  const control = page.locator('[data-chat-session-zdr="control"]');
  const toggle = page.locator('[data-chat-session-zdr="switch"]');
  const status = page.locator('[data-chat-session-zdr="status"]');

  await control.waitFor({ state: "visible" });
  record(`${viewportLabel}_session_zdr_defaults_off`,
    (await toggle.getAttribute("role")) === "switch" &&
      (await toggle.getAttribute("aria-checked")) === "false" &&
      /Standard routing|标准路由/.test((await status.textContent()) ?? ""),
  );

  await toggle.click();
  record(`${viewportLabel}_session_zdr_enables_with_accessible_status`,
    (await toggle.getAttribute("role")) === "switch" &&
      (await toggle.getAttribute("aria-checked")) === "true" &&
      /Required|已要求/.test((await status.textContent()) ?? ""),
  );
  record(
    `${viewportLabel}_session_zdr_has_no_horizontal_overflow`,
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  );

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator('[data-chat-workbench="ready"]').waitFor({ state: "visible" });
  await control.waitFor({ state: "visible" });
  record(`${viewportLabel}_session_zdr_resets_off_after_refresh`,
    (await toggle.getAttribute("aria-checked")) === "false" &&
      /Standard routing|标准路由/.test((await status.textContent()) ?? ""),
  );
}

async function verifySessionHistory(page, viewportLabel) {
  const control = page.locator('[data-chat-session-history="control"]');
  const toggle = page.locator('[data-chat-session-history="switch"]');
  const status = page.locator('[data-chat-session-history="status"]');
  const storageKey = "ai-gateway-chat-rooms:v2:guest";

  await control.waitFor({ state: "visible" });
  await page.locator('[data-chat-room-row]').first().waitFor({ state: "attached" });
  const exportTrigger = page.locator('[data-chat-session-history="export"]');
  const exportStatus = page.locator(
    '[data-chat-session-history="export-status"]',
  );
  record(
    `${viewportLabel}_account_history_export_requires_sign_in`,
    (await exportTrigger.isDisabled()) &&
      /Sign in to export|登录后可导出/.test((await exportStatus.textContent()) ?? ""),
  );
  record(`${viewportLabel}_session_history_defaults_saved`,
    (await toggle.getAttribute("role")) === "switch" &&
      (await toggle.getAttribute("aria-checked")) === "true" &&
      /Saved|已保存/.test((await status.textContent()) ?? ""),
  );
  const savedSnapshot = await page.evaluate((key) => window.localStorage.getItem(key), storageKey);
  const savedRoomCount = await page.locator('[data-chat-room-row]').count();

  await toggle.click();
  record(`${viewportLabel}_session_history_switches_to_session_only`,
    (await toggle.getAttribute("aria-checked")) === "false" &&
      /Session only|仅本次会话/.test((await status.textContent()) ?? ""),
  );
  await page.locator('[data-chat-room-settings-trigger="true"]').click();
  await page.locator('[data-chat-room-settings-action="duplicate-room"]').click();
  await page.waitForFunction((count) => document.querySelectorAll('[data-chat-room-row]').length === count + 1, savedRoomCount);
  const sessionOnlyRoomId = await page
    .locator('[data-chat-room-row].active')
    .getAttribute("data-chat-room-row");
  record(
    `${viewportLabel}_session_only_does_not_mutate_browser_history`,
    (await page.evaluate((key) => window.localStorage.getItem(key), storageKey)) === savedSnapshot,
  );
  record(
    `${viewportLabel}_session_history_has_no_horizontal_overflow`,
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  );

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator('[data-chat-workbench="ready"]').waitFor({ state: "visible" });
  await control.waitFor({ state: "visible" });
  record(`${viewportLabel}_session_history_resets_saved_after_refresh`,
    (await toggle.getAttribute("aria-checked")) === "true" &&
      Boolean(sessionOnlyRoomId) &&
      (await page.locator(`[data-chat-room-row="${sessionOnlyRoomId}"]`).count()) === 0,
  );

  const deleteTrigger = page.locator('[data-chat-session-history="delete"]');
  await deleteTrigger.click();
  const confirmation = page.locator(
    '[data-chat-session-history="delete-confirmation"]',
  );
  await confirmation.waitFor({ state: "visible" });
  record(
    `${viewportLabel}_saved_history_delete_requires_confirmation`,
    (await confirmation.getAttribute("role")) === "alertdialog" &&
      await confirmation.locator("button").first().evaluate(
        (element) => document.activeElement === element,
      ),
  );
  await page.keyboard.press("Escape");
  await confirmation.waitFor({ state: "hidden" });
  record(
    `${viewportLabel}_saved_history_delete_escape_restores_focus`,
    await deleteTrigger.evaluate((element) => document.activeElement === element),
  );
}

function normalizeLocalBaseUrl(value) {
  const url = new URL(value);
  if (!new Set(["127.0.0.1", "::1", "localhost"]).has(url.hostname)) {
    throw new Error(
      `SMOKE_BASE_URL must target a local preview; received host ${url.hostname}`,
    );
  }
  if (!new Set(["http:", "https:"]).has(url.protocol)) {
    throw new Error(`Unsupported SMOKE_BASE_URL protocol ${url.protocol}`);
  }
  if (url.username || url.password) {
    throw new Error("SMOKE_BASE_URL must not contain credentials");
  }
  url.pathname = url.pathname === "/" ? "" : url.pathname.replace(/\/$/, "");
  url.search = "";
  url.hash = "";
  return url.href.replace(/\/$/, "");
}

async function selectImportFile(page, file) {
  await page.locator('[data-chat-room-settings-trigger="true"]').click();
  const chooserPromise = page.waitForEvent("filechooser");
  await page.locator('[data-chat-room-settings-action="import-room"]').click();
  const chooser = await chooserPromise;
  await chooser.setFiles(file);
}

const browser = await chromium.launch({ executablePath: chromePath, headless: true });
try {
  {
    const { browserErrors, context, page } = await createFixtureContext(browser, { width: 1280, height: 720 });
    await verifyDisplayPreferences(page, "desktop");
    const trigger = page.locator('[data-chat-room-settings-trigger="true"]');
    await trigger.click();
    const menu = page.locator('[data-chat-room-settings-menu="true"]');
    await menu.waitFor({ state: "visible" });
    record("desktop_menu_opens", await menu.isVisible());
    record("desktop_focus_enters_first_action", await page.locator('[data-chat-room-settings-action="parameters"]').evaluate((element) => document.activeElement === element));

    await page.locator('[data-chat-room-settings-action="parameters"]').click();
    const params = page.locator('[data-chat-advanced-params]');
    await params.waitFor({ state: "visible" });
    record("parameters_open_and_receive_focus", await params.locator('.chat-advanced-params-number').first().evaluate((element) => document.activeElement === element));

    const roomRows = page.locator('[data-chat-room-row]');
    const roomCount = await roomRows.count();
    await trigger.click();
    await page.locator('[data-chat-room-settings-action="duplicate-room"]').click();
    await page.waitForFunction((count) => document.querySelectorAll('[data-chat-room-row]').length === count + 1, roomCount);
    record("duplicate_adds_and_activates_room", (await roomRows.count()) === roomCount + 1 && (await page.locator('.chat-room-open[aria-current="page"]').count()) === 1);

    await trigger.click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.locator('[data-chat-room-settings-action="export-room"]').click(),
    ]);
    record(
      "export_uses_safe_json_filename",
      /^wheelrouter-chat-[a-z0-9-]+-\d{4}-\d{2}-\d{2}\.json$/.test(download.suggestedFilename()),
      download.suggestedFilename(),
    );

    await trigger.click();
    const [markdownDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.locator('[data-chat-room-settings-action="get-markdown"]').click(),
    ]);
    const markdown = await readFile(await markdownDownload.path(), "utf8");
    record(
      "markdown_uses_safe_filename_and_current_room",
      /^wheelrouter-chat-[a-z0-9-]+-\d{4}-\d{2}-\d{2}\.md$/.test(
        markdownDownload.suggestedFilename(),
      ) &&
        markdown.includes("Keep this message while clearing models") &&
        !markdown.includes("message-settings-smoke") &&
        !markdown.includes("room-settings-smoke"),
      markdownDownload.suggestedFilename(),
    );
    record(
      "markdown_download_keeps_room_count",
      (await roomRows.count()) === roomCount + 1,
    );

    const modelCount = await page.locator('[data-chat-selected-models="true"] button[data-slot="chat-model-action"]').count();
    await trigger.click();
    await page.locator('[data-chat-room-settings-action="clear-chat"]').click();
    record("clear_chat_requires_confirmation", (await page.locator('[data-chat-room-settings-confirmation="clearChat"]').count()) === 1);
    await page.locator('.chat-room-settings-confirm').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-chat-message-role]').length === 0);
    record("clear_chat_preserves_models", (await page.locator('[data-chat-selected-models="true"] button[data-slot="chat-model-action"]').count()) === modelCount);
    await verifySessionZdr(page, "desktop");
    await verifySessionHistory(page, "desktop");
    record(
      "desktop_has_no_unexpected_browser_errors",
      browserErrors.length === 0,
      browserErrors.join(" | "),
    );
    await context.close();
  }

  {
    const { browserErrors, context, page } = await createFixtureContext(browser, { width: 390, height: 844 });
    await verifyDisplayPreferences(page, "mobile_390px");
    const trigger = page.locator('[data-chat-room-settings-trigger="true"]');
    const messages = page.locator('[data-chat-message-role]');
    const models = page.locator('[data-chat-selected-models="true"] button[data-slot="chat-model-action"]');
    const initialMessages = await messages.count();
    const initialModels = await models.count();
    await trigger.click();
    const popover = page.locator('[data-chat-room-settings-popover="true"]');
    const box = await popover.boundingBox();
    if (!box) throw new Error("mobile room settings popover has no bounding box");
    record("mobile_popover_stays_in_viewport", box.x >= 0 && box.y >= 0 && box.x + box.width <= 390 && box.y + box.height <= 844, JSON.stringify(box));
    record("mobile_page_has_no_horizontal_overflow", await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));

    await page.locator('[data-chat-room-settings-action="clear-models"]').click();
    const confirm = page.locator('.chat-room-settings-confirm');
    record("mobile_confirmation_receives_focus", await confirm.evaluate((element) => document.activeElement === element));
    await page.locator('.chat-room-settings-cancel').click();
    record("cancel_preserves_models", (await models.count()) === initialModels);
    await page.locator('[data-chat-room-settings-action="clear-models"]').click();
    await confirm.click();
    await page.waitForFunction(() => document.querySelectorAll('[data-chat-selected-models="true"] button[data-slot="chat-model-action"]').length === 0);
    record("clear_models_preserves_messages", (await messages.count()) === initialMessages);
    record("confirmation_restores_trigger_focus", await trigger.evaluate((element) => document.activeElement === element));

    const roomCount = await page.locator('[data-chat-room-row]').count();
    const imported = {
      object: "wheelrouter.chat_room_export",
      version: 1,
      exported_at: new Date().toISOString(),
      room: {
        title: "Imported smoke room",
        models: [{ key: "model-1", model_id: "openai/gpt-4.1-mini" }],
        messages: [{
          role: "user",
          content: "Imported safely",
          created_at: new Date().toISOString(),
          model_key: "model-1",
        }],
      },
    };
    await selectImportFile(page, {
      name: "room.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(imported)),
    });
    const review = page.locator('[data-chat-room-import-review="true"]');
    await review.waitFor({ state: "visible" });
    const reviewBox = await review.locator('.chat-room-import-dialog').boundingBox();
    record("mobile_import_review_stays_in_viewport", Boolean(reviewBox && reviewBox.x >= 0 && reviewBox.y >= 0 && reviewBox.x + reviewBox.width <= 390 && reviewBox.y + reviewBox.height <= 844), JSON.stringify(reviewBox));
    const cancelImport = review.getByRole("button").first();
    const confirmImport = review.getByRole("button").last();
    record(
      "import_review_initial_focus_inside",
      await review.evaluate((element) => element.contains(document.activeElement)),
    );
    await confirmImport.focus();
    await page.keyboard.press("Tab");
    record(
      "import_review_tab_wraps_to_cancel",
      await cancelImport.evaluate((element) => document.activeElement === element),
    );
    await page.keyboard.press("Shift+Tab");
    record(
      "import_review_shift_tab_wraps_to_confirm",
      await confirmImport.evaluate((element) => document.activeElement === element),
    );
    await page.keyboard.press("Escape");
    await review.waitFor({ state: "hidden" });
    record("escape_import_keeps_room_count", (await page.locator('[data-chat-room-row]').count()) === roomCount);
    record(
      "escape_import_restores_settings_focus",
      await trigger.evaluate((element) => document.activeElement === element),
    );

    await selectImportFile(page, {
      name: "invalid-room.json",
      mimeType: "application/json",
      buffer: Buffer.from("{invalid JSON"),
    });
    record(
      "invalid_json_reports_error_without_review",
      /not valid JSON|不是有效的 JSON/.test(await page.locator(".chat-status").textContent() ?? "") &&
        (await review.count()) === 0,
    );
    record("invalid_json_keeps_room_count", (await page.locator('[data-chat-room-row]').count()) === roomCount);

    await selectImportFile(page, {
      name: "oversized-room.json",
      mimeType: "application/json",
      buffer: Buffer.alloc(1024 * 1024 + 1, "x"),
    });
    record(
      "oversized_import_reports_error_without_review",
      /1 MB/.test(await page.locator(".chat-status").textContent() ?? "") &&
        (await review.count()) === 0,
    );
    record("oversized_import_keeps_room_count", (await page.locator('[data-chat-room-row]').count()) === roomCount);

    await selectImportFile(page, {
      name: "room.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(imported)),
    });
    await review.waitFor({ state: "visible" });
    await cancelImport.click();
    record("cancel_import_keeps_room_count", (await page.locator('[data-chat-room-row]').count()) === roomCount);

    await selectImportFile(page, {
      name: "room.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(imported)),
    });
    await review.waitFor({ state: "visible" });
    await confirmImport.click();
    await page.waitForFunction((count) => document.querySelectorAll('[data-chat-room-row]').length === count + 1, roomCount);
    record("confirm_import_adds_and_activates_room", (await page.locator('[data-chat-room-row]').count()) === roomCount + 1 && (await page.locator('.chat-room-open[aria-current="page"]').count()) === 1);
    await verifySessionZdr(page, "mobile_390px");
    await verifySessionHistory(page, "mobile_390px");
    record(
      "mobile_390px_has_no_unexpected_browser_errors",
      browserErrors.length === 0,
      browserErrors.join(" | "),
    );
    await context.close();
  }

  console.log(JSON.stringify({ object: "chat_room_settings_browser_smoke", status: "passed", assertions }, null, 2));
} finally {
  await browser.close();
}

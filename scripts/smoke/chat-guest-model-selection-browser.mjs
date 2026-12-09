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
const browser = await chromium.launch({ executablePath: chromePath, headless: true });
let smokeError = null;

try {
  const context = await browser.newContext({ viewport: { height: 900, width: 1440 } });
  const page = await context.newPage();
  const runtimeErrors = [];
  const callableRequests = [];
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/models/callable") {
      callableRequests.push(request.url());
    }
  });
  page.setDefaultTimeout(60_000);
  await page.goto(`${baseUrl}/chat?locale=en`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  await page.locator('[data-chat-workbench="ready"]').waitFor({ state: "visible" });
  await page.locator('[data-model-selection-state="signed_out"]').waitFor({ state: "visible" });

  record("guest_uses_no_private_callable_catalog", callableRequests.length === 0);
  record(
    "guest_send_starts_disabled",
    await page.locator("[data-chat-send]").isDisabled(),
  );

  const reasoningCategory = page.locator(
    '[data-chat-category-card="reasoning"]',
  );
  await reasoningCategory.waitFor({ state: "visible" });
  record("guest_empty_state_exposes_reasoning_models", true);
  await reasoningCategory.click();
  const picker = page.locator('[data-chat-model-picker="true"]');
  await picker.waitFor({ state: "visible" });
  const options = picker.locator("[data-chat-model-picker-option]");
  const optionCount = await options.count();
  record("guest_picker_exposes_preview_models", optionCount > 1, String(optionCount));

  const initialModel = await page
    .locator("[data-chat-selected-models] .chat-model-chip-trigger")
    .first()
    .getAttribute("title");
  let target = options.first();
  for (let index = 0; index < optionCount; index += 1) {
    const candidate = options.nth(index);
    if ((await candidate.getAttribute("title")) !== initialModel) {
      target = candidate;
      break;
    }
  }
  const selectedModel = await target.getAttribute("title");
  if (!selectedModel) throw new Error("preview option has no model id");
  await target.click();

  record(
    "guest_can_select_preview_model",
    (await page.locator(`[data-chat-selected-models] .chat-model-chip-trigger[title="${cssEscape(selectedModel)}"]`).count()) === 1,
    selectedModel,
  );
  record(
    "guest_selection_stays_local",
    await page.evaluate(
      ({ key, model }) => window.localStorage.getItem(key)?.includes(model) === true,
      { key: "ai-gateway-chat-rooms:v2:guest", model: selectedModel },
    ),
  );
  record(
    "guest_dispatch_remains_blocked",
    await page.locator("[data-chat-send]").isDisabled(),
  );
  record("guest_flow_has_no_runtime_errors", runtimeErrors.length === 0, runtimeErrors.join(" | "));

  console.log(JSON.stringify({
    assertions: assertions.length,
    object: "chat_guest_model_selection_browser_smoke",
    preview_models: optionCount,
    status: "passed",
    url: page.url(),
  }, null, 2));
} catch (error) {
  smokeError = error;
} finally {
  await Promise.race([
    browser.close(),
    new Promise((resolveTimeout) => setTimeout(resolveTimeout, 5_000)),
  ]);
}

if (smokeError) {
  console.error(JSON.stringify({
    assertions_passed: assertions.length,
    error: smokeError instanceof Error ? smokeError.message : String(smokeError),
    object: "chat_guest_model_selection_browser_smoke",
    status: "failed",
  }, null, 2));
  process.exit(1);
}

function record(name, passed, detail = "") {
  if (!passed) throw new Error(`${name}${detail ? `: ${detail}` : ""}`);
  assertions.push(name);
}

function cssEscape(value) {
  return value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

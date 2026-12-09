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

const browser = await chromium.launch({ executablePath: chromePath, headless: true });
const assertions = [];
let smokeError = null;

try {
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
  ]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    await page.goto(`${baseUrl}/chat?locale=en`, {
      timeout: 60_000,
      waitUntil: "domcontentloaded",
    });
    await page.locator('[data-chat-workbench="ready"]').waitFor({ state: "visible" });

    const stage = await requiredBox(page.locator(".chat-stage"), "chat stage");
    const grid = await requiredBox(page.locator(".chat-category-grid"), "category grid");
    const cards = page.locator('[data-chat-category-card]');
    const composer = await requiredBox(page.locator(".chat-composer-box"), "composer");
    const prompts = await requiredBox(
      page.locator(".chat-prompt-suggestion-row"),
      "prompt suggestions",
    );
    const footer = await requiredBox(page.locator(".chat-composer-shell"), "composer shell");
    const pageOverflow = await page.evaluate(() => ({
      x: document.documentElement.scrollWidth - window.innerWidth,
      y: document.documentElement.scrollHeight - window.innerHeight,
    }));

    record(`${viewport.width}x${viewport.height}_shows_four_categories`, await cards.count() === 4);
    record(`${viewport.width}x${viewport.height}_uses_scannable_grid_width`, grid.width >= 640, grid.width);
    record(`${viewport.width}x${viewport.height}_keeps_grid_in_stage`, grid.y >= stage.y && grid.y + grid.height <= stage.y + stage.height + 1);
    record(`${viewport.width}x${viewport.height}_keeps_prompts_above_composer`, prompts.y + prompts.height <= composer.y + 1);
    record(`${viewport.width}x${viewport.height}_keeps_composer_in_view`, footer.y + footer.height <= viewport.height + 1);
    record(`${viewport.width}x${viewport.height}_avoids_page_scroll`, pageOverflow.x <= 0 && pageOverflow.y <= 0, JSON.stringify(pageOverflow));

    const cardHeights = await cards.evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect().height),
    );
    record(
      `${viewport.width}x${viewport.height}_uses_dense_category_cards`,
      cardHeights.every((height) => height >= 88 && height <= 108),
      JSON.stringify(cardHeights),
    );
    record(
      `${viewport.width}x${viewport.height}_uses_single_line_composer_start`,
      composer.height <= 88,
      composer.height,
    );

    await context.close();
  }

  console.log(JSON.stringify({
    assertions: assertions.length,
    object: "chat_desktop_density_browser_smoke",
    status: "passed",
    viewports: ["1280x720", "1440x900"],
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
    object: "chat_desktop_density_browser_smoke",
    status: "failed",
  }, null, 2));
  process.exit(1);
}

async function requiredBox(locator, label) {
  await locator.waitFor({ state: "visible" });
  const box = await locator.boundingBox();
  if (!box) throw new Error(`${label} has no bounding box`);
  return box;
}

function record(name, passed, detail = "") {
  if (!passed) throw new Error(`${name}${detail === "" ? "" : `: ${detail}`}`);
  assertions.push(name);
}

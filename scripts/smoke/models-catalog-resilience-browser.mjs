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

const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
});
let smokeError = null;

try {
  const page = await browser.newPage();
  page.setDefaultTimeout(60_000);
  const pageErrors = [];
  let discoveryRequestReachedMock = false;
  let releaseDiscoveryResponse;
  const discoveryResponseGate = new Promise((resolve) => {
    releaseDiscoveryResponse = resolve;
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.route("**/api/discovery/models", async (route) => {
    discoveryRequestReachedMock = true;
    await discoveryResponseGate;
    await route.fulfill({
      body: JSON.stringify({ data: [] }),
      contentType: "application/json",
      status: 200,
    });
  });

  await page.goto(`${baseUrl}/models`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  await page.locator(".model-reference-row").first().waitFor({
    state: "visible",
    timeout: 30_000,
  });
  const initialRows = await page.locator(".model-reference-row").count();
  const initialCatalogSource = await page
    .locator(".model-directory")
    .getAttribute("data-model-catalog-unified");
  releaseDiscoveryResponse();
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
  const directory = page.locator(
    '[data-model-catalog-unified="discovery-and-callable"]',
  );
  await directory.waitFor({ state: "visible", timeout: 30_000 });
  await directory.locator(".model-directory-filters").waitFor({
    state: "visible",
  });
  await directory.locator(".model-directory-modalities").waitFor({
    state: "visible",
  });
  await directory.locator("[data-model-catalog-fallback]").waitFor({
    state: "visible",
    timeout: 30_000,
  });

  const rows = await directory.locator(".model-reference-row").count();
  const failed = [];
  if (initialRows <= 18) {
    failed.push(
      `initial render flashed the ${initialRows}-model local fallback`,
    );
  }
  if (initialCatalogSource !== "discovery-and-callable") {
    failed.push(
      `initial catalog source was ${initialCatalogSource ?? "missing"}`,
    );
  }
  if (!discoveryRequestReachedMock) {
    failed.push("discovery request did not reach the browser mock");
  }
  if (rows <= 18) {
    failed.push(`refresh failure fell back to ${rows} local-only rows`);
  }
  if (pageErrors.length > 0) {
    failed.push(`page errors: ${pageErrors.join(" | ")}`);
  }
  if ((await directory.locator("[data-model-catalog-fallback]").count()) !== 1) {
    failed.push("missing recoverable failure notice");
  }
  if ((await page.locator("[data-model-catalog-view]").count()) !== 0) {
    failed.push("legacy split catalog control is still rendered");
  }
  if ((await page.locator(".docs-hero").count()) !== 0) {
    failed.push("legacy models hero is still rendered");
  }
  await page
    .getByRole("searchbox", { name: /Search|搜索/ })
    .fill("GPT-4.1 Mini");
  await page
    .locator(".model-reference-row")
    .filter({ hasText: "GPT-4.1 Mini" })
    .waitFor({ state: "visible" });
  if ((await directory.locator(".model-reference-row").count()) !== 1) {
    failed.push("model search did not narrow the unified directory");
  }
  await directory.locator(".model-directory-display button").nth(1).click();
  await directory
    .locator('.model-reference-list[data-model-display="table"]')
    .waitFor({ state: "visible" });
  if (
    (await directory.locator(".model-reference-list.is-table").count()) !== 1
  ) {
    failed.push("table display control did not update the directory");
  }

  const personalizedPage = await browser.newPage();
  personalizedPage.setDefaultTimeout(60_000);
  personalizedPage.on("pageerror", (error) => pageErrors.push(error.message));
  let personalizedSessionReachedMock = false;
  let personalizedCallableReachedMock = false;
  await installAuthenticatedSessionFixture(personalizedPage, () => {
    personalizedSessionReachedMock = true;
  });
  await personalizedPage.route("**/api/models/callable", async (route) => {
    personalizedCallableReachedMock = true;
    await route.fulfill({
      body: JSON.stringify({
        data: [
          {
            billingMode: "external_byok",
            capabilities: {
              contextWindow: 32768,
              input: ["text"],
              output: ["text"],
            },
            categories: ["text"],
            id: "fixture/runtime-model",
            name: "Runtime model",
            ownedBy: "fixture",
            pricing: {
              inputPerMillionUsd: 0.25,
              outputPerMillionUsd: 0.5,
            },
            provider: "openrouter",
            supportedParameters: ["stream", "tools"],
            upstreamModel: "fixture/runtime-model",
          },
        ],
        source: "session_byok",
      }),
      contentType: "application/json",
      status: 200,
    });
  });
  await personalizedPage.route("**/api/discovery/models", async (route) => {
    await route.fulfill({
      body: JSON.stringify({ data: [] }),
      contentType: "application/json",
      status: 200,
    });
  });
  await personalizedPage.goto(`${baseUrl}/models`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  await personalizedPage.waitForFunction(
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
  await personalizedPage
    .locator('[data-model-id="fixture/runtime-model"]')
    .waitFor({
      state: "visible",
    });
  if (!personalizedSessionReachedMock) {
    failed.push("personalized session request did not reach the browser mock");
  }
  if (!personalizedCallableReachedMock) {
    failed.push(
      "authenticated callable request did not reach the browser mock",
    );
  }
  if (pageErrors.length > 0) {
    failed.push(`page errors: ${pageErrors.join(" | ")}`);
  }

  if (failed.length > 0) throw new Error(failed.join("; "));

  console.log(
    JSON.stringify(
      {
        assertions: 13,
        browser: "system_chrome",
        cached_snapshot_rows: rows,
        initial_catalog_rows: initialRows,
        personalized_callable_rows: 1,
        object: "models_catalog_resilience_browser_smoke",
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
  console.error(smokeError);
  process.exit(1);
}

process.exit(0);

async function installAuthenticatedSessionFixture(page, onRequest) {
  await page.route("**/api/auth/get-session", async (route) => {
    onRequest();
    await route.fulfill({
      body: JSON.stringify({
        session: {
          id: "fixture-session",
          userId: "fixture-user",
          expiresAt: "2026-07-18T00:00:00.000Z",
        },
        user: {
          id: "fixture-user",
          name: "Fixture user",
          email: "fixture@example.test",
          emailVerified: true,
        },
      }),
      contentType: "application/json",
      status: 200,
    });
  });
}

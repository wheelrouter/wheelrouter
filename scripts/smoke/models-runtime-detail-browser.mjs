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

const runtimeModel = {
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
};
const assertions = [];
const pageErrors = [];
const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
});

try {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  page.on("pageerror", (error) => pageErrors.push(error.message));
  let sessionRequestCount = 0;
  let callableRequestCount = 0;

  await installAuthenticatedSessionFixture(page, () => {
    sessionRequestCount += 1;
  });
  await page.route("**/api/models/callable", async (route) => {
    callableRequestCount += 1;
    await route.fulfill({
      body: JSON.stringify({
        data: [runtimeModel],
        source: "session_byok",
      }),
      contentType: "application/json",
      status: 200,
    });
  });
  await page.route("**/api/discovery/models", async (route) => {
    await route.fulfill({
      body: JSON.stringify({ data: [] }),
      contentType: "application/json",
      status: 200,
    });
  });

  await openRuntimeDirectory(page);
  record(
    "runtime_directory_requires_authenticated_session_fact",
    sessionRequestCount > 0,
    `session requests=${sessionRequestCount}`,
  );
  record(
    "runtime_directory_reads_authenticated_callable_catalog",
    callableRequestCount > 0,
    `callable requests=${callableRequestCount}`,
  );
  const row = page.locator(
    '.model-reference-row[data-model-id="fixture/runtime-model"]',
  );
  const internalLinks = row.locator('a[href="/models/fixture/runtime-model"]');
  record(
    "runtime_row_title_and_view_details_are_internal_links",
    (await internalLinks.count()) === 2,
    `expected 2 internal links, received ${await internalLinks.count()}`,
  );

  await internalLinks.first().click();
  await verifyRuntimeDetail(page, "title");

  await openRuntimeDirectory(page);
  await page
    .locator('.model-reference-row[data-model-id="fixture/runtime-model"]')
    .getByRole("link", { name: /View details|查看详情/i })
    .click();
  await verifyRuntimeDetail(page, "view_details");

  const realCatalogPage = await context.newPage();
  realCatalogPage.setDefaultTimeout(60_000);
  realCatalogPage.on("pageerror", (error) => pageErrors.push(error.message));
  await realCatalogPage.goto(`${baseUrl}/models`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  await realCatalogPage.waitForFunction(
    () =>
      document.querySelectorAll(
        ".model-directory .model-reference-row[data-model-id]",
      ).length >= 400,
  );
  const catalogLinkAudit = await realCatalogPage
    .locator(".model-reference-row[data-model-id]")
    .evaluateAll((rows) =>
      rows.map((row) => {
        const modelId = row.getAttribute("data-model-id") ?? "";
        const expectedPath = `/models/${modelId}`;
        const links = Array.from(row.querySelectorAll("a")).map((link) =>
          link.getAttribute("href"),
        );
        return {
          links,
          modelId,
          valid:
            links.filter(
              (href) =>
                href !== null &&
                decodeURIComponent(
                  new URL(href, window.location.href).pathname,
                ) === expectedPath,
            ).length === 2,
        };
      }),
    );
  const catalogLinkFailures = catalogLinkAudit.filter((row) => !row.valid);
  record(
    "every_visible_catalog_model_has_title_and_view_details_internal_links",
    catalogLinkAudit.length >= 400 && catalogLinkFailures.length === 0,
    catalogLinkFailures
      .slice(0, 10)
      .map((row) => `${row.modelId}: ${row.links.join(", ")}`)
      .join(" | "),
  );
  record(
    "real_catalog_has_no_competitor_outbound_links",
    (await realCatalogPage.locator('a[href*="openrouter.ai"]').count()) === 0,
  );

  await realCatalogPage.goto(`${baseUrl}/models/deepgram/aura-2`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  const discoveryAlternate = realCatalogPage.locator(
    'head link[rel="alternate"][type="application/json"][href="/api/discovery/models/deepgram/aura-2"]',
  );
  record(
    "discovery_detail_head_links_internal_json_api",
    (await discoveryAlternate.count()) === 1,
  );
  const discoveryProduct = await realCatalogPage
    .locator('head script[type="application/ld+json"]')
    .evaluateAll((scripts) => {
      for (const script of scripts) {
        try {
          const value = JSON.parse(script.textContent ?? "");
          if (
            value?.["@type"] === "Product" &&
            value?.sku === "deepgram/aura-2"
          ) {
            return value;
          }
        } catch {
          // Ignore unrelated structured-data scripts.
        }
      }
      return null;
    });
  const structuredProperties = Array.isArray(
    discoveryProduct?.additionalProperty,
  )
    ? discoveryProduct.additionalProperty
    : [];
  record(
    "discovery_product_jsonld_uses_only_published_facts",
    discoveryProduct !== null &&
      discoveryProduct.offers === undefined &&
      structuredProperties.some(
        (property) =>
          property.name === "Input modalities" && property.value === "text",
      ) &&
      structuredProperties.some(
        (property) =>
          property.name === "Output modalities" && property.value === "speech",
      ) &&
      !structuredProperties.some(
        (property) => property.name === "Context window",
      ),
  );
  await realCatalogPage.close();

  record(
    "runtime_detail_has_no_page_errors",
    pageErrors.length === 0,
    pageErrors.join(" | "),
  );

  const failed = assertions.filter((assertion) => !assertion.passed);
  const output = {
    assertions: assertions.length,
    failed,
    object: "models_runtime_detail_browser_gate",
    status: failed.length ? "failed" : "passed",
    url: `${baseUrl}/models`,
  };

  if (failed.length) {
    console.error(JSON.stringify(output, null, 2));
    throw new Error(failed.map((item) => item.name).join(", "));
  }
  console.log(JSON.stringify(output, null, 2));
} finally {
  await browser.close();
}

async function openRuntimeDirectory(page) {
  await page.goto(`${baseUrl}/models`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  await page
    .locator('.model-reference-row[data-model-id="fixture/runtime-model"]')
    .waitFor({ state: "visible" });
}

async function verifyRuntimeDetail(page, entryPoint) {
  await page.waitForURL(
    (url) => url.pathname === "/models/fixture/runtime-model",
  );
  const detail = page.locator(
    '[data-model-detail-id="fixture/runtime-model"][data-model-source="session_byok"]',
  );
  await detail.waitFor({ state: "visible" });
  const text = await detail.innerText();
  record(`${entryPoint}_opens_runtime_detail`, (await detail.count()) === 1);
  record(
    `${entryPoint}_shows_session_source`,
    /Current session BYOK catalog|当前会话 BYOK 目录/i.test(text),
  );
  record(
    `${entryPoint}_shows_real_provider_and_billing`,
    /Provider[\s\S]*openrouter/i.test(text) && /external_byok/i.test(text),
  );
  record(
    `${entryPoint}_shows_published_price_context_and_capabilities`,
    /\$0\.25\s*\/\s*M tokens/i.test(text) &&
      /\$0\.5\s*\/\s*M tokens/i.test(text) &&
      /32,768 tokens/i.test(text) &&
      /stream/i.test(text) &&
      /tools/i.test(text),
  );
  record(
    `${entryPoint}_quick_start_uses_exact_runtime_model`,
    (
      await detail.locator('[data-model-quick-start="true"]').innerText()
    ).includes('"fixture/runtime-model"'),
  );
  record(
    `${entryPoint}_has_no_competitor_outbound_link`,
    (await detail.locator('a[href*="openrouter.ai"]').count()) === 0,
  );
}

function record(name, passed, detail = "") {
  assertions.push({ detail, name, passed: Boolean(passed) });
}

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

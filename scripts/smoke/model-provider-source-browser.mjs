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
const assertions = [];
const pageErrors = [];

if (!existsSync(chromePath)) {
  throw new Error(`Chrome executable not found: ${chromePath}`);
}

const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
});

try {
  const context = await browser.newContext({
    viewport: { height: 844, width: 390 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await verifySource(page, {
    expectedHref: "https://developers.deepgram.com/docs/tts-models",
    expectedKind: "modality_docs",
    expectedLabel: /Official modality documentation|模态官方文档/i,
    modelId: "deepgram/aura-2",
  });
  await verifySource(page, {
    expectedHref:
      "https://developers.deepgram.com/docs/stt/getting-started",
    expectedKind: "modality_docs",
    expectedLabel: /Official modality documentation|模态官方文档/i,
    modelId: "deepgram/nova-3",
  });
  await verifySource(page, {
    expectedHref: "https://docs.cohere.com/docs/rerank-overview",
    expectedKind: "modality_docs",
    expectedLabel: /Official modality documentation|模态官方文档/i,
    modelId: "cohere/rerank-v3.5",
  });
  await verifySource(page, {
    expectedHref: "https://www.recraft.ai/docs/api-reference/endpoints",
    expectedKind: "modality_docs",
    expectedLabel: /Official modality documentation|模态官方文档/i,
    modelId: "recraft/recraft-v3",
  });
  await verifySource(page, {
    expectedHref: "https://platform.moonshot.ai/docs",
    expectedKind: "general_docs",
    expectedLabel: /Provider developer documentation|厂商开发文档/i,
    modelId: "moonshotai/kimi-k3",
  });

  record(
    "provider_source_pages_have_no_page_errors",
    pageErrors.length === 0,
    pageErrors.join(" | "),
  );

  const failed = assertions.filter((assertion) => !assertion.passed);
  const output = JSON.stringify(
    {
      assertions: assertions.length,
      failed: failed.map(({ detail, name }) => ({ detail, name })),
      object: "model_provider_source_browser_gate",
      status: failed.length === 0 ? "passed" : "failed",
    },
    null,
    2,
  );

  if (failed.length > 0) {
    console.error(output);
    process.exitCode = 1;
  } else {
    console.log(output);
  }

  async function verifySource(
    targetPage,
    { expectedHref, expectedKind, expectedLabel, modelId },
  ) {
    await targetPage.goto(`${baseUrl}/models/${modelId}`, {
      timeout: 60_000,
      waitUntil: "domcontentloaded",
    });
    const section = targetPage.locator("[data-model-provider-endpoints]");
    await section.waitFor({ state: "visible" });
    const link = section
      .locator(`a[data-provider-source-kind="${expectedKind}"]`)
      .first();
    await link.waitFor({ state: "visible" });
    const label = (await link.innerText()).replaceAll(/\s+/g, " ").trim();
    record(`${modelId}_source_kind`, true, expectedKind);
    record(`${modelId}_source_label`, expectedLabel.test(label), label);
    record(
      `${modelId}_source_href`,
      (await link.getAttribute("href")) === expectedHref,
      (await link.getAttribute("href")) ?? "",
    );
    record(
      `${modelId}_source_opens_new_tab`,
      (await link.getAttribute("target")) === "_blank" &&
        (await link.getAttribute("rel"))?.includes("noreferrer"),
    );
    const linkBox = await link.boundingBox();
    record(
      `${modelId}_source_link_is_visible_on_mobile`,
      Boolean(
        linkBox &&
          linkBox.x >= 0 &&
          linkBox.y >= 0 &&
          linkBox.x + linkBox.width <= 390,
      ),
      JSON.stringify(linkBox),
    );
    record(
      `${modelId}_has_no_competitor_link`,
      (await targetPage.locator('a[href*="openrouter.ai"]').count()) === 0,
    );
    const detailSource = targetPage.locator(
      `footer.discovery-model-sources a[data-provider-source-kind="${expectedKind}"]`,
    );
    await detailSource.waitFor({ state: "visible" });
    const detailLabel = (await detailSource.innerText())
      .replaceAll(/\s+/g, " ")
      .trim();
    record(
      `${modelId}_detail_source_label`,
      expectedLabel.test(detailLabel),
      detailLabel,
    );
    record(
      `${modelId}_detail_source_kind`,
      (await detailSource.getAttribute("data-provider-source")) ===
        "provider_official",
      (await detailSource.getAttribute("data-provider-source")) ?? "",
    );
    record(
      `${modelId}_detail_source_href`,
      (await detailSource.getAttribute("href")) === expectedHref,
      (await detailSource.getAttribute("href")) ?? "",
    );
  }
} finally {
  await browser.close();
}

function record(name, passed, detail = "") {
  assertions.push({ detail, name, passed: Boolean(passed) });
}

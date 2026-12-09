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
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  page.on("pageerror", (error) => {
    pageErrors.push({ message: error.message, url: page.url() });
  });

  const catalogResponse = await context.request.get(
    `${baseUrl}/api/discovery/models`,
    {
      failOnStatusCode: false,
      headers: { accept: "application/json" },
      timeout: 60_000,
    },
  );
  record(
    "official_discovery_catalog_is_available",
    catalogResponse.ok(),
    `GET /api/discovery/models -> ${catalogResponse.status()}`,
  );

  const catalog = catalogResponse.ok() ? await catalogResponse.json() : {};
  const models = Array.isArray(catalog.models) ? catalog.models : [];
  const samples = selectSamples(models);

  for (const [kind, model] of Object.entries(samples)) {
    record(
      `${kind}_pricing_sample_exists`,
      Boolean(model),
      model?.id ?? `no ${kind} sample found in discovery catalog`,
    );
  }

  if (samples.text) {
    const summary = await openPricingSummary(page, samples.text.id);
    const rows = await readPricingRows(summary);
    const labels = rows.map((row) => row.label);
    const text = await summary.innerText();

    record(
      "kimi_price_summary_labels_input_output_and_cache_read",
      hasLabel(labels, /^(?:Input|输入)$/i) &&
        hasLabel(labels, /^(?:Output|输出)$/i) &&
        hasLabel(labels, /^(?:Cache read|缓存读取)$/i),
      JSON.stringify(rows),
    );
    record(
      "kimi_cache_read_is_a_separate_labeled_row",
      rows.some(
        (row) =>
          /^(?:Cache read|缓存读取)$/i.test(row.label) &&
          /\$0\.3(?:0+)?\s*\/\s*(?:M|百万)\s*(?:tokens?|token|令牌)/i.test(
            row.value,
          ),
      ),
      JSON.stringify(rows),
    );
    record(
      "kimi_summary_does_not_use_unlabeled_three_value_in_out_copy",
      !/(?:In\s*\/\s*out price|输入\s*\/\s*输出价格)/i.test(text) &&
        rows.length >= 3 &&
        rows.every((row) => row.label.length > 0 && row.value.length > 0),
      text,
    );
  }

  if (samples.speech) {
    const summary = await openPricingSummary(page, samples.speech.id);
    const text = await summary.innerText();

    record(
      "aura_speech_price_uses_character_unit",
      /\$30(?:\.00)?\s*\/\s*(?:M\s*characters?|百万字符)/i.test(text),
      text,
    );
    record(
      "aura_speech_price_does_not_claim_token_unit_or_free",
      !/(?:M|million|百万)\s*(?:tokens?|token|令牌)|(?:Free|免费)/i.test(
        text,
      ),
      text,
    );
  }

  if (samples.embeddings) {
    const summary = await openPricingSummary(page, samples.embeddings.id);
    const rows = await readPricingRows(summary);
    const text = await summary.innerText();

    record(
      "embeddings_input_price_uses_token_unit",
      rows.some(
        (row) =>
          /^(?:Input|输入)$/i.test(row.label) &&
          /\$\d+(?:\.\d+)?\s*\/\s*(?:M|百万)\s*(?:tokens?|token)/i.test(
            row.value,
          ),
      ),
      `${samples.embeddings.id}: ${JSON.stringify(rows)}`,
    );
    record(
      "embeddings_zero_completion_is_not_free",
      /(?:Not applicable|不适用)/i.test(text) && !/(?:Free|免费)/i.test(text),
      `${samples.embeddings.id}: ${text}`,
    );
  }

  if (samples.image) {
    const summary = await openPricingSummary(page, samples.image.id);
    const text = await summary.innerText();
    const hasSpecializedUnit =
      /(?:\/|per)\s*(?:generated\s+)?(?:images?|megapixels?)|每张(?:图|图片|图像)|每百万像素|图像\s*token/i.test(
        text,
      );
    const explicitlyUnpublished =
      /unit\s*(?:is\s*)?(?:not published|unavailable|unknown)|单位(?:尚)?未公布|计价单位(?:尚)?未公开/i.test(
        text,
      );

    record(
      "image_price_uses_specialized_unit_or_explicitly_unpublished",
      hasSpecializedUnit || explicitlyUnpublished,
      `${samples.image.id}: ${text}`,
    );
    record(
      "image_price_does_not_invent_generic_token_or_free_pricing",
      !/(?:M|million|百万)\s*(?:tokens?|token|令牌)|(?:Free|免费)/i.test(
        text,
      ),
      `${samples.image.id}: ${text}`,
    );
  }

  if (samples.rerank) {
    const summary = await openPricingSummary(page, samples.rerank.id);
    const text = await summary.innerText();

    record(
      "rerank_zero_price_is_explicitly_unpublished",
      /(?:Rate not published|费率未公布)/i.test(text),
      text,
    );
    record(
      "rerank_zero_price_is_not_rendered_as_free_zero_or_tokens",
      !/(?:Free|免费)|\$0(?:\.0+)?|(?:M|million|百万)\s*(?:tokens?|token|令牌)/i.test(
        text,
      ),
      text,
    );
  }

  record(
    "pricing_pages_have_no_page_errors",
    pageErrors.length === 0,
    pageErrors.map((error) => `${error.url}: ${error.message}`).join(" | "),
  );

  const failed = assertions.filter((assertion) => !assertion.passed);
  const result = {
    assertions: assertions.length,
    browser: "system_chrome",
    failed: failed.map(({ detail, name }) => ({ detail, name })),
    object: "model_pricing_units_browser_gate",
    samples: Object.fromEntries(
      Object.entries(samples)
        .filter(([, model]) => Boolean(model))
        .map(([kind, model]) => [kind, model.id]),
    ),
    status: failed.length === 0 ? "passed" : "failed",
    url: `${baseUrl}/models`,
  };

  const output = JSON.stringify(result, null, 2);
  if (failed.length > 0) {
    console.error(output);
    throw new Error(
      `model pricing units gate failed: ${failed
        .map((assertion) => assertion.name)
        .join(", ")}`,
    );
  }

  console.log(output);
} finally {
  await browser.close();
}

function selectSamples(models) {
  const byId = new Map(models.map((model) => [model.id, model]));
  const outputs = (model) =>
    Array.isArray(model?.architecture?.outputModalities)
      ? model.architecture.outputModalities
      : [];
  const choose = (preferredIds, predicate) =>
    preferredIds.map((id) => byId.get(id)).find(predicate) ??
    models.find(predicate) ??
    null;

  return {
    text: choose(
      ["moonshotai/kimi-k3"],
      (model) =>
        outputs(model).includes("text") &&
        Number(model.pricing?.prompt) > 0 &&
        Number(model.pricing?.completion) > 0 &&
        Number(model.pricing?.input_cache_read) > 0,
    ),
    speech: choose(
      ["deepgram/aura-2"],
      (model) =>
        outputs(model).length === 1 &&
        outputs(model).includes("speech") &&
        Number(model.pricing?.prompt) > 0,
    ),
    embeddings: choose(
      ["openai/text-embedding-3-small"],
      (model) =>
        outputs(model).length === 1 &&
        outputs(model).includes("embeddings") &&
        Number(model.pricing?.prompt) > 0 &&
        isExplicitZero(model.pricing?.completion),
    ),
    image: choose(
      ["black-forest-labs/flux.2-pro", "black-forest-labs/flux.2-flex"],
      (model) =>
        outputs(model).length === 1 &&
        outputs(model).includes("image") &&
        (Number(model.pricing?.image_output) > 0 ||
          Number(model.pricing?.image_token) > 0),
    ),
    rerank: choose(
      ["cohere/rerank-4-pro", "cohere/rerank-v3.5"],
      (model) =>
        outputs(model).length === 1 &&
        outputs(model).includes("rerank") &&
        isExplicitZero(model.pricing?.prompt) &&
        isExplicitZero(model.pricing?.completion),
    ),
  };
}

function isExplicitZero(value) {
  return (
    (typeof value === "number" && Object.is(value, 0)) ||
    (typeof value === "string" && value.trim() !== "" && Number(value) === 0)
  );
}

async function openPricingSummary(page, modelId) {
  await page.goto(`${baseUrl}/models/${modelId}`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  const detail = page.locator(`[data-model-detail-id="${modelId}"]`);
  await detail.waitFor({ state: "visible" });

  const summary = detail.locator(".discovery-model-pricing-summary");
  await summary.waitFor({ state: "visible" });
  await page.waitForFunction(
    (id) => {
      const element = document.querySelector(
        `[data-model-detail-id="${id}"] .discovery-model-pricing-summary`,
      );
      return Boolean(element?.textContent?.trim());
    },
    modelId,
    { timeout: 60_000 },
  );
  return summary;
}

async function readPricingRows(summary) {
  return summary.locator("dl > div").evaluateAll((rows) =>
    rows.map((row) => ({
      label: row.querySelector("dt")?.textContent?.trim() ?? "",
      value: row.querySelector("dd")?.textContent?.trim() ?? "",
    })),
  );
}

function hasLabel(labels, pattern) {
  return labels.some((label) => pattern.test(label));
}

function record(name, passed, detail = "") {
  assertions.push({ detail, name, passed: Boolean(passed) });
}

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
    pageErrors.push({
      message: error.message,
      url: page.url(),
    });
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

  const catalogPayload = catalogResponse.ok()
    ? await catalogResponse.json()
    : {};
  const models = Array.isArray(catalogPayload.models)
    ? catalogPayload.models
    : [];
  const samples = selectModalitySamples(models);

  for (const modality of [
    "text",
    "speech",
    "image",
    "rerank",
    "transcription",
  ]) {
    record(
      `${modality}_sample_selected_from_official_catalog`,
      Boolean(samples[modality]),
      samples[modality]
        ? `selected ${samples[modality].id}`
        : `no official ${modality} model matched the selection policy`,
    );
  }

  for (const [modality, model] of Object.entries(samples)) {
    if (!model) continue;

    const assertionStart = assertions.length;
    const errorStart = pageErrors.length;

    try {
      await enterDetailFromDirectory(page, modality, model);

      const detail = page.locator(`[data-model-detail-id="${model.id}"]`);
      await detail.waitFor({ state: "visible" });
      record(
        `${modality}_detail_route_matches_model`,
        decodeURIComponent(new URL(page.url()).pathname) ===
          `/models/${model.id}`,
        page.url(),
      );
      record(
        `${modality}_detail_has_real_identity`,
        await hasNonPlaceholderIdentity(detail, model),
        `expected official name and description for ${model.id}`,
      );

      await verifyNoOpenRouterOutboundLinks(page, detail, modality);
      await verifyInternalCompare(detail, modality, model);
      await verifyQuickStartAndEligibilityRecovery(detail, modality, model);
      await verifyContextPresentation(detail, modality, model);
      await verifyModalityPricing(detail, modality, model);
      await verifyProviderEndpointCount(detail, modality);
      await verifyShareableHash(page, detail, modality);

      const internalLinkFailures = await checkInternalLinks(
        context,
        page,
        detail,
      );
      record(
        `${modality}_detail_has_no_bad_internal_links`,
        internalLinkFailures.length === 0,
        internalLinkFailures.join(" | "),
      );

      const modelPageErrors = pageErrors.slice(errorStart);
      record(
        `${modality}_detail_has_no_page_errors`,
        modelPageErrors.length === 0,
        modelPageErrors
          .map((error) => `${error.url}: ${error.message}`)
          .join(" | "),
      );
    } catch (error) {
      record(
        `${modality}_browser_flow_completed`,
        false,
        error instanceof Error ? error.message : String(error),
      );
    }

    const modalityAssertions = assertions.slice(assertionStart);
    record(
      `${modality}_gate_passed`,
      modalityAssertions.length > 0 &&
        modalityAssertions.every((assertion) => assertion.passed),
      modalityAssertions
        .filter((assertion) => !assertion.passed)
        .map(
          (assertion) =>
            `${assertion.name}${assertion.detail ? `: ${assertion.detail}` : ""}`,
        )
        .join(" | "),
    );
  }

  const failed = assertions.filter((assertion) => !assertion.passed);
  const result = {
    assertions: assertions.length,
    browser: "system_chrome",
    failed: failed.map(({ detail, name }) => ({ detail, name })),
    object: "models_modality_detail_browser_gate",
    samples: Object.fromEntries(
      Object.entries(samples)
        .filter(([, model]) => Boolean(model))
        .map(([modality, model]) => [modality, model.id]),
    ),
    status: failed.length === 0 ? "passed" : "failed",
    url: `${baseUrl}/models`,
  };

  const output = JSON.stringify(result, null, 2);
  if (failed.length > 0) {
    console.error(output);
    throw new Error(
      `models modality detail gate failed: ${failed
        .map((assertion) => assertion.name)
        .join(", ")}`,
    );
  }

  console.log(output);
} finally {
  await browser.close();
}

function selectModalitySamples(models) {
  const byId = new Map(models.map((model) => [model.id, model]));
  const choose = (preferredIds, predicate) =>
    preferredIds.map((id) => byId.get(id)).find(predicate) ??
    models.find(predicate) ??
    null;
  const outputs = (model) =>
    Array.isArray(model?.architecture?.outputModalities)
      ? model.architecture.outputModalities
      : [];
  const hasOutput = (model, modality) => outputs(model).includes(modality);

  return {
    text: choose(
      ["moonshotai/kimi-k3", "anthropic/claude-sonnet-4.5"],
      (model) =>
        hasOutput(model, "text") &&
        outputs(model).length === 1 &&
        model.contextLength > 0 &&
        Number(model.pricing?.prompt) > 0 &&
        Number(model.pricing?.completion) > 0,
    ),
    speech: choose(
      ["deepgram/aura-2", "minimax/speech-2.8-hd"],
      (model) =>
        hasOutput(model, "speech") && Number(model.pricing?.prompt) > 0,
    ),
    image: choose(
      ["black-forest-labs/flux.2-pro", "black-forest-labs/flux.2-flex"],
      (model) =>
        hasOutput(model, "image") &&
        (Number(model.pricing?.image_output) > 0 ||
          Number(model.pricing?.image_token) > 0),
    ),
    rerank: choose(
      ["cohere/rerank-4-pro", "cohere/rerank-v3.5"],
      (model) =>
        hasOutput(model, "rerank") &&
        Number(model.pricing?.prompt) === 0 &&
        Number(model.pricing?.completion) === 0,
    ),
    transcription: choose(
      ["deepgram/nova-3", "openai/whisper-1"],
      (model) =>
        hasOutput(model, "transcription") &&
        model.contextLength === 0 &&
        Number(model.pricing?.prompt) >= 0.001,
    ),
  };
}

async function enterDetailFromDirectory(page, modality, model) {
  await page.goto(`${baseUrl}/models`, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  const directory = page.locator(".model-directory");
  await directory.waitFor({ state: "visible" });

  const row = directory.locator(
    `.model-reference-row[data-model-id="${model.id}"]`,
  );
  await row.waitFor({ state: "attached", timeout: 60_000 });
  record(
    `${modality}_model_is_visible_in_directory`,
    (await row.count()) === 1,
    model.id,
  );

  const expectedPath = `/models/${model.id}`;
  const detailLink = row.locator(`a[href="${expectedPath}"]`).first();
  const href = await detailLink.getAttribute("href");
  record(
    `${modality}_directory_uses_internal_detail_link`,
    href === expectedPath,
    `expected ${expectedPath}, received ${href ?? "no href"}`,
  );

  await Promise.all([
    page.waitForURL(
      (url) => decodeURIComponent(url.pathname) === expectedPath,
      { timeout: 60_000 },
    ),
    detailLink.click(),
  ]);
}

async function hasNonPlaceholderIdentity(detail, model) {
  const heading = await detail.locator("h1").first().innerText();
  const description = await detail
    .locator(".discovery-model-description p")
    .first()
    .innerText();
  return (
    heading.trim() === model.name.trim() &&
    description.trim().length >= 20 &&
    !/lorem ipsum|placeholder|coming soon|敬请期待/i.test(description)
  );
}

async function verifyNoOpenRouterOutboundLinks(page, detail, modality) {
  const outboundHrefs = await page
    .locator('a[href*="openrouter.ai"]')
    .evaluateAll((links) =>
      links
        .map((link) => link.getAttribute("href"))
        .filter((href) => typeof href === "string"),
    );
  record(
    `${modality}_page_has_no_clickable_openrouter_links`,
    outboundHrefs.length === 0,
    outboundHrefs.join(" | "),
  );

  const detailText = await detail.innerText();
  record(
    `${modality}_page_has_no_official_details_outbound_cta`,
    !/(?:Official details|官方详情)/i.test(detailText),
    "remove outbound Official details CTA and keep users in this product",
  );
}

async function verifyInternalCompare(detail, modality, model) {
  const compareLinks = detail.locator('a[href^="/compare"]');
  const hrefs = await compareLinks.evaluateAll((links) =>
    links
      .map((link) => link.getAttribute("href"))
      .filter((href) => typeof href === "string"),
  );
  const matchingHref = hrefs.find((href) => {
    const url = new URL(href, baseUrl);
    const selectedModels = [
      ...url.searchParams.getAll("model"),
      ...url.searchParams.getAll("models"),
    ].flatMap((value) => value.split(","));
    return selectedModels.includes(model.id);
  });

  record(
    `${modality}_detail_compare_stays_inside_product`,
    Boolean(matchingHref),
    hrefs.length
      ? `internal Compare links did not select ${model.id}: ${hrefs.join(" | ")}`
      : "no internal /compare link found",
  );
}

async function verifyQuickStartAndEligibilityRecovery(detail, modality, model) {
  const explicitQuickStart = detail.locator(
    "#quick-start, [data-model-quick-start]",
  );
  const labelledQuickStart = detail
    .locator("section")
    .filter({ hasText: /Quick Start|快速开始/i });
  const quickStart =
    (await explicitQuickStart.count()) > 0
      ? explicitQuickStart.first()
      : labelledQuickStart.first();
  const quickStartExists = (await quickStart.count()) > 0;

  record(
    `${modality}_detail_has_quick_start_surface`,
    quickStartExists,
    `missing Quick Start for ${model.id}`,
  );

  const availability = detail.locator(".discovery-model-availability").first();
  const availabilityText =
    (await availability.count()) > 0 ? await availability.innerText() : "";
  const isCallable = /Verified callable on this gateway|本站已验证可调用/i.test(
    availabilityText,
  );

  if (isCallable) {
    const quickStartText = quickStartExists ? await quickStart.innerText() : "";
    record(
      `${modality}_quick_start_references_exact_model`,
      quickStartText.includes(model.id),
      `Quick Start does not contain ${model.id}`,
    );
    const runnableLinks = quickStartExists
      ? await quickStart
          .locator(
            'a[href^="/playground"], a[href^="/chat"], a[href^="/api"], button',
          )
          .count()
      : 0;
    const codeBlocks = quickStartExists
      ? await quickStart.locator("pre, code").count()
      : 0;
    record(
      `${modality}_callable_model_has_runnable_quick_start`,
      runnableLinks > 0 || codeBlocks > 0,
      "callable model needs an internal runnable action or request example",
    );
    return;
  }

  const codeBlocks = quickStartExists
    ? await quickStart.locator("pre, code").count()
    : 0;
  record(
    `${modality}_non_callable_model_has_no_fabricated_request`,
    codeBlocks === 0,
    `expected no executable request, received ${codeBlocks} code blocks`,
  );
  record(
    `${modality}_non_callable_model_states_eligibility`,
    /not yet verified callable|eligibility|尚未验证可调用|资格|可用性/i.test(
      availabilityText,
    ),
    availabilityText,
  );

  const recoveryRoots = [
    availability,
    ...(quickStartExists ? [quickStart] : []),
  ];
  const recoveryHrefs = [];
  for (const root of recoveryRoots) {
    recoveryHrefs.push(
      ...(await root
        .locator('a[href^="/"]')
        .evaluateAll((links) =>
          links
            .map((link) => link.getAttribute("href"))
            .filter((href) => typeof href === "string"),
        )),
    );
  }
  const recoveryHref = recoveryHrefs.find((href) => {
    const url = new URL(href, baseUrl);
    return ["/dashboard", "/docs", "/models", "/playground", "/settings"].some(
      (path) =>
        url.pathname === path &&
        (url.pathname !== "/models" || url.search.length > 0),
    );
  });

  record(
    `${modality}_non_callable_model_has_internal_eligibility_recovery`,
    Boolean(recoveryHref),
    recoveryHrefs.length
      ? `no eligibility recovery target found: ${recoveryHrefs.join(" | ")}`
      : "no internal eligibility recovery link found",
  );
}

async function verifyContextPresentation(detail, modality, model) {
  const contextArticle = detail
    .locator(".discovery-model-summary article")
    .filter({ hasText: /Context|上下文/i })
    .first();
  const contextText =
    (await contextArticle.count()) > 0 ? await contextArticle.innerText() : "";

  record(
    `${modality}_context_summary_is_present`,
    contextText.length > 0,
    `missing Context summary for ${model.id}`,
  );

  if (model.contextLength === 0) {
    record(
      `${modality}_zero_context_is_not_rendered_as_literal_zero`,
      !/(?:^|\s)0(?:\s*(?:tokens?|token|上下文))?(?:\s|$)/i.test(
        contextText.replace(/Context|上下文/gi, "").trim(),
      ) && /Not published|Unavailable|Unknown|未公开|暂无|—/i.test(contextText),
      contextText,
    );
  }
}

async function verifyModalityPricing(detail, modality, model) {
  await detail.page().waitForFunction(
    (modelId) => {
      const root = document.querySelector(
        `[data-model-detail-id="${CSS.escape(modelId)}"]`,
      );
      const rows = root?.querySelectorAll(
        ".discovery-provider-table tbody tr[data-endpoint-source]",
      );
      const status = root?.querySelector("[data-provider-endpoints-state]");
      return (
        Boolean(rows?.length) ||
        Boolean(
          status &&
          status.getAttribute("data-provider-endpoints-state") !== "loading" &&
          !/Loading (?:official|provider) endpoints|正在加载(?:官方|服务商)端点/i.test(
            status.textContent ?? "",
          ),
        )
      );
    },
    model.id,
    { timeout: 60_000 },
  );
  const summaryArticle = detail
    .locator(".discovery-model-summary article")
    .filter({ hasText: /price|价格/i })
    .first();
  const pricingSection = detail.locator("#pricing");
  await pricingSection.waitFor({ state: "attached" });
  const pricingText = [
    await summaryArticle.innerText(),
    await pricingSection.innerText(),
  ].join("\n");

  if (modality === "text") {
    record(
      "text_pricing_uses_token_units",
      /tokens?|token|令牌/i.test(pricingText),
      pricingText,
    );
    return;
  }

  if (modality === "speech") {
    record(
      "speech_pricing_uses_character_units",
      /characters?|字符/i.test(pricingText),
      pricingText,
    );
    record(
      "speech_pricing_does_not_claim_token_unit",
      !/(?:M|million|百万)\s*(?:tokens?|token|令牌)/i.test(pricingText),
      pricingText,
    );
    return;
  }

  if (modality === "image") {
    const hasSpecializedUnit =
      /(?:per|\/)\s*(?:generated\s+)?(?:image|megapixel)|per\s+million\s+image\s+tokens?|每张(?:图|图片|图像)|每(?:百万)?图像\s*token|每百万像素/i.test(
        pricingText,
      );
    const explicitlyUnpublished =
      /(?:pricing\s+)?unit(?:\s+is)?\s+(?:not published|unavailable|unknown)|计价单位(?:尚)?未公开|专用计价(?:暂)?不可用/i.test(
        pricingText,
      );
    record(
      "image_pricing_uses_specialized_unit_or_explicitly_unpublished",
      hasSpecializedUnit || explicitlyUnpublished,
      pricingText,
    );
    record(
      "image_pricing_does_not_treat_zero_prompt_completion_as_free",
      !/(?:Free|免费)/i.test(pricingText),
      pricingText,
    );
    if (model.id === "black-forest-labs/flux.2-pro") {
      record(
        "flux_pricing_uses_published_megapixel_rate",
        /\$0\.03\s*\/\s*(?:megapixel|百万像素)/i.test(pricingText),
        pricingText,
      );
    }
    return;
  }

  if (modality === "rerank") {
    record(
      "rerank_zero_zero_pricing_is_never_rendered_as_free",
      !/(?:Free|免费)/i.test(pricingText),
      pricingText,
    );
    record(
      "rerank_pricing_uses_search_unit_or_explicitly_unpublished",
      /search\s*units?|per\s+search|搜索单位|每次搜索|(?:unit|rate)(?:\s+is)?\s+(?:not published|unavailable|unknown)|(?:计价单位|费率)(?:尚)?未公开/i.test(
        pricingText,
      ),
      pricingText,
    );
    record(
      "rerank_pricing_does_not_render_zero_zero_summary",
      !/\$0(?:\.0+)?\s*(?:\/|·)[\s\S]*\$0(?:\.0+)?/i.test(pricingText),
      pricingText,
    );
    return;
  }

  if (modality === "transcription") {
    const sourceRate = Number(model.pricing?.prompt);
    const multipliedRate = Number.isFinite(sourceRate)
      ? (sourceRate * 1_000_000).toLocaleString("en-US")
      : "";
    const claimsPerMillionTokens =
      /(?:M|million|百万)\s*(?:tokens?|token|令牌)/i.test(pricingText);
    const displaysMultipliedRate =
      multipliedRate.length > 0 &&
      pricingText
        .replaceAll(",", "")
        .includes(multipliedRate.replaceAll(",", ""));
    const hasAudioUnitOrHonestUnknown =
      /per\s+(?:audio\s+)?minute|\/\s*min(?:ute)?|每分钟|音频分钟|unit(?:\s+is)?\s+(?:not published|unavailable|unknown)|计价单位(?:尚)?未公开/i.test(
        pricingText,
      );

    record(
      "transcription_pricing_is_not_incorrectly_multiplied_per_million",
      !claimsPerMillionTokens && !displaysMultipliedRate,
      `source=${model.pricing?.prompt}; rendered=${pricingText}`,
    );
    record(
      "transcription_pricing_uses_audio_unit_or_explicitly_unpublished",
      hasAudioUnitOrHonestUnknown,
      pricingText,
    );
  }
}

async function verifyProviderEndpointCount(detail, modality) {
  const rows = detail.locator(
    ".discovery-provider-table tbody tr[data-endpoint-source]",
  );
  const rowCount = await rows.count();
  const countStatus = await detail
    .locator("[data-provider-endpoint-count-status]")
    .innerText();
  const match = countStatus.match(
    /(\d+)\s*(?:个服务商端点|provider endpoints?)/i,
  );

  if (rowCount > 0) {
    record(
      `${modality}_provider_endpoint_count_matches_rendered_rows`,
      Number(match?.[1]) === rowCount,
      `status "${countStatus}" vs ${rowCount} rendered provider row(s)`,
    );
    return;
  }

  record(
    `${modality}_provider_endpoint_empty_state_does_not_claim_rows`,
    !match || Number(match[1]) === 0,
    `status "${countStatus}" with no rendered provider rows`,
  );
}

async function verifyShareableHash(page, detail, modality) {
  const performanceLink = detail
    .getByRole("navigation", {
      name: /Model detail navigation|模型详情导航/i,
    })
    .locator('a[href="#performance"]')
    .first();
  await performanceLink.click();
  await page.waitForFunction(() => window.location.hash === "#performance");
  record(
    `${modality}_navigation_updates_shareable_hash`,
    new URL(page.url()).hash === "#performance",
    page.url(),
  );

  const detailUrl = new URL(page.url());
  detailUrl.hash = "#pricing";
  await page.goto(detailUrl.href, {
    timeout: 60_000,
    waitUntil: "domcontentloaded",
  });
  await page
    .locator(`[data-model-detail-id] #pricing`)
    .waitFor({ state: "visible" });
  record(
    `${modality}_hash_deep_link_survives_direct_navigation`,
    new URL(page.url()).hash === "#pricing",
    page.url(),
  );
}

async function checkInternalLinks(context, page, root) {
  const hrefs = await root
    .locator('a[href^="/"]')
    .evaluateAll((links) =>
      Array.from(
        new Set(
          links
            .map((link) => link.getAttribute("href"))
            .filter((href) => typeof href === "string" && href.length > 0),
        ),
      ),
    );
  const failures = [];

  for (const href of hrefs) {
    const response = await context.request.get(new URL(href, page.url()).href, {
      failOnStatusCode: false,
      timeout: 30_000,
    });
    if (response.status() >= 400) {
      failures.push(`${href} -> ${response.status()}`);
    }
  }

  return failures;
}

function record(name, passed, detail = "") {
  assertions.push({ detail, name, passed: Boolean(passed) });
}

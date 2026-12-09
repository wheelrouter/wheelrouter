import { describe, expect, it } from "vitest";

import {
  extractModelProviderAuthor,
  getModelProviderOfficialLink,
  isModelProviderPricingEvidence,
  MODEL_PROVIDER_OFFICIAL_LINKS,
} from "#/lib/model-provider-official-links";

describe("model provider official links", () => {
  it.each([
    [
      "openai/gpt-5",
      "openai",
      "https://platform.openai.com/docs/models",
      "model_docs",
    ],
    [
      "anthropic/claude-opus-4",
      "anthropic",
      "https://docs.anthropic.com/en/docs/about-claude/models/overview",
      "model_docs",
    ],
    [
      "moonshotai/kimi-k3",
      "moonshotai",
      "https://platform.moonshot.ai/docs",
      "general_docs",
    ],
    [
      "deepgram/aura-2",
      "deepgram",
      "https://developers.deepgram.com/docs/tts-models",
      "modality_docs",
    ],
    [
      "nousresearch/hermes-3",
      "nousresearch",
      "https://nousresearch.com/",
      "provider_homepage",
    ],
    [
      "aion-labs/aion-2.0",
      "aion-labs",
      "https://www.aionlabs.ai/docs/models/",
      "model_docs",
    ],
    [
      "sourceful/riverflow-v2-fast",
      "sourceful",
      "https://www.riverflow.ai/research",
      "provider_homepage",
    ],
    [
      "inclusionai/ling-1t",
      "inclusionai",
      "https://developer.ant-ling.com/en/docs/models/",
      "model_docs",
    ],
    [
      "kwaipilot/kat-coder-pro",
      "kwaipilot",
      "https://kwaipilot.ai/",
      "provider_homepage",
    ],
    [
      "kwaivgi/kling-v2.1-master",
      "kwaivgi",
      "https://home.kling.ai/document-api",
      "model_docs",
    ],
    ["nex-agi/nex-n2", "nex-agi", "https://nex-agi.com/", "provider_homepage"],
    [
      "xiaomi/mimo-v2.5",
      "xiaomi",
      "https://mimo.mi.com/docs/en-US/news/latest/v2.5-open-sourced",
      "model_docs",
    ],
  ] as const)(
    "resolves %s to its traceable official source",
    (modelId, author, href, kind) => {
      expect(getModelProviderOfficialLink(modelId)).toMatchObject({
        author,
        href,
        kind,
        source: "provider_official",
      });
    },
  );

  it.each([
    [
      "cohere/rerank-v3.5",
      undefined,
      "https://docs.cohere.com/docs/rerank-overview",
    ],
    [
      "cohere/catalog-model",
      { inputModalities: ["text"], outputModalities: ["rerank"] },
      "https://docs.cohere.com/docs/rerank-overview",
    ],
  ] as const)(
    "resolves rerank-specific Cohere documentation for %s",
    (modelId, context, href) => {
      expect(getModelProviderOfficialLink(modelId, context)).toMatchObject({
        author: "cohere",
        displayName: "Cohere",
        href,
        kind: "modality_docs",
        source: "provider_official",
      });
    },
  );

  it.each([
    [
      "recraft/recraft-v3",
      undefined,
      "https://www.recraft.ai/docs/api-reference/endpoints",
    ],
    [
      "recraft/catalog-model",
      { inputModalities: ["text"], outputModalities: ["image"] },
      "https://www.recraft.ai/docs/api-reference/endpoints",
    ],
  ] as const)(
    "resolves image-specific Recraft documentation for %s",
    (modelId, context, href) => {
      expect(getModelProviderOfficialLink(modelId, context)).toMatchObject({
        author: "recraft",
        displayName: "Recraft",
        href,
        kind: "modality_docs",
        source: "provider_official",
      });
    },
  );

  it("keeps generic provider sources distinct from model documentation", () => {
    expect(getModelProviderOfficialLink("moonshotai/kimi-k3")).toMatchObject({
      author: "moonshotai",
      href: "https://platform.moonshot.ai/docs",
      kind: "general_docs",
      source: "provider_official",
    });
    expect(getModelProviderOfficialLink("tencent/hy3")).toMatchObject({
      author: "tencent",
      displayName: "Tencent TokenHub",
      href: "https://cloud.tencent.com/document/product/1823/132252",
      kind: "model_docs",
      source: "provider_official",
    });

    expect(getModelProviderOfficialLink("cohere/command-r-plus")).toMatchObject(
      {
        href: "https://docs.cohere.com/docs/models",
        kind: "model_docs",
      },
    );

    expect(getModelProviderOfficialLink("recraft/catalog-model")).toMatchObject(
      {
        href: "https://www.recraft.ai/docs",
        kind: "model_docs",
      },
    );
  });

  it("distinguishes pricing documentation from model and provider sources", () => {
    const pricing = getModelProviderOfficialLink("deepseek/deepseek-chat");
    const modelDocs = getModelProviderOfficialLink("openai/gpt-5");
    const providerHomepage = getModelProviderOfficialLink(
      "nousresearch/hermes-3",
    );

    expect(pricing).toMatchObject({
      href: "https://api-docs.deepseek.com/quick_start/pricing",
      kind: "pricing_docs",
    });
    expect(pricing && isModelProviderPricingEvidence(pricing)).toBe(true);
    expect(modelDocs && isModelProviderPricingEvidence(modelDocs)).toBe(false);
    expect(
      providerHomepage && isModelProviderPricingEvidence(providerHomepage),
    ).toBe(false);
  });

  it.each([
    [
      "deepgram/aura-2",
      undefined,
      "https://developers.deepgram.com/docs/tts-models",
    ],
    [
      "deepgram/nova-3",
      undefined,
      "https://developers.deepgram.com/docs/stt/getting-started",
    ],
    [
      "deepgram/catalog-model",
      { inputModalities: ["audio"], outputModalities: ["transcription"] },
      "https://developers.deepgram.com/docs/stt/getting-started",
    ],
    [
      "deepgram/catalog-model",
      { inputModalities: ["text"], outputModalities: ["speech"] },
      "https://developers.deepgram.com/docs/tts-models",
    ],
  ] as const)(
    "resolves modality-sensitive Deepgram model %s",
    (modelId, context, href) => {
      expect(getModelProviderOfficialLink(modelId, context)).toMatchObject({
        author: "deepgram",
        displayName: "Deepgram",
        href,
        kind: "modality_docs",
        source: "provider_official",
      });
    },
  );

  it.each([
    ["~anthropic/claude-fable-latest", "anthropic"],
    ["~google/gemini-2.5-pro", "google"],
    ["~moonshotai/kimi-k3", "moonshotai"],
    ["~openai/gpt-5", "openai"],
    ["~x-ai/grok-4", "x-ai"],
    ["gemini/gemini-2.5-flash", "google"],
    ["mistral/mistral-large", "mistralai"],
    ["xai/grok-4", "x-ai"],
  ])("normalizes catalog alias %s to %s", (modelId, author) => {
    expect(extractModelProviderAuthor(modelId)).toBe(author);
    expect(getModelProviderOfficialLink(modelId)?.author).toBe(author);
  });

  it("covers the common authors in the current official catalog", () => {
    const commonAuthors = [
      "openai",
      "qwen",
      "google",
      "mistralai",
      "anthropic",
      "nvidia",
      "z-ai",
      "deepseek",
      "minimax",
      "recraft",
      "meta-llama",
      "cohere",
      "x-ai",
      "moonshotai",
      "perplexity",
      "amazon",
      "bytedance-seed",
      "microsoft",
      "nousresearch",
      "sentence-transformers",
      "alibaba",
      "black-forest-labs",
      "bytedance",
      "poolside",
      "tencent",
      "baai",
      "arcee-ai",
      "ibm-granite",
      "rekaai",
      "relace",
      "stepfun",
      "ai21",
      "aion-labs",
      "baidu",
      "inflection",
      "inclusionai",
      "kwaipilot",
      "kwaivgi",
      "meta",
      "nex-agi",
      "sakana",
      "sesame",
      "sourceful",
      "upstage",
      "writer",
      "xiaomi",
      "zyphra",
    ];

    for (const author of commonAuthors) {
      const link = MODEL_PROVIDER_OFFICIAL_LINKS[author];
      expect(link, `missing official link for ${author}`).toBeDefined();
      expect(link?.author).toBe(author);
      expect(link?.href).toMatch(/^https:\/\//);
    }
  });

  it.each([
    "deepgram/unknown-model",
    "openrouter/auto",
    "thedrummer/rocinante-12b",
    "intfloat/e5-large-v2",
    "sao10k/l3-euryale-70b",
    "unknown-lab/model",
    "community-uploader/model",
    "author-without-slug/",
    "/model-without-author",
    "not-a-model-id",
    "bad author/model",
    String.raw`bad\author/model`,
    "",
  ])("returns null instead of guessing for %s", (modelId) => {
    expect(getModelProviderOfficialLink(modelId)).toBeNull();
  });

  it("never exposes competitor or HuggingFace-only links", () => {
    for (const link of Object.values(MODEL_PROVIDER_OFFICIAL_LINKS)) {
      expect(link.href).not.toContain("openrouter.ai");
      expect(link.href).not.toContain("huggingface.co");
    }
  });

  it("uses only tightened evidence categories for registry entries", () => {
    const evidenceKinds = new Set([
      "general_docs",
      "model_docs",
      "modality_docs",
      "pricing_docs",
      "provider_homepage",
    ]);

    for (const link of Object.values(MODEL_PROVIDER_OFFICIAL_LINKS)) {
      expect(evidenceKinds.has(link.kind)).toBe(true);
      if (link.kind === "provider_homepage") {
        expect(isModelProviderPricingEvidence(link)).toBe(false);
      }
    }
  });
});

export type ModelProviderOfficialLink = Readonly<{
  author: string;
  displayName: string;
  href: `https://${string}`;
  kind:
    | "model_docs"
    | "modality_docs"
    | "pricing_docs"
    | "provider_homepage"
    | "general_docs"
    // Retained for callers that still render links created before evidence
    // categories were tightened. Registry entries never use this value.
    | "provider_home";
  source: "provider_official";
}>;

export type ModelProviderOfficialLinkContext = Readonly<{
  inputModalities?: readonly string[];
  outputModalities?: readonly string[];
}>;

const AUTHOR_ALIASES: Readonly<Record<string, string>> = {
  "~anthropic": "anthropic",
  "~google": "google",
  "~moonshotai": "moonshotai",
  "~openai": "openai",
  "~x-ai": "x-ai",
  gemini: "google",
  mistral: "mistralai",
  xai: "x-ai",
};

export const MODEL_PROVIDER_OFFICIAL_LINKS: Readonly<
  Record<string, ModelProviderOfficialLink>
> = {
  ai21: officialModelDocs(
    "ai21",
    "AI21 Labs",
    "https://docs.ai21.com/docs/jamba-foundation-models",
  ),
  "aion-labs": officialModelDocs(
    "aion-labs",
    "Aion Labs",
    "https://www.aionlabs.ai/docs/models/",
  ),
  alibaba: officialModelDocs(
    "alibaba",
    "Alibaba Cloud",
    "https://www.alibabacloud.com/help/en/model-studio/getting-started/models",
  ),
  anthropic: officialModelDocs(
    "anthropic",
    "Anthropic",
    "https://docs.anthropic.com/en/docs/about-claude/models/overview",
  ),
  amazon: officialModelDocs(
    "amazon",
    "Amazon Bedrock",
    "https://docs.aws.amazon.com/bedrock/latest/userguide/models-supported.html",
  ),
  "arcee-ai": officialModelDocs(
    "arcee-ai",
    "Arcee AI",
    "https://docs.arcee.ai/",
  ),
  baai: officialProviderHomepage(
    "baai",
    "Beijing Academy of Artificial Intelligence",
    "https://www.baai.ac.cn/english.html",
  ),
  baidu: officialModelDocs(
    "baidu",
    "Baidu",
    "https://cloud.baidu.com/doc/WENXINWORKSHOP/index.html",
  ),
  "black-forest-labs": officialModelDocs(
    "black-forest-labs",
    "Black Forest Labs",
    "https://docs.bfl.ai/",
  ),
  bytedance: officialModelDocs(
    "bytedance",
    "ByteDance",
    "https://docs.byteplus.com/en/docs/ModelArk/Models",
  ),
  "bytedance-seed": officialProviderHomepage(
    "bytedance-seed",
    "ByteDance Seed",
    "https://seed.bytedance.com/en/",
  ),
  cohere: officialModelDocs(
    "cohere",
    "Cohere",
    "https://docs.cohere.com/docs/models",
  ),
  deepseek: officialPricingDocs(
    "deepseek",
    "DeepSeek",
    "https://api-docs.deepseek.com/quick_start/pricing",
  ),
  google: officialModelDocs(
    "google",
    "Google",
    "https://ai.google.dev/gemini-api/docs/models",
  ),
  "ibm-granite": officialModelDocs(
    "ibm-granite",
    "IBM Granite",
    "https://www.ibm.com/granite/docs/models",
  ),
  inflection: officialModelDocs(
    "inflection",
    "Inflection AI",
    "https://developers.inflection.ai/",
  ),
  inclusionai: officialModelDocs(
    "inclusionai",
    "InclusionAI",
    "https://developer.ant-ling.com/en/docs/models/",
  ),
  kwaipilot: officialProviderHomepage(
    "kwaipilot",
    "Kwaipilot",
    "https://kwaipilot.ai/",
  ),
  kwaivgi: officialModelDocs(
    "kwaivgi",
    "Kling AI",
    "https://home.kling.ai/document-api",
  ),
  meta: officialProviderHomepage(
    "meta",
    "Meta AI",
    "https://ai.meta.com/resources/models-and-libraries/",
  ),
  "meta-llama": officialModelDocs(
    "meta-llama",
    "Meta Llama",
    "https://www.llama.com/docs/model-cards-and-prompt-formats/",
  ),
  microsoft: officialModelDocs(
    "microsoft",
    "Microsoft",
    "https://ai.azure.com/catalog/models",
  ),
  minimax: officialModelDocs(
    "minimax",
    "MiniMax",
    "https://platform.minimax.io/docs/guides/models-intro",
  ),
  mistralai: officialModelDocs(
    "mistralai",
    "Mistral AI",
    "https://docs.mistral.ai/getting-started/models/models_overview/",
  ),
  moonshotai: officialGeneralDocs(
    "moonshotai",
    "Moonshot AI",
    "https://platform.moonshot.ai/docs",
  ),
  morph: officialModelDocs("morph", "Morph", "https://docs.morphllm.com/"),
  "nex-agi": officialProviderHomepage(
    "nex-agi",
    "Nex AGI",
    "https://nex-agi.com/",
  ),
  nousresearch: officialProviderHomepage(
    "nousresearch",
    "Nous Research",
    "https://nousresearch.com/",
  ),
  nvidia: officialModelDocs(
    "nvidia",
    "NVIDIA",
    "https://build.nvidia.com/models",
  ),
  openai: officialModelDocs(
    "openai",
    "OpenAI",
    "https://platform.openai.com/docs/models",
  ),
  perplexity: officialModelDocs(
    "perplexity",
    "Perplexity",
    "https://docs.perplexity.ai/getting-started/models",
  ),
  poolside: officialProviderHomepage(
    "poolside",
    "Poolside",
    "https://poolside.ai/",
  ),
  qwen: officialProviderHomepage("qwen", "Qwen", "https://qwenlm.github.io/"),
  recraft: officialModelDocs(
    "recraft",
    "Recraft",
    "https://www.recraft.ai/docs",
  ),
  rekaai: officialModelDocs("rekaai", "Reka AI", "https://docs.reka.ai/"),
  relace: officialModelDocs("relace", "Relace", "https://docs.relace.ai/"),
  sakana: officialProviderHomepage("sakana", "Sakana AI", "https://sakana.ai/"),
  "sentence-transformers": officialModelDocs(
    "sentence-transformers",
    "Sentence Transformers",
    "https://www.sbert.net/docs/sentence_transformer/pretrained_models.html",
  ),
  sesame: officialProviderHomepage(
    "sesame",
    "Sesame",
    "https://www.sesame.com/",
  ),
  sourceful: officialProviderHomepage(
    "sourceful",
    "Riverflow",
    "https://www.riverflow.ai/research",
  ),
  stepfun: officialProviderHomepage(
    "stepfun",
    "StepFun",
    "https://platform.stepfun.com/",
  ),
  tencent: officialModelDocs(
    "tencent",
    "Tencent TokenHub",
    "https://cloud.tencent.com/document/product/1823/132252",
  ),
  upstage: officialModelDocs(
    "upstage",
    "Upstage",
    "https://console.upstage.ai/docs/capabilities",
  ),
  writer: officialModelDocs(
    "writer",
    "Writer",
    "https://dev.writer.com/home/models",
  ),
  "x-ai": officialModelDocs("x-ai", "xAI", "https://docs.x.ai/docs/models"),
  xiaomi: officialModelDocs(
    "xiaomi",
    "Xiaomi MiMo",
    "https://mimo.mi.com/docs/en-US/news/latest/v2.5-open-sourced",
  ),
  "z-ai": officialModelDocs("z-ai", "Z.ai", "https://docs.z.ai/guides/llm"),
  zyphra: officialProviderHomepage(
    "zyphra",
    "Zyphra",
    "https://www.zyphra.com/",
  ),
};

export function extractModelProviderAuthor(modelId: string) {
  const separatorIndex = modelId.indexOf("/");
  if (separatorIndex <= 0 || separatorIndex === modelId.length - 1) {
    return null;
  }

  const author = modelId.slice(0, separatorIndex).trim().toLowerCase();
  if (!author || author.includes(" ") || author.includes("\\")) {
    return null;
  }

  return AUTHOR_ALIASES[author] ?? author;
}

export function getModelProviderOfficialLink(
  modelId: string,
  context: ModelProviderOfficialLinkContext = {},
) {
  const author = extractModelProviderAuthor(modelId);
  if (!author) {
    return null;
  }

  if (author === "deepgram") {
    return resolveDeepgramOfficialLink(modelId, context);
  }

  if (author === "cohere") {
    return resolveCohereOfficialLink(modelId, context);
  }

  if (author === "recraft") {
    return resolveRecraftOfficialLink(modelId, context);
  }

  return MODEL_PROVIDER_OFFICIAL_LINKS[author] ?? null;
}

export function isModelProviderPricingEvidence(
  link: ModelProviderOfficialLink,
) {
  return link.kind === "pricing_docs";
}

function resolveDeepgramOfficialLink(
  modelId: string,
  context: ModelProviderOfficialLinkContext,
) {
  const modelSlug = modelId.slice(modelId.indexOf("/") + 1).toLowerCase();
  const inputModalities = normalizeModalities(context.inputModalities);
  const outputModalities = normalizeModalities(context.outputModalities);

  if (
    modelSlug.startsWith("nova-") ||
    outputModalities.has("transcription") ||
    (inputModalities.has("audio") && outputModalities.has("text"))
  ) {
    return officialModalityDocs(
      "deepgram",
      "Deepgram",
      "https://developers.deepgram.com/docs/stt/getting-started",
    );
  }

  if (
    modelSlug.startsWith("aura-") ||
    outputModalities.has("speech") ||
    outputModalities.has("audio")
  ) {
    return officialModalityDocs(
      "deepgram",
      "Deepgram",
      "https://developers.deepgram.com/docs/tts-models",
    );
  }

  return null;
}

function resolveCohereOfficialLink(
  modelId: string,
  context: ModelProviderOfficialLinkContext,
) {
  const modelSlug = extractModelSlug(modelId);
  const outputModalities = normalizeModalities(context.outputModalities);

  if (modelSlug.startsWith("rerank-") || outputModalities.has("rerank")) {
    return officialModalityDocs(
      "cohere",
      "Cohere",
      "https://docs.cohere.com/docs/rerank-overview",
    );
  }

  return MODEL_PROVIDER_OFFICIAL_LINKS.cohere;
}

function resolveRecraftOfficialLink(
  modelId: string,
  context: ModelProviderOfficialLinkContext,
) {
  const modelSlug = extractModelSlug(modelId);
  const inputModalities = normalizeModalities(context.inputModalities);
  const outputModalities = normalizeModalities(context.outputModalities);

  if (
    modelSlug.startsWith("recraft-") ||
    inputModalities.has("image") ||
    outputModalities.has("image")
  ) {
    return officialModalityDocs(
      "recraft",
      "Recraft",
      "https://www.recraft.ai/docs/api-reference/endpoints",
    );
  }

  return MODEL_PROVIDER_OFFICIAL_LINKS.recraft;
}

function extractModelSlug(modelId: string) {
  return modelId
    .slice(modelId.indexOf("/") + 1)
    .trim()
    .toLowerCase();
}

function normalizeModalities(modalities: readonly string[] | undefined) {
  return new Set(
    (modalities ?? []).map((modality) => modality.trim().toLowerCase()),
  );
}

function officialModelDocs(
  author: string,
  displayName: string,
  href: `https://${string}`,
): ModelProviderOfficialLink {
  return {
    author,
    displayName,
    href,
    kind: "model_docs",
    source: "provider_official",
  };
}

function officialPricingDocs(
  author: string,
  displayName: string,
  href: `https://${string}`,
): ModelProviderOfficialLink {
  return {
    author,
    displayName,
    href,
    kind: "pricing_docs",
    source: "provider_official",
  };
}

function officialGeneralDocs(
  author: string,
  displayName: string,
  href: `https://${string}`,
): ModelProviderOfficialLink {
  return {
    author,
    displayName,
    href,
    kind: "general_docs",
    source: "provider_official",
  };
}

function officialModalityDocs(
  author: string,
  displayName: string,
  href: `https://${string}`,
): ModelProviderOfficialLink {
  return {
    author,
    displayName,
    href,
    kind: "modality_docs",
    source: "provider_official",
  };
}

function officialProviderHomepage(
  author: string,
  displayName: string,
  href: `https://${string}`,
): ModelProviderOfficialLink {
  return {
    author,
    displayName,
    href,
    kind: "provider_homepage",
    source: "provider_official",
  };
}

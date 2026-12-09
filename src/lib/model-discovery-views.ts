import type { OpenRouterDiscoveryModel } from "./openrouter-discovery-catalog";
import type { UnifiedModelCatalogRow } from "./ai/unified-model-catalog";

type Localized = { en: string; zh: string };
export type ModelCollection = {
  slug: string;
  title: Localized;
  description: Localized;
  matches: (model: UnifiedModelCatalogRow) => boolean;
  unavailable?: Localized;
};
const output = (modality: string) => (model: UnifiedModelCatalogRow) =>
  model.outputModalities.includes(modality);
const input = (modality: string) => (model: UnifiedModelCatalogRow) =>
  model.inputModalities.includes(modality);
export const modelCollections: ModelCollection[] = [
  {
    slug: "image-models",
    title: { en: "Image Generation Models", zh: "图像生成模型" },
    description: {
      en: "Browse and compare image generation models. Explore text-to-image and image editing capabilities in one catalog.",
      zh: "浏览和比较图像生成模型，探索文生图与图像编辑能力。",
    },
    matches: output("image"),
  },
  {
    slug: "free-models",
    title: { en: "Free AI Models", zh: "免费 AI 模型" },
    description: {
      en: "Explore models with zero listed input and output token prices. Provider limits and account availability still apply.",
      zh: "探索输入和输出 token 标价均为零的模型。实际使用仍受提供商限制和账户可用性影响。",
    },
    matches: (m) =>
      m.inputPricePerMillionUsd === 0 && m.outputPricePerMillionUsd === 0,
  },
  {
    slug: "discounted-models",
    title: {
      en: "Discounted AI Model Prices: Provider Deals",
      zh: "AI 模型优惠：提供商折扣",
    },
    description: {
      en: "A place for verified provider promotions, with explicit pricing and availability.",
      zh: "汇集经过核实的提供商优惠，展示明确的价格和可用性。",
    },
    matches: () => false,
    unavailable: {
      en: "The current catalog does not include verified promotional pricing. Browse model prices while we have no confirmed deals to list.",
      zh: "当前目录尚未包含经过核实的促销价格。暂无可展示的优惠，可前往模型目录查看标价。",
    },
  },
  {
    slug: "tool-calling-models",
    title: {
      en: "AI Models for Tool Calling and Function Calling",
      zh: "工具调用与函数调用模型",
    },
    description: {
      en: "Find models with declared tool-calling support for assistants, agents, and structured workflows.",
      zh: "查找声明支持工具调用的模型，用于助手、智能体和结构化工作流。",
    },
    matches: (m) => m.supportedParameters.includes("tools"),
  },
  {
    slug: "distillable-models",
    title: {
      en: "AI Models That Allow Distillation and Training",
      zh: "允许蒸馏与训练的 AI 模型",
    },
    description: {
      en: "Models require explicit permission to use their outputs for distillation or training. Always check the applicable terms.",
      zh: "使用模型输出进行蒸馏或训练需要明确许可，请始终核查适用条款。",
    },
    matches: () => false,
    unavailable: {
      en: "Distillation permissions are not recorded in this catalog. No models are classified as permitted without verified provider terms.",
      zh: "此目录尚未记录蒸馏许可。未核实提供商条款前，不会将模型标记为允许蒸馏。",
    },
  },
  {
    slug: "programming",
    title: { en: "AI Models for Coding", zh: "编程 AI 模型" },
    description: {
      en: "Explore models whose published descriptions mention coding, programming, or software development.",
      zh: "探索公开介绍中包含编程、代码或软件开发能力的模型。",
    },
    matches: (m) =>
      /coding|programming|software development|code generation/i.test(
        m.description + " " + m.name,
      ),
  },
  {
    slug: "roleplay",
    title: {
      en: "Roleplay & Creative Writing Models",
      zh: "角色扮演与创意写作模型",
    },
    description: {
      en: "Discover models described for storytelling, roleplay, and creative writing.",
      zh: "发现公开介绍中面向故事创作、角色扮演和创意写作的模型。",
    },
    matches: (m) =>
      /role.?play|creative writing|storytelling/i.test(m.description),
  },
  {
    slug: "vision-models",
    title: {
      en: "Vision Models: Image Understanding",
      zh: "视觉模型：图像理解",
    },
    description: {
      en: "Find multimodal models that accept images to understand documents, charts, and visual content.",
      zh: "查找支持图像输入的多模态模型，理解文档、图表和视觉内容。",
    },
    matches: input("image"),
  },
  {
    slug: "embedding-models",
    title: { en: "Text Embedding Models", zh: "文本嵌入模型" },
    description: {
      en: "Explore embeddings for semantic search, retrieval, clustering, and similarity matching.",
      zh: "探索用于语义搜索、检索、聚类和相似度匹配的嵌入模型。",
    },
    matches: output("embeddings"),
  },
  {
    slug: "video-models",
    title: { en: "Video Generation Models", zh: "视频生成模型" },
    description: {
      en: "Browse models with video output for text-to-video and image-to-video workflows.",
      zh: "浏览支持视频输出的模型，用于文生视频和图生视频工作流。",
    },
    matches: output("video"),
  },
  {
    slug: "audio-models",
    title: { en: "Audio Generation Models", zh: "音频生成模型" },
    description: {
      en: "Compare models with audio output for music, voice, and sound applications.",
      zh: "比较支持音频输出的模型，用于音乐、语音和声音应用。",
    },
    matches: output("audio"),
  },
  {
    slug: "text-to-speech-models",
    title: { en: "Text-to-Speech Models", zh: "语音合成模型" },
    description: {
      en: "Explore text-input, audio-output models for narration and voice experiences.",
      zh: "探索文本输入、音频输出模型，用于旁白和语音体验。",
    },
    matches: (m) => input("text")(m) && output("audio")(m),
  },
  {
    slug: "speech-to-text-models",
    title: {
      en: "Speech-to-Text and Transcription Models",
      zh: "语音识别与转录模型",
    },
    description: {
      en: "Discover models that accept audio and return text for transcription and understanding.",
      zh: "发现支持音频输入和文本输出的模型，用于语音转录和理解。",
    },
    matches: (m) => input("audio")(m) && output("text")(m),
  },
  {
    slug: "rerank-models",
    title: {
      en: "Rerank Models for Search and RAG",
      zh: "搜索与 RAG 重排序模型",
    },
    description: {
      en: "Find reranking models for retrieval relevance and better search results.",
      zh: "查找重排序模型，改善检索相关性与搜索结果。",
    },
    matches: (m) =>
      m.outputModalities.includes("rerank") || /rerank/i.test(m.name),
  },
];

export function benchmarkScore(
  model: OpenRouterDiscoveryModel,
  metric: "intelligence_index" | "coding_index",
): number | null {
  const aa = model.benchmarks?.artificial_analysis;
  if (!aa || typeof aa !== "object" || Array.isArray(aa)) return null;
  const value = aa[metric];
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

export function rankDiscoveryModels(
  models: OpenRouterDiscoveryModel[],
  metric: "intelligence_index" | "coding_index",
  openOnly = false,
) {
  const seen = new Set<string>();
  return models
    .filter((model) => !openOnly || Boolean(model.huggingFaceId))
    .flatMap((model) => {
      const score = benchmarkScore(model, metric);
      return score === null ? [] : [{ model, score }];
    })
    .sort((a, b) => b.score - a.score || a.model.id.localeCompare(b.model.id))
    .filter(({ model }) => {
      const family = model.id.split(":")[0];
      if (seen.has(family)) return false;
      seen.add(family);
      return true;
    });
}

export function modelDetailsHref(id: string, locale: string) {
  const separator = id.indexOf("/");
  if (separator < 1)
    return `/models?q=${encodeURIComponent(id)}&locale=${locale}`;
  return `/models/${encodeURIComponent(id.slice(0, separator))}/${encodeURIComponent(id.slice(separator + 1))}?locale=${locale}`;
}

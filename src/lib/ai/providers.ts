import { gatewayModels, type UpstreamProviderId } from "#/lib/ai/models";

export type GatewayProvider = {
  id: UpstreamProviderId;
  name: string;
  description: string;
  regions: Array<string>;
  features: {
    byok: boolean;
    distillableText: boolean;
    implicitCaching: boolean;
    sharedCredits: boolean;
    streaming: boolean;
    structuredOutputs: boolean;
    tools: boolean;
    zeroDataRetention: boolean;
  };
  dataPolicy: "standard" | "configurable" | "zero-data-retention";
};

export const gatewayProviders = [
  {
    id: "openai",
    name: "OpenAI",
    description: "High quality general-purpose models with streaming support.",
    regions: ["US"],
    dataPolicy: "configurable",
    features: {
      byok: false,
      distillableText: false,
      implicitCaching: true,
      sharedCredits: true,
      streaming: true,
      structuredOutputs: true,
      tools: true,
      zeroDataRetention: false,
    },
  },
  {
    id: "anthropic",
    name: "Anthropic",
    description:
      "Claude models for long-context reasoning and writing workflows.",
    regions: ["US"],
    dataPolicy: "configurable",
    features: {
      byok: false,
      distillableText: false,
      implicitCaching: true,
      sharedCredits: true,
      streaming: true,
      structuredOutputs: false,
      tools: true,
      zeroDataRetention: false,
    },
  },
  {
    id: "gemini",
    name: "Google Gemini",
    description:
      "Gemini models through Google’s OpenAI-compatible API surface.",
    regions: ["US", "Global"],
    dataPolicy: "configurable",
    features: {
      byok: true,
      distillableText: false,
      implicitCaching: true,
      sharedCredits: true,
      streaming: true,
      structuredOutputs: true,
      tools: true,
      zeroDataRetention: false,
    },
  },
  {
    id: "mistral",
    name: "Mistral AI",
    description: "European model provider with OpenAI-compatible chat APIs.",
    regions: ["EU", "US"],
    dataPolicy: "configurable",
    features: {
      byok: true,
      distillableText: true,
      implicitCaching: false,
      sharedCredits: true,
      streaming: true,
      structuredOutputs: true,
      tools: true,
      zeroDataRetention: false,
    },
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    description: "Cost-efficient reasoning and coding models.",
    regions: ["Global"],
    dataPolicy: "standard",
    features: {
      byok: true,
      distillableText: false,
      implicitCaching: false,
      sharedCredits: true,
      streaming: true,
      structuredOutputs: true,
      tools: true,
      zeroDataRetention: false,
    },
  },
  {
    id: "moonshotai",
    name: "Moonshot AI",
    description:
      "Kimi reasoning and coding models through an OpenAI-compatible API.",
    regions: ["CN", "Global"],
    dataPolicy: "standard",
    features: {
      byok: true,
      distillableText: false,
      implicitCaching: false,
      sharedCredits: true,
      streaming: true,
      structuredOutputs: true,
      tools: true,
      zeroDataRetention: false,
    },
  },
  {
    id: "bytedance-seed",
    name: "ByteDance Seed",
    description:
      "Doubao and Seed models through ByteDance's Ark model platform.",
    regions: ["CN"],
    dataPolicy: "standard",
    features: {
      byok: true,
      distillableText: false,
      implicitCaching: false,
      sharedCredits: true,
      streaming: true,
      structuredOutputs: false,
      tools: true,
      zeroDataRetention: false,
    },
  },
  {
    id: "tencent",
    name: "Tencent Hunyuan",
    description:
      "Tencent Hunyuan and selected open-weight model IDs through TokenHub.",
    regions: ["CN"],
    dataPolicy: "standard",
    features: {
      byok: true,
      distillableText: false,
      implicitCaching: false,
      sharedCredits: true,
      streaming: true,
      structuredOutputs: false,
      tools: true,
      zeroDataRetention: false,
    },
  },
  {
    id: "qwen",
    name: "Alibaba Qwen",
    description: "Qwen models through Alibaba Cloud Model Studio (Bailian).",
    regions: ["CN", "Global"],
    dataPolicy: "standard",
    features: {
      byok: true,
      distillableText: false,
      implicitCaching: false,
      sharedCredits: true,
      streaming: true,
      structuredOutputs: true,
      tools: true,
      zeroDataRetention: false,
    },
  },
  {
    id: "baidu",
    name: "Baidu ERNIE",
    description: "ERNIE models through the Baidu AI Cloud Qianfan platform.",
    regions: ["CN"],
    dataPolicy: "standard",
    features: {
      byok: true,
      distillableText: false,
      implicitCaching: false,
      sharedCredits: true,
      streaming: true,
      structuredOutputs: false,
      tools: true,
      zeroDataRetention: false,
    },
  },
  {
    id: "z-ai",
    name: "Z.ai (Zhipu)",
    description: "GLM models through Zhipu's BigModel open platform.",
    regions: ["CN"],
    dataPolicy: "standard",
    features: {
      byok: true,
      distillableText: false,
      implicitCaching: false,
      sharedCredits: true,
      streaming: true,
      structuredOutputs: false,
      tools: true,
      zeroDataRetention: false,
    },
  },
  {
    id: "xai",
    name: "xAI",
    description: "Grok models available through OpenAI-compatible endpoints.",
    regions: ["US"],
    dataPolicy: "standard",
    features: {
      byok: true,
      distillableText: false,
      implicitCaching: false,
      sharedCredits: true,
      streaming: true,
      structuredOutputs: true,
      tools: false,
      zeroDataRetention: false,
    },
  },
  {
    id: "groq",
    name: "Groq",
    description: "Fast inference provider for open-weight and OSS models.",
    regions: ["US"],
    dataPolicy: "standard",
    features: {
      byok: true,
      distillableText: true,
      implicitCaching: false,
      sharedCredits: true,
      streaming: true,
      structuredOutputs: true,
      tools: false,
      zeroDataRetention: false,
    },
  },
  {
    id: "together",
    name: "Together AI",
    description: "Open model hosting with OpenAI-compatible chat completions.",
    regions: ["US"],
    dataPolicy: "standard",
    features: {
      byok: true,
      distillableText: true,
      implicitCaching: false,
      sharedCredits: true,
      streaming: true,
      structuredOutputs: true,
      tools: false,
      zeroDataRetention: false,
    },
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    description:
      "User-supplied OpenRouter routing with account-scoped model eligibility.",
    regions: ["Global"],
    dataPolicy: "configurable",
    features: {
      byok: true,
      distillableText: false,
      implicitCaching: true,
      sharedCredits: false,
      streaming: true,
      structuredOutputs: true,
      tools: true,
      zeroDataRetention: false,
    },
  },
] satisfies Array<GatewayProvider>;

export function listProviderCatalog() {
  return gatewayProviders.map((provider) => {
    const models = gatewayModels.filter(
      (model) => model.provider === provider.id,
    );
    const inputPrices = models.map((model) => model.pricing.inputPerMillionUsd);
    const outputPrices = models.map(
      (model) => model.pricing.outputPerMillionUsd,
    );
    const contextWindows = models.map(
      (model) => model.capabilities.contextWindow,
    );

    return {
      ...provider,
      contextWindowMax: contextWindows.length ? Math.max(...contextWindows) : 0,
      inputPriceMinUsd: inputPrices.length ? Math.min(...inputPrices) : 0,
      modelCount: models.length,
      outputPriceMaxUsd: outputPrices.length ? Math.max(...outputPrices) : 0,
    };
  });
}

export function listOpenRouterProviders() {
  return {
    data: listProviderCatalog().map((provider) => {
      const links = providerLinks[provider.id];
      const location = providerLocations[provider.id];

      // Keep this response close to OpenRouter's provider discovery surface:
      // stable slug/name/location fields first, then policy links, data-use
      // flags, and gateway-specific capability hints that clients can safely
      // ignore. `regions` remains as a gateway extension while `datacenters`
      // and `headquarters` mirror OpenRouter's public schema.
      return {
        slug: provider.id,
        name: provider.name,
        datacenters: location.datacenters,
        headquarters: location.headquarters,
        description: provider.description,
        privacy_policy_url: links.privacyPolicyUrl,
        terms_of_service_url: links.termsOfServiceUrl,
        status_page_url: links.statusPageUrl,
        may_log_prompts: !provider.features.zeroDataRetention,
        may_train_on_data: false,
        moderated_by_openrouter: false,
        data_policy: provider.dataPolicy,
        regions: provider.regions,
        features: provider.features,
        model_count: provider.modelCount,
        context_length_max: provider.contextWindowMax,
        input_price_min_usd: provider.inputPriceMinUsd,
        output_price_max_usd: provider.outputPriceMaxUsd,
      };
    }),
  };
}

const providerLinks: Record<
  UpstreamProviderId,
  {
    privacyPolicyUrl: string | null;
    statusPageUrl: string | null;
    termsOfServiceUrl: string | null;
  }
> = {
  anthropic: {
    privacyPolicyUrl: "https://www.anthropic.com/legal/privacy",
    statusPageUrl: "https://status.anthropic.com",
    termsOfServiceUrl: "https://www.anthropic.com/legal/commercial-terms",
  },
  "bytedance-seed": {
    privacyPolicyUrl: "https://www.volcengine.com/docs/6256/64902",
    statusPageUrl: null,
    termsOfServiceUrl:
      "https://ark.volcengine.com/region:cn-beijing/docs/volcengine-ark-platform-terms",
  },
  baidu: {
    privacyPolicyUrl: "https://cloud.baidu.com/doc/Agreements/s/Plr0fi68q",
    statusPageUrl: null,
    termsOfServiceUrl: null,
  },
  deepseek: {
    privacyPolicyUrl:
      "https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html",
    statusPageUrl: null,
    termsOfServiceUrl:
      "https://cdn.deepseek.com/policies/en-US/deepseek-terms-of-use.html",
  },
  gemini: {
    privacyPolicyUrl: "https://policies.google.com/privacy",
    statusPageUrl: "https://status.cloud.google.com",
    termsOfServiceUrl: "https://cloud.google.com/terms",
  },
  groq: {
    privacyPolicyUrl: "https://groq.com/privacy-policy/",
    statusPageUrl: "https://status.groq.com",
    termsOfServiceUrl: "https://groq.com/terms-of-use/",
  },
  mistral: {
    privacyPolicyUrl: "https://mistral.ai/terms/#privacy-policy",
    statusPageUrl: "https://status.mistral.ai",
    termsOfServiceUrl: "https://mistral.ai/terms/",
  },
  moonshotai: {
    privacyPolicyUrl: "https://platform.kimi.com/docs/agreement/userprivacy",
    statusPageUrl: null,
    termsOfServiceUrl: "https://platform.kimi.com/docs/agreement/modeluse",
  },
  openai: {
    privacyPolicyUrl: "https://openai.com/policies/privacy-policy/",
    statusPageUrl: "https://status.openai.com",
    termsOfServiceUrl: "https://openai.com/policies/terms-of-use/",
  },
  openrouter: {
    privacyPolicyUrl: "https://openrouter.ai/privacy",
    statusPageUrl: "https://status.openrouter.ai",
    termsOfServiceUrl: "https://openrouter.ai/terms",
  },
  qwen: {
    privacyPolicyUrl: "https://help.aliyun.com/zh/model-studio/privacy-notice",
    statusPageUrl: null,
    termsOfServiceUrl: null,
  },
  tencent: {
    privacyPolicyUrl: "https://cloud.tencent.com/document/product/301/11470",
    statusPageUrl: null,
    termsOfServiceUrl: null,
  },
  together: {
    privacyPolicyUrl: "https://www.together.ai/privacy",
    statusPageUrl: "https://status.together.ai",
    termsOfServiceUrl: "https://www.together.ai/terms-of-service",
  },
  "z-ai": {
    privacyPolicyUrl: "https://docs.bigmodel.cn/cn/terms/privacy-policy",
    statusPageUrl: null,
    termsOfServiceUrl: "https://docs.bigmodel.cn/cn/terms/service-agreement",
  },
  xai: {
    privacyPolicyUrl: "https://x.ai/privacy-policy",
    statusPageUrl: "https://status.x.ai",
    termsOfServiceUrl: "https://x.ai/terms-of-service",
  },
};

const providerLocations: Record<
  UpstreamProviderId,
  {
    datacenters: Array<string>;
    headquarters: string;
  }
> = {
  anthropic: {
    datacenters: ["US"],
    headquarters: "US",
  },
  "bytedance-seed": {
    datacenters: ["CN"],
    headquarters: "CN",
  },
  baidu: {
    datacenters: ["CN"],
    headquarters: "CN",
  },
  deepseek: {
    datacenters: ["CN"],
    headquarters: "CN",
  },
  gemini: {
    datacenters: ["US"],
    headquarters: "US",
  },
  groq: {
    datacenters: ["US"],
    headquarters: "US",
  },
  mistral: {
    datacenters: ["FR", "US"],
    headquarters: "FR",
  },
  moonshotai: {
    datacenters: ["CN", "Global"],
    headquarters: "CN",
  },
  openai: {
    datacenters: ["US"],
    headquarters: "US",
  },
  openrouter: {
    datacenters: ["Global"],
    headquarters: "US",
  },
  qwen: {
    datacenters: ["CN", "SG", "HK", "JP", "US", "DE"],
    headquarters: "CN",
  },
  tencent: {
    datacenters: ["CN"],
    headquarters: "CN",
  },
  together: {
    datacenters: ["US"],
    headquarters: "US",
  },
  "z-ai": {
    datacenters: ["CN"],
    headquarters: "CN",
  },
  xai: {
    datacenters: ["US"],
    headquarters: "US",
  },
};

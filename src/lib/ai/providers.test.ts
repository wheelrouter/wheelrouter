import { describe, expect, it } from "vitest";

import { listOpenRouterProviders } from "#/lib/ai/providers";

describe("provider catalog API shape", () => {
  it("publishes OpenRouter-style provider policy and capability metadata", () => {
    const providers = listOpenRouterProviders();
    const openai = providers.data.find(
      (provider) => provider.slug === "openai",
    );

    expect(openai).toMatchObject({
      slug: "openai",
      name: "OpenAI",
      datacenters: ["US"],
      headquarters: "US",
      may_log_prompts: true,
      may_train_on_data: false,
      data_policy: "configurable",
      moderated_by_openrouter: false,
    });
    expect(openai?.privacy_policy_url).toContain("openai.com");
    expect(openai?.model_count).toBeGreaterThan(0);
    expect(openai?.features.streaming).toBe(true);
  });

  it("publishes official Moonshot AI metadata for Kimi models", () => {
    const moonshot = listOpenRouterProviders().data.find(
      (provider) => provider.slug === "moonshotai",
    );

    expect(moonshot).toMatchObject({
      slug: "moonshotai",
      name: "Moonshot AI",
      datacenters: ["CN", "Global"],
      headquarters: "CN",
      regions: ["CN", "Global"],
      data_policy: "standard",
      features: {
        byok: true,
        streaming: true,
        structuredOutputs: true,
        tools: true,
      },
    });
    expect(moonshot?.privacy_policy_url).toContain("platform.kimi.com");
    expect(moonshot?.terms_of_service_url).toContain("platform.kimi.com");
    expect(moonshot?.status_page_url).toBeNull();
    expect(moonshot?.model_count).toBeGreaterThan(0);
  });

  it("publishes conservative metadata for the requested Chinese providers", () => {
    const providers = listOpenRouterProviders().data;
    const expectedProviders = [
      {
        slug: "bytedance-seed",
        name: "ByteDance Seed",
        regions: ["CN"],
        datacenters: ["CN"],
        headquarters: "CN",
        privacyDomain: "volcengine.com",
        tools: true,
        structuredOutputs: false,
      },
      {
        slug: "tencent",
        name: "Tencent Hunyuan",
        regions: ["CN"],
        datacenters: ["CN"],
        headquarters: "CN",
        privacyDomain: "cloud.tencent.com",
        tools: true,
        structuredOutputs: false,
      },
      {
        slug: "qwen",
        name: "Alibaba Qwen",
        regions: ["CN", "Global"],
        datacenters: ["CN", "SG", "HK", "JP", "US", "DE"],
        headquarters: "CN",
        privacyDomain: "aliyun.com",
        tools: true,
        structuredOutputs: true,
      },
      {
        slug: "baidu",
        name: "Baidu ERNIE",
        regions: ["CN"],
        datacenters: ["CN"],
        headquarters: "CN",
        privacyDomain: "baidu.com",
        tools: true,
        structuredOutputs: false,
      },
      {
        slug: "z-ai",
        name: "Z.ai (Zhipu)",
        regions: ["CN"],
        datacenters: ["CN"],
        headquarters: "CN",
        privacyDomain: "bigmodel.cn",
        tools: true,
        structuredOutputs: false,
      },
    ];

    for (const expected of expectedProviders) {
      const provider = providers.find(({ slug }) => slug === expected.slug);

      expect(provider).toMatchObject({
        slug: expected.slug,
        name: expected.name,
        regions: expected.regions,
        datacenters: expected.datacenters,
        headquarters: expected.headquarters,
        data_policy: "standard",
        may_log_prompts: true,
        may_train_on_data: false,
        moderated_by_openrouter: false,
        features: {
          byok: true,
          distillableText: false,
          implicitCaching: false,
          sharedCredits: true,
          streaming: true,
          structuredOutputs: expected.structuredOutputs,
          tools: expected.tools,
          zeroDataRetention: false,
        },
      });
      expect(provider?.privacy_policy_url).toContain(expected.privacyDomain);
      expect(provider?.status_page_url).toBeNull();
    }
  });
});

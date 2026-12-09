import { describe, expect, it } from "vitest";

import {
  formatOpenRouterModelPrice,
  formatOpenRouterModelPricing,
  formatOpenRouterPublishedModelPrice,
  getOpenRouterModelPricingFieldLabel,
} from "#/lib/openrouter-model-pricing";

describe("OpenRouter model pricing semantics", () => {
  it("keeps input, output, and cache prices explicitly labeled", () => {
    expect(getOpenRouterModelPricingFieldLabel("prompt")).toBe("Input");
    expect(getOpenRouterModelPricingFieldLabel("completion")).toBe("Output");
    expect(getOpenRouterModelPricingFieldLabel("input_cache_read")).toBe(
      "Cache read",
    );
    expect(
      getOpenRouterModelPricingFieldLabel("input_cache_write_1h", "zh-CN"),
    ).toBe("缓存写入（1 小时）");
    expect(getOpenRouterModelPricingFieldLabel("provider_custom_rate")).toBe(
      "Provider custom rate",
    );
  });

  it("formats Aura-2 prompt pricing per million characters", () => {
    expect(
      formatOpenRouterModelPrice({
        key: "prompt",
        modelId: "deepgram/aura-2",
        outputModalities: ["speech"],
        value: "0.00003",
      }),
    ).toEqual({
      amountUsd: 30,
      display: "$30 / M characters",
      rawRate: "0.00003",
      status: "priced",
      unit: "million_characters",
    });

    expect(
      formatOpenRouterModelPrice({
        key: "completion",
        modelId: "deepgram/aura-2",
        outputModalities: ["speech"],
        value: "0",
      }),
    ).toMatchObject({
      display: "Not applicable",
      status: "not_applicable",
    });
  });

  it("does not infer character pricing for an unverified speech model", () => {
    expect(
      formatOpenRouterModelPrice({
        key: "prompt",
        modelId: "zyphra/zonos-v0.1-hybrid",
        outputModalities: ["speech"],
        value: "0.000007",
      }),
    ).toMatchObject({
      amountUsd: 0.000007,
      display: "$0.000007 / official unit (unit not published)",
      status: "unit_not_published",
      unit: "official_unit_unpublished",
    });
  });

  it("keeps Nova-3 transcription pricing raw when the unit is unpublished", () => {
    const result = formatOpenRouterModelPrice({
      key: "prompt",
      outputModalities: ["transcription"],
      value: "0.0043",
    });

    expect(result).toEqual({
      amountUsd: 0.0043,
      display: "$0.0043 / official unit (unit not published)",
      rawRate: "0.0043",
      status: "unit_not_published",
      unit: "official_unit_unpublished",
    });
    expect(result.display).not.toContain("4,300");
    expect(result.display).not.toContain("M tokens");
  });

  it("never labels rerank generic zero pricing as free", () => {
    const rows = formatOpenRouterModelPricing({
      outputModalities: ["rerank"],
      pricing: { completion: "0", prompt: "0" },
    });

    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.status === "rate_not_published")).toBe(true);
    expect(rows.every((row) => !row.display.includes("Free"))).toBe(true);
    expect(rows[1]).toMatchObject({
      display: "Rate not published",
      key: "prompt",
      rawRate: "0",
    });
  });

  it("prefers an explicitly published FLUX endpoint unit over generic image pricing", () => {
    const rows = formatOpenRouterModelPricing({
      outputModalities: ["image"],
      pricing: {
        completion: "0",
        image_output: "0.00000732421875",
        prompt: "0",
      },
      publishedUnitPricing: [
        {
          billable: "output_image",
          costUsd: "0.03",
          unit: "megapixel",
        },
      ],
    });

    expect(rows).toEqual([
      {
        amountUsd: 0.03,
        billable: "output_image",
        display: "$0.03 / megapixel",
        key: "output_image",
        rawRate: "0.03",
        rawUnit: "megapixel",
        status: "priced",
        unit: "megapixel",
      },
    ]);
  });

  it("does not multiply generic image rates without an explicit specialized unit", () => {
    const result = formatOpenRouterModelPrice({
      key: "image_output",
      outputModalities: ["image"],
      value: "0.00000732421875",
    });

    expect(result).toMatchObject({
      amountUsd: 0.00000732421875,
      display: "$0.00000732421875 / official unit (unit not published)",
      status: "unit_not_published",
      unit: "official_unit_unpublished",
    });
    expect(result.display).not.toContain("M tokens");
  });

  it("uses explicitly published speech and transcription units without guessing", () => {
    expect(
      formatOpenRouterPublishedModelPrice({
        billable: "input_audio",
        costUsd: 0.0043,
        unit: "minute",
      }),
    ).toEqual({
      amountUsd: 0.0043,
      billable: "input_audio",
      display: "$0.0043 / minute",
      rawRate: "0.0043",
      rawUnit: "minute",
      status: "priced",
      unit: "minute",
    });

    expect(
      formatOpenRouterPublishedModelPrice({
        billable: "output_audio",
        costUsd: "30",
        locale: "zh-CN",
        unit: "million_characters",
      }),
    ).toMatchObject({
      display: "$30 / 百万字符",
      rawRate: "30",
      rawUnit: "million_characters",
      unit: "million_characters",
    });
  });

  it("rejects specialized prices whose source did not publish a usable unit", () => {
    expect(
      formatOpenRouterPublishedModelPrice({
        billable: "input_audio",
        costUsd: "0.0043",
        unit: "",
      }),
    ).toEqual({
      display: "—",
      rawRate: "0.0043",
      rawUnit: "",
      status: "invalid",
      unit: null,
    });
  });

  it("formats text and embeddings token rates per million tokens", () => {
    expect(
      formatOpenRouterModelPrice({
        key: "prompt",
        outputModalities: ["text"],
        value: "0.000003",
      }),
    ).toMatchObject({
      amountUsd: 3,
      display: "$3 / M tokens",
      status: "priced",
      unit: "million_tokens",
    });

    expect(
      formatOpenRouterModelPrice({
        key: "completion",
        outputModalities: ["text"],
        value: "0.000015",
      }),
    ).toMatchObject({
      amountUsd: 15,
      display: "$15 / M tokens",
      status: "priced",
      unit: "million_tokens",
    });

    expect(
      formatOpenRouterModelPrice({
        key: "prompt",
        outputModalities: ["embeddings"],
        value: "0.00000002",
      }),
    ).toMatchObject({
      amountUsd: 0.02,
      display: "$0.02 / M tokens",
      status: "priced",
      unit: "million_tokens",
    });
  });

  it("keeps token pricing for catalog models with mixed output modalities", () => {
    expect(
      formatOpenRouterModelPrice({
        key: "prompt",
        outputModalities: ["image", "text"],
        value: "0.0000003",
      }),
    ).toMatchObject({
      amountUsd: 0.3,
      display: "$0.3 / M tokens",
      status: "priced",
      unit: "million_tokens",
    });

    expect(
      formatOpenRouterModelPrice({
        key: "audio_output",
        outputModalities: ["text", "audio"],
        value: "0.000064",
      }),
    ).toMatchObject({
      amountUsd: 0.000064,
      display: "$0.000064 / official unit (unit not published)",
      status: "unit_not_published",
      unit: "official_unit_unpublished",
    });
  });

  it("uses explicit image, request, and web search units before model modality", () => {
    expect(
      formatOpenRouterModelPrice({
        key: "image",
        outputModalities: ["embeddings"],
        value: "0.01",
      }),
    ).toMatchObject({
      display: "$0.01 / image",
      status: "priced",
      unit: "image",
    });

    expect(
      formatOpenRouterModelPrice({
        key: "image",
        outputModalities: ["image"],
        value: "0",
      }),
    ).toMatchObject({
      display: "Free",
      status: "free",
      unit: "image",
    });

    expect(
      formatOpenRouterModelPrice({
        key: "request",
        outputModalities: ["image"],
        value: "0.04",
      }),
    ).toMatchObject({
      display: "$0.04 / request",
      status: "priced",
      unit: "request",
    });

    expect(
      formatOpenRouterModelPrice({
        key: "web_search",
        outputModalities: ["text"],
        value: "0.01",
      }),
    ).toMatchObject({
      display: "$0.01 / search",
      status: "priced",
      unit: "search",
    });
  });

  it("does not render specialized catalog placeholder zeroes as free or $0", () => {
    for (const modality of ["audio", "image", "rerank", "video"]) {
      expect(
        formatOpenRouterModelPrice({
          key: "prompt",
          outputModalities: [modality],
          value: "0",
        }),
      ).toMatchObject({
        display: "Rate not published",
        status: "rate_not_published",
      });
    }

    expect(
      formatOpenRouterModelPrice({
        key: "prompt",
        outputModalities: ["text"],
        value: "0",
      }),
    ).toMatchObject({
      display: "Free",
      status: "free",
      unit: "million_tokens",
    });
  });

  it("keeps unknown nonzero specialized rates raw and rejects invalid prices", () => {
    expect(
      formatOpenRouterModelPrice({
        key: "provider_audio_second",
        outputModalities: ["audio"],
        value: "0.001",
      }),
    ).toMatchObject({
      display: "$0.001 / official unit (unit not published)",
      status: "unit_not_published",
    });

    expect(
      formatOpenRouterModelPrice({
        key: "prompt",
        outputModalities: ["text"],
        value: "not-a-price",
      }),
    ).toEqual({
      display: "—",
      rawRate: null,
      status: "invalid",
      unit: null,
    });

    for (const value of [null, undefined, ""]) {
      expect(
        formatOpenRouterModelPrice({
          key: "prompt",
          outputModalities: ["image"],
          value,
        }),
      ).toEqual({
        display: "—",
        rawRate: null,
        status: "invalid",
        unit: null,
      });
    }
  });
});

describe("verified transcription billing units", () => {
  it("uses Muse Voice's observed hourly unit with the current API rate", () => {
    expect(
      formatOpenRouterModelPrice({
        modelId: "meta/muse-voice-transcribe-1.0",
        key: "prompt",
        outputModalities: ["transcription"],
        value: "0.18",
      }),
    ).toMatchObject({ display: "$0.18 / hour", unit: "hour", amountUsd: 0.18 });
    expect(
      formatOpenRouterModelPrice({
        modelId: "meta/muse-voice-transcribe-1.0",
        key: "prompt",
        outputModalities: ["transcription"],
        value: "0.21",
        locale: "zh-CN",
      }),
    ).toMatchObject({ display: "$0.21 / 小时", unit: "hour", amountUsd: 0.21 });
  });
  it("does not infer hourly billing for another transcription model", () => {
    expect(
      formatOpenRouterModelPrice({
        modelId: "fixture/transcription",
        key: "prompt",
        outputModalities: ["transcription"],
        value: "0.18",
      }).status,
    ).toBe("unit_not_published");
  });
});

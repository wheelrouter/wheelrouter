// @vitest-environment jsdom

import { createElement } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type {
  JsonValue,
  OpenRouterDiscoveryModel,
} from "#/lib/openrouter-discovery-catalog";

import {
  ModelBenchmarksSection,
  ModelDetailCatalogFacts,
  buildHuggingFaceModelUrl,
  flattenCatalogRecord,
  stableCatalogJson,
} from "./model-detail-catalog-facts";

afterEach(cleanup);

function makeModel(
  overrides: Partial<OpenRouterDiscoveryModel> = {},
): OpenRouterDiscoveryModel {
  return {
    architecture: {
      inputModalities: ["text"],
      instructType: null,
      modality: "text->text",
      outputModalities: ["text"],
      tokenizer: "Other",
    },
    availability: "discovery_only",
    canonicalSlug: "acme/model",
    contextLength: 128_000,
    created: 1_700_000_000,
    description: "A catalog model.",
    expirationDate: null,
    id: "acme/model",
    links: { details: "https://example.test/model" },
    name: "Acme Model",
    pricing: {},
    supportedParameters: [],
    topProvider: {
      contextLength: 128_000,
      isModerated: null,
      maxCompletionTokens: null,
    },
    ...overrides,
  };
}

describe("ModelDetailCatalogFacts", () => {
  it("formats catalog pricing with modality-specific units", () => {
    const model = makeModel({
      architecture: {
        inputModalities: ["text"],
        instructType: null,
        modality: "text->speech",
        outputModalities: ["speech"],
        tokenizer: "Other",
      },
      canonicalSlug: "deepgram/aura-2",
      id: "deepgram/aura-2",
      name: "Deepgram: Aura-2",
      pricing: {
        completion: "0",
        prompt: "0.00003",
      },
    });

    const { container } = render(
      createElement(ModelDetailCatalogFacts, { locale: "en", model }),
    );

    const pricing = screen
      .getByRole("heading", { name: "Catalog pricing" })
      .closest("article");
    expect(pricing).not.toBeNull();
    expect(
      within(pricing as HTMLElement).getByText("$30 / M characters"),
    ).toBeTruthy();
    expect(
      within(pricing as HTMLElement).getByText("Not applicable"),
    ).toBeTruthy();
    expect(pricing?.textContent).not.toContain("M tokens");
    expect(
      container
        .querySelector("[data-catalog-pricing-units]")
        ?.getAttribute("data-catalog-pricing-units"),
    ).toBe("typed");
  });

  it("does not call ambiguous rerank zero pricing free", () => {
    const model = makeModel({
      architecture: {
        inputModalities: ["text"],
        instructType: null,
        modality: "text->rerank",
        outputModalities: ["rerank"],
        tokenizer: "Other",
      },
      pricing: {
        completion: "0",
        prompt: "0",
      },
    });

    render(createElement(ModelDetailCatalogFacts, { locale: "en", model }));

    const pricing = screen
      .getByRole("heading", { name: "Catalog pricing" })
      .closest("article");
    expect(
      within(pricing as HTMLElement).getAllByText("Rate not published"),
    ).toHaveLength(2);
    expect(pricing?.textContent).not.toContain("Free");
    expect(pricing?.textContent).not.toContain("M tokens");
  });

  it("shows unpublished instead of inventing a price for absent or invalid facts", () => {
    const model = makeModel({
      pricing: {
        prompt: "not-a-price",
      },
    });

    render(createElement(ModelDetailCatalogFacts, { locale: "zh-CN", model }));

    const pricing = screen
      .getByRole("heading", { name: "目录价格" })
      .closest("article");
    expect(
      within(pricing as HTMLElement).getByText("费率未公布。"),
    ).toBeTruthy();
    expect(pricing?.textContent).not.toContain("免费");
    expect(pricing?.textContent).not.toContain("百万 token");
  });

  it("does not treat ordinary provider documentation as price evidence", () => {
    const model = makeModel({
      id: "meta/model",
      pricing: {
        prompt: "0.000001",
      },
    });

    const { container } = render(
      createElement(ModelDetailCatalogFacts, { locale: "en", model }),
    );

    const source = container.querySelector("[data-catalog-pricing-source]");
    expect(source?.getAttribute("data-catalog-pricing-source")).toBe(
      "catalog_snapshot",
    );
    expect(source?.getAttribute("data-provider-link-price-evidence")).toBe(
      "false",
    );
    expect(source?.textContent).toContain("Rates are catalog snapshot facts.");
    expect(source?.textContent).toContain(
      "Provider documentation is a reference, not evidence for these prices.",
    );
  });

  it("keeps a missing rate unpublished even when model documentation exists", () => {
    const model = makeModel({
      id: "anthropic/model",
      pricing: {},
    });

    render(createElement(ModelDetailCatalogFacts, { locale: "en", model }));

    const pricing = screen
      .getByRole("heading", { name: "Catalog pricing" })
      .closest("article");
    expect(
      within(pricing as HTMLElement).getByText("Rate not published."),
    ).toBeTruthy();
    expect(pricing?.textContent).toContain(
      "Provider documentation is a reference, not evidence for these prices.",
    );
    expect(pricing?.textContent).not.toContain("Free");
    expect(pricing?.textContent).not.toContain("$0");
  });

  it("renders published facts as stable, scannable key/value data", () => {
    const model = makeModel({
      benchmarks: {
        zeta: { score: 0.8, source: "official" },
        alpha: [3, { b: true, a: false }],
      },
      defaultParameters: {
        temperature: 0.2,
        tools: { mode: "auto", parallel: true },
      },
      huggingFaceId: "acme/model-v1",
      knowledgeCutoff: "2025-01",
      reasoning: { effort: "high", supported: true },
      supportedVoices: ["zeta", "alpha"],
    });

    const { container } = render(
      createElement(ModelDetailCatalogFacts, { locale: "en", model }),
    );

    expect(container.querySelector("section")?.id).toBe("catalog-facts");
    expect(screen.queryByRole("heading", { name: "Benchmarks" })).toBeNull();
    expect(container.querySelector("#benchmarks")).toBeNull();
    expect(screen.getByText('"auto"')).toBeTruthy();
    expect(screen.getByText("parallel")).toBeTruthy();
    expect(screen.getByText("2025-01")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "2 published voices" })
        .getAttribute("href"),
    ).toBe("#voices");
    const voices = screen
      .getByRole("heading", { name: "Catalog supported voices" })
      .closest("article");
    expect(voices).not.toBeNull();
    expect(voices?.id).toBe("voices");
    expect(within(voices as HTMLElement).queryByText("alpha")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "View all 2 values" }));
    expect(within(voices as HTMLElement).getByText("alpha")).toBeTruthy();
    expect(within(voices as HTMLElement).getByText("zeta")).toBeTruthy();

    const huggingFaceLink = screen.getByRole("link", {
      name: "acme/model-v1",
    });
    const huggingFaceUrl = new URL(huggingFaceLink.getAttribute("href") ?? "");
    expect(huggingFaceUrl.origin).toBe("https://huggingface.co");
    expect(huggingFaceUrl.pathname).toBe("/acme/model-v1");
  });

  it("distinguishes unpublished fields from published empty structures", () => {
    const model = makeModel({
      benchmarks: {},
      defaultParameters: null,
      reasoning: {},
      supportedVoices: [],
    });

    render(createElement(ModelDetailCatalogFacts, { locale: "zh-CN", model }));

    expect(screen.getByText("目录事实")).toBeTruthy();
    expect(screen.getByText("{}")).toBeTruthy();
    expect(screen.getByText("[]")).toBeTruthy();
    expect(screen.getAllByText("模型目录未发布。")).toHaveLength(3);
    expect(screen.queryByText("0")).toBeNull();
  });

  it("does not create a link for an untrusted Hugging Face ID", () => {
    const model = makeModel({
      huggingFaceId: "https://evil.example/steal",
    });

    render(createElement(ModelDetailCatalogFacts, { locale: "en", model }));

    expect(screen.getByText("https://evil.example/steal")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("keeps a large voice catalog concise until the user expands it", () => {
    const voices = Array.from(
      { length: 90 },
      (_, index) => `voice-${String(89 - index).padStart(2, "0")}`,
    );
    const model = makeModel({ supportedVoices: voices });

    const { container } = render(
      createElement(ModelDetailCatalogFacts, { locale: "en", model }),
    );

    const countLink = screen.getByRole("link", {
      name: "90 published voices",
    });
    expect(countLink.getAttribute("href")).toBe("#voices");
    expect(countLink.closest("article")?.id).toBe("voices");
    expect(countLink.getAttribute("data-catalog-fact-count")).toBe("90");
    expect(screen.queryByText("voice-00")).toBeNull();
    expect(
      container.querySelectorAll(".model-detail-catalog-facts-voice-list li"),
    ).toHaveLength(0);

    const toggle = screen.getByRole("button", {
      name: "View all 90 values",
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);

    expect(
      screen
        .getByRole("button", { name: "Hide values" })
        .getAttribute("aria-expanded"),
    ).toBe("true");
    const items = container.querySelectorAll(
      ".model-detail-catalog-facts-voice-list li",
    );
    expect(items).toHaveLength(90);
    expect(items.item(0).textContent).toBe("voice-00");
    expect(items.item(89).textContent).toBe("voice-89");

    fireEvent.click(screen.getByRole("button", { name: "Hide values" }));
    expect(screen.queryByText("voice-00")).toBeNull();
  });
});

describe("ModelBenchmarksSection", () => {
  it("renders an independent anchor with six facts, then all facts, then six again", () => {
    const benchmarks = Object.fromEntries(
      Array.from({ length: 10 }, (_, index) => [
        `benchmark-${String(9 - index).padStart(2, "0")}`,
        Number(`0.${index}`),
      ]),
    );
    const model = makeModel({ benchmarks });

    const { container } = render(
      createElement(ModelBenchmarksSection, {
        locale: "en",
        model,
        updatedAt: "2026-07-17T14:22:59.769Z",
      }),
    );

    const section = container.querySelector("section");
    expect(section?.id).toBe("benchmarks");
    expect(
      screen.getByRole("heading", { name: "Benchmarks" }).closest("section"),
    ).toBe(section);
    expect(
      screen.getByText("Catalog snapshot updated at 2026-07-17T14:22:59.769Z."),
    ).toBeTruthy();
    expect(section?.querySelector("time")?.getAttribute("dateTime")).toBe(
      "2026-07-17T14:22:59.769Z",
    );

    const benchmarkArticle = section?.querySelector("article") as HTMLElement;
    const visibleKeys = () =>
      Array.from(
        benchmarkArticle.querySelectorAll(
          ".model-detail-catalog-facts-record > div > dt",
        ),
      ).map((term) => term.textContent);

    expect(visibleKeys()).toEqual([
      "benchmark-00",
      "benchmark-01",
      "benchmark-02",
      "benchmark-03",
      "benchmark-04",
      "benchmark-05",
    ]);
    expect(within(benchmarkArticle).queryByText("benchmark-06")).toBeNull();
    expect(within(benchmarkArticle).getByText("0.9")).toBeTruthy();

    const expand = within(benchmarkArticle).getByRole("button", {
      name: "Show all 10 benchmarks",
    });
    expect(expand.getAttribute("aria-expanded")).toBe("false");
    expect(expand.getAttribute("aria-controls")).toBeTruthy();
    fireEvent.click(expand);

    expect(visibleKeys()).toEqual([
      "benchmark-00",
      "benchmark-01",
      "benchmark-02",
      "benchmark-03",
      "benchmark-04",
      "benchmark-05",
      "benchmark-06",
      "benchmark-07",
      "benchmark-08",
      "benchmark-09",
    ]);
    expect(
      within(benchmarkArticle)
        .getByRole("button", { name: "Show fewer benchmarks" })
        .getAttribute("aria-expanded"),
    ).toBe("true");
    expect(within(benchmarkArticle).getAllByText("0")).toHaveLength(1);

    fireEvent.click(
      within(benchmarkArticle).getByRole("button", {
        name: "Show fewer benchmarks",
      }),
    );
    expect(visibleKeys()).toHaveLength(6);
    expect(within(benchmarkArticle).queryByText("benchmark-09")).toBeNull();
  });

  it("does not invent a snapshot timestamp when the caller omits it", () => {
    const model = makeModel({ benchmarks: { score: 0.75 } });

    const { container } = render(
      createElement(ModelBenchmarksSection, { locale: "en", model }),
    );

    expect(container.querySelector("#benchmarks")).not.toBeNull();
    expect(container.querySelector("time")).toBeNull();
    expect(container.textContent).not.toContain("updated at");
  });

  it.each([null, undefined, {}] as const)(
    "does not render when benchmarks are absent or empty",
    (benchmarks) => {
      const model = makeModel({ benchmarks });

      const { container } = render(
        createElement(ModelBenchmarksSection, { locale: "en", model }),
      );

      expect(container.querySelector("#benchmarks")).toBeNull();
      expect(container.childElementCount).toBe(0);
    },
  );
});

describe("catalog fact helpers", () => {
  it("flattens nested facts with stable object order and unchanged array order", () => {
    const source = {
      zeta: { z: 2, a: 1 },
      alpha: [{ z: false, a: true }, 3],
      empty: [],
    } satisfies Record<string, JsonValue>;

    expect(flattenCatalogRecord(source)).toEqual([
      ["alpha[0].a", true],
      ["alpha[0].z", false],
      ["alpha[1]", 3],
      ["empty", []],
      ["zeta.a", 1],
      ["zeta.z", 2],
    ]);
    expect(source.alpha).toEqual([{ z: false, a: true }, 3]);
  });

  it("sorts nested JSON keys without changing array order", () => {
    expect(
      stableCatalogJson({
        z: 1,
        a: [{ z: false, a: true }, 2],
      }),
    ).toBe('{"a":[{"a":true,"z":false},2],"z":1}');
  });

  it("only builds HTTPS huggingface.co model links from strict repo IDs", () => {
    expect(buildHuggingFaceModelUrl("bert-base-uncased")).toBe(
      "https://huggingface.co/bert-base-uncased",
    );
    expect(buildHuggingFaceModelUrl("meta-llama/Llama-3.1-8B")).toBe(
      "https://huggingface.co/meta-llama/Llama-3.1-8B",
    );
    expect(buildHuggingFaceModelUrl("../admin")).toBeNull();
    expect(buildHuggingFaceModelUrl("safe/model/extra")).toBeNull();
    expect(buildHuggingFaceModelUrl("safe/%2Fadmin")).toBeNull();
    expect(buildHuggingFaceModelUrl("https://evil.example/model")).toBeNull();
  });
});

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

import {
  ModelProviderEndpoints,
  buildModelProviderEndpointRows,
  deriveModelProviderEndpointRenderState,
  formatProviderLinkLabel,
  sortModelProviderEndpointRows,
} from "./model-provider-endpoints";

afterEach(cleanup);

describe("ModelProviderEndpoints", () => {
  it("renders generic endpoint facts with real units and never calls status zero online", () => {
    render(
      createElement(ModelProviderEndpoints, {
        genericEndpoints: [
          {
            latency_last_30m: 4.27,
            sample_count: 12,
            pricing: {
              completion: "0.000015",
              discount: 0.5,
              prompt: "0.000003",
            },
            provider_name: "Moonshot AI",
            status: 0,
            throughput_last_30m: 25,
            uptime_last_30m: 99.84,
          },
        ],
        imageEndpoints: [],
        locale: "en",
        modelId: "moonshotai/kimi-k3",
        outputModalities: ["text"],
      }),
    );

    expect(
      screen.getByRole("heading", { name: "Provider endpoints" }),
    ).toBeTruthy();
    expect(screen.getByText("$3 / M tokens")).toBeTruthy();
    expect(screen.getByText("$15 / M tokens")).toBeTruthy();
    expect(screen.queryByText(/discount/i)).toBeNull();
    expect(screen.getByText("0 (raw)")).toBeTruthy();
    expect(screen.queryByText(/online/i)).toBeNull();
    expect(screen.getByText("4.27s")).toBeTruthy();
    expect(screen.getByText("25 tok/s")).toBeTruthy();
    expect(screen.getByText("99.84%")).toBeTruthy();

    const vendorLink = screen.getByRole("link", {
      name: "Provider developer documentation",
    });
    expect(vendorLink.getAttribute("href")).toBe(
      "https://platform.moonshot.ai/docs",
    );
  });

  it("labels a configured endpoint with no telemetry as sample insufficient", () => {
    render(
      createElement(ModelProviderEndpoints, {
        genericEndpoints: [
          {
            provider_name: "Deepgram",
            sample_count: 0,
            status: 0,
            telemetry_status: "sample_insufficient",
          },
        ],
        imageEndpoints: [],
        locale: "en",
        modelId: "deepgram/aura-2",
        outputModalities: ["speech"],
        requestStatus: "success",
      }),
    );

    const row = screen.getByText("Deepgram").closest("tr");
    expect(row?.getAttribute("data-endpoint-telemetry-status")).toBe(
      "sample_insufficient",
    );
    expect(
      within(row as HTMLElement).getByText(
        "0 (raw) · Configured, telemetry sample insufficient (0/10)",
      ),
    ).toBeTruthy();
    expect(within(row as HTMLElement).getAllByText("—")).toHaveLength(3);
    expect(
      screen.queryByRole("columnheader", { name: /Throughput/ }),
    ).toBeNull();
  });

  it("does not invent a zero sample count for external endpoint facts", () => {
    render(
      createElement(ModelProviderEndpoints, {
        genericEndpoints: [{ provider_name: "External Host", status: 0 }],
        imageEndpoints: [],
        locale: "en",
        outputModalities: ["text"],
        requestStatus: "success",
      }),
    );

    const row = screen.getByText("External Host").closest("tr");
    expect(row?.textContent).toContain("0 (raw)");
    expect(row?.textContent).not.toContain("0/10");
    expect(row?.textContent).not.toContain("sample insufficient");
  });

  it("keeps image billable, unit, and cost facts raw and leaves unavailable metrics empty", () => {
    render(
      createElement(ModelProviderEndpoints, {
        genericEndpoints: [],
        imageEndpoints: [
          {
            pricing: [
              {
                billable: "output_image",
                cost_usd: 0.03,
                unit: "megapixel",
              },
            ],
            provider_name: "Black Forest Labs",
            provider_slug: "black-forest-labs",
          },
        ],
        locale: "en",
        modelId: "black-forest-labs/flux.2-pro",
        outputModalities: ["image"],
      }),
    );

    expect(screen.getByText("$0.03 / megapixel · output_image")).toBeTruthy();
    expect(screen.queryByText(/\$30,?000/)).toBeNull();
    const row = screen.getByText("Black Forest Labs").closest("tr");
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getAllByText("—")).toHaveLength(3);
    expect(
      screen.queryByRole("columnheader", { name: /Throughput/ }),
    ).toBeNull();
    expect(
      screen.getByRole("link", { name: "Official model documentation" }),
    ).toBeTruthy();
  });

  it("merges a specialized image price into the matching generic provider row", () => {
    const rows = buildModelProviderEndpointRows({
      genericEndpoints: [
        {
          pricing: {
            completion: "0",
            image_output: "0.00000732421875",
            prompt: "0",
          },
          provider_name: "Black Forest Labs",
          sample_count: 12,
          status: 0,
          uptime_last_30m: 100,
        },
      ],
      imageEndpoints: [
        {
          pricing: [
            {
              billable: "output_image",
              cost_usd: 0.03,
              unit: "megapixel",
            },
          ],
          provider_name: "Black Forest Labs",
          provider_slug: "black-forest-labs",
        },
      ],
      locale: "en",
      modelId: "black-forest-labs/flux.2-pro",
      outputModalities: ["image"],
    });

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      prices: [
        {
          display: "$0.03 / megapixel · output_image",
          key: "output_image",
        },
      ],
      source: "image",
      status: 0,
      uptime: 100,
      uptimePeriod: "30m",
      sampleCount: 12,
    });
  });

  it("does not invent a vendor link and sorts metric columns with missing values last", () => {
    render(
      createElement(ModelProviderEndpoints, {
        genericEndpoints: [
          {
            latency_last_30m: null,
            provider_name: "Unknown Host",
          },
          {
            latency_last_30m: 5,
            provider_name: "Slow Host",
          },
          {
            latency_last_30m: 1,
            provider_name: "Fast Host",
          },
        ],
        imageEndpoints: [],
        locale: "zh-CN",
        modelId: "unknown-vendor/model",
        outputModalities: ["text"],
      }),
    );

    expect(screen.queryByRole("link", { name: "厂商官方资料" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "延迟" }));

    const names = screen
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).getAllByRole("cell")[0]?.textContent);
    expect(names).toEqual(["Fast Host", "Slow Host", "Unknown Host"]);

    fireEvent.click(screen.getByRole("button", { name: "延迟" }));
    const descendingNames = screen
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).getAllByRole("cell")[0]?.textContent);
    expect(descendingNames).toEqual(["Slow Host", "Fast Host", "Unknown Host"]);
  });

  it("does not surface a competitor link as vendor documentation", () => {
    render(
      createElement(ModelProviderEndpoints, {
        genericEndpoints: [{ provider_name: "OpenRouter" }],
        imageEndpoints: [],
        locale: "en",
        modelId: "openrouter/auto",
        outputModalities: ["text"],
      }),
    );

    expect(screen.queryByRole("link")).toBeNull();
  });

  it.each([
    ["model_docs", "Official model documentation", "模型官方文档"],
    ["modality_docs", "Official modality documentation", "模态官方文档"],
    ["general_docs", "Provider developer documentation", "厂商开发文档"],
    ["provider_home", "Provider website", "厂商官网"],
  ] as const)(
    "labels %s without overstating its evidence level",
    (kind, english, chinese) => {
      const link = {
        author: "fixture",
        displayName: "Fixture",
        href: "https://example.com" as const,
        kind,
        source: "provider_official" as const,
      };

      expect(formatProviderLinkLabel(link, "en")).toBe(english);
      expect(formatProviderLinkLabel(link, "zh-CN")).toBe(chinese);
    },
  );

  it.each([
    {
      absent: [
        "Moonshot AI",
        "— No public endpoint data",
        "— Provider endpoint data unavailable",
      ],
      expected: "Loading provider endpoints",
      requestStatus: "loading" as const,
      state: "loading",
    },
    {
      absent: [
        "Loading provider endpoints",
        "— No public endpoint data",
        "— Provider endpoint data unavailable",
      ],
      expected: "Moonshot AI",
      requestStatus: "success" as const,
      state: "ready",
    },
    {
      absent: [
        "Moonshot AI",
        "Loading provider endpoints",
        "— Provider endpoint data unavailable",
      ],
      expected: "— No public endpoint data",
      requestStatus: "success" as const,
      state: "empty",
    },
    {
      absent: [
        "Moonshot AI",
        "Loading provider endpoints",
        "— No public endpoint data",
      ],
      expected: "— Provider endpoint data unavailable",
      requestStatus: "failed" as const,
      state: "unavailable",
    },
  ])(
    "renders only the $state request state",
    ({ absent, expected, requestStatus, state }) => {
      render(
        createElement(ModelProviderEndpoints, {
          genericEndpoints:
            state === "empty"
              ? []
              : [
                  {
                    provider_name: "Moonshot AI",
                    throughput_last_30m: 25,
                  },
                ],
          imageEndpoints: [],
          locale: "en",
          modelId: "moonshotai/kimi-k3",
          outputModalities: ["text"],
          requestStatus,
        }),
      );

      expect(screen.getByText(expected)).toBeTruthy();
      for (const text of absent) {
        expect(screen.queryByText(text)).toBeNull();
      }
      expect(
        document
          .querySelector("tbody")
          ?.getAttribute("data-provider-endpoints-state"),
      ).toBe(state);
    },
  );

  it("does not infer empty from legacy initial empty arrays without a successful request", () => {
    render(
      createElement(ModelProviderEndpoints, {
        genericEndpoints: [],
        imageEndpoints: [],
        locale: "en",
        modelId: "moonshotai/kimi-k3",
        outputModalities: ["text"],
      }),
    );

    expect(screen.queryByText("Loading provider endpoints")).toBeNull();
    expect(screen.queryByText("— No public endpoint data")).toBeNull();
    expect(
      screen.queryByText("— Provider endpoint data unavailable"),
    ).toBeNull();
    expect(
      document
        .querySelector("tbody")
        ?.getAttribute("data-provider-endpoints-state"),
    ).toBe("deferred");
  });
});

describe("provider endpoint row helpers", () => {
  it("derives four mutually exclusive states from request lifecycle and real rows", () => {
    expect(
      deriveModelProviderEndpointRenderState({
        requestStatus: "loading",
        rowCount: 1,
      }),
    ).toBe("loading");
    expect(
      deriveModelProviderEndpointRenderState({
        requestStatus: "success",
        rowCount: 1,
      }),
    ).toBe("ready");
    expect(
      deriveModelProviderEndpointRenderState({
        requestStatus: "success",
        rowCount: 0,
      }),
    ).toBe("empty");
    expect(
      deriveModelProviderEndpointRenderState({
        requestStatus: "failed",
        rowCount: 1,
      }),
    ).toBe("unavailable");
  });

  it("uses the one-day uptime only when the 30-minute fact is absent", () => {
    const [row] = buildModelProviderEndpointRows({
      genericEndpoints: [
        {
          provider_name: "Acme",
          uptime_last_1d: 97,
          uptime_last_30m: null,
        },
      ],
      imageEndpoints: [],
      locale: "en",
      outputModalities: ["text"],
    });

    expect(row?.uptime).toBe(97);
    expect(row?.uptimePeriod).toBe("1d");
  });

  it("sorts price by the raw published rate without converting unknown units", () => {
    const rows = buildModelProviderEndpointRows({
      genericEndpoints: [],
      imageEndpoints: [
        {
          pricing: [
            { billable: "output_image", cost_usd: 0.04, unit: "image" },
          ],
          provider_name: "B",
        },
        {
          pricing: [
            { billable: "output_image", cost_usd: 0.02, unit: "image" },
          ],
          provider_name: "A",
        },
      ],
      locale: "en",
      outputModalities: ["image"],
    });

    expect(
      sortModelProviderEndpointRows(rows, {
        direction: "asc",
        key: "price",
      }).map((row) => row.providerName),
    ).toEqual(["A", "B"]);
  });
});

// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route } from "./models/$provider/$model";
const params = vi.hoisted(() => ({
  provider: "black-forest-labs",
  model: "flux.2-pro",
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({
    options,
    useParams: () => params,
  }),
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));
vi.mock("#/lib/i18n", () => ({
  useI18n: () => ({ locale: "en", t: (key: string) => key }),
}));
vi.mock("#/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: null, isPending: false }) },
}));
beforeEach(() => {
  params.provider = "black-forest-labs";
  params.model = "flux.2-pro";
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("model detail independent rendered review", () => {
  it.each(["auto", "free"])(
    "renders openrouter/%s as a router without substituting a concrete target",
    (model) => {
      params.provider = "openrouter";
      params.model = model;
      vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
      const view = render(createElement(Route.options.component!));
      const page = view.container.querySelector("[data-model-detail-id]");
      expect(page?.getAttribute("data-model-detail-id")).toBe(`openrouter/${model}`);
      expect(page?.getAttribute("data-model-detail-type")).toBe("router");
      expect(screen.queryByRole("button", { name: "LATEST" })).toBeNull();
      expect(screen.queryByText("Current target unavailable")).toBeNull();
      expect(screen.queryByRole("heading", { name: "Providers" })).toBeNull();
      expect(screen.getByRole("tabpanel").textContent).toContain(`openrouter/${model}`);
    },
  );
  it("does not hide image endpoint rate limiting behind an empty generic endpoint response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).startsWith("/api/discovery/models/")
          ? Response.json({
              modelId: "black-forest-labs/flux.2-pro",
              data: {
                model: { id: "black-forest-labs/flux.2-pro" },
                endpoints: [],
                endpointsAvailable: true,
                endpointFacts: {
                  state: "empty",
                  reason: null,
                  upstreamStatus: 200,
                },
                imageEndpoints: [],
                imageEndpointsAvailable: false,
                imageEndpointFacts: {
                  state: "unavailable",
                  reason: "rate_limited",
                  upstreamStatus: 429,
                },
              },
            })
          : new Response("", { status: 503 }),
      ),
    );
    render(createElement(Route.options.component!));
    expect(
      await screen.findByText(/Endpoint loading is rate limited/),
    ).toBeTruthy();
    expect(screen.queryByText("No published provider endpoints")).toBeNull();
  });
  it("does not reuse previous alias description or target while the next route is loading", async () => {
    params.provider = "~anthropic";
    params.model = "claude-sonnet-latest";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (
          url.includes("/api/discovery/models/~anthropic/claude-sonnet-latest")
        )
          return Response.json({
            modelId: "~anthropic/claude-sonnet-latest",
            data: {
              model: {
                id: "~anthropic/claude-sonnet-latest",
                alias_target: {
                  slug: "anthropic/claude-sonnet-5",
                  name: "First target",
                },
              },
              descriptionFact: {
                description: "First alias description",
                isSummary: false,
              },
              endpoints: [],
              endpointsAvailable: false,
            },
          });
        if (url.includes("/api/discovery/models/~anthropic/claude-opus-latest"))
          return new Promise<Response>(() => {});
        return new Response("", { status: 503 });
      }),
    );
    const view = render(createElement(Route.options.component!));
    await screen.findByText("First alias description");
    params.model = "claude-opus-latest";
    view.rerender(createElement(Route.options.component!));
    expect(screen.queryByText("First alias description")).toBeNull();
    expect(screen.queryAllByText("First target")).toHaveLength(0);
    expect(
      view.container
        .querySelector("[data-model-detail-id]")
        ?.getAttribute("data-model-detail-id"),
    ).toBe("~anthropic/claude-opus-latest");
  });
});

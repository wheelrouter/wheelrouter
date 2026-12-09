// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ReactNode } from "react";
import { gatewayModels } from "#/lib/ai/models";
import { replaceModelDirectorySearch } from "#/lib/public-route-search";
import { UnifiedDiscoveryCatalog } from "./models";

// Test interaction state with a bounded, real-schema snapshot. Full catalogue
// parsing/union/evidence behavior is covered by the dedicated catalogue tests;
// rendering every public row for every click is CPU-bound on hosted runners.
vi.mock("#/lib/openrouter-discovery-catalog.snapshot", async original => {
  const actual = await original<typeof import("#/lib/openrouter-discovery-catalog.snapshot")>()
  const snapshot = actual.openRouterDiscoverySnapshot
  const required = new Set([
    "~deepseek/deepseek-pro-latest",
    "~deepseek/deepseek-flash-latest",
    "aion-labs/aion-3.0",
  ])
  const selected = snapshot.models.filter(model => required.has(model.id))
  for (const predicate of [
    (model: (typeof snapshot.models)[number]) => model.id.endsWith(":free") && Number(model.pricing.prompt) === 0 && Number(model.pricing.completion) === 0,
    (model: (typeof snapshot.models)[number]) => model.architecture.inputModalities.includes("image"),
    (model: (typeof snapshot.models)[number]) => model.architecture.inputModalities.includes("audio"),
    (model: (typeof snapshot.models)[number]) => model.architecture.outputModalities.includes("image"),
  ]) {
    const model = snapshot.models.find(predicate)
    if (model) selected.push(model)
  }
  const models = [...new Map(selected.map(model => [model.id, model])).values()]
  return { ...actual, openRouterDiscoverySnapshot: { ...snapshot, models } }
})

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => options,
  Link: ({
    children,
    className,
  }: {
    children: ReactNode;
    className?: string;
  }) => <a className={className}>{children}</a>,
  Outlet: () => null,
  useRouterState: vi.fn(),
}));
vi.mock("#/lib/usage", () => ({ listProviderStatus: vi.fn() }));
vi.mock("#/lib/auth-client", () => ({ authClient: {} }));

beforeEach(() => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise(() => {})),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const rows = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("[data-model-id]"));
describe("Models directory interactions", () => {
  it("exposes an accessible mobile filter disclosure", () => {
    const { container } = render(
      <UnifiedDiscoveryCatalog callableStatus="ready" />,
    );
    const toggle = screen.getByRole("button", {
      name: /^models\.filters/,
    });
    const filters = container.querySelector("#model-directory-filters");

    expect(toggle.getAttribute("aria-controls")).toBe(
      "model-directory-filters",
    );
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByRole("complementary", { name: "models.filters" })).toBe(
      filters,
    );
    expect(filters?.classList.contains("is-expanded")).toBe(false);

    fireEvent.click(toggle);

    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(filters?.classList.contains("is-expanded")).toBe(true);
  });

  it("summarizes active mobile filters and resets back to the results", () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const { container } = render(
      <UnifiedDiscoveryCatalog callableStatus="ready" />,
    );
    const toggle = screen.getByRole("button", {
      name: /^models\.filters/,
    });
    const count = container.querySelector(".model-directory-filter-count");

    expect(count?.textContent).toBe("0");
    fireEvent.click(toggle);
    fireEvent.click(
      screen.getByRole("checkbox", { name: "models.modality.image" }),
    );
    fireEvent.change(
      screen.getByRole("combobox", { name: "models.directoryVariants" }),
      { target: { value: "free" } },
    );
    expect(count?.textContent).toBe("2");

    fireEvent.click(
      screen.getByRole("button", { name: "models.directoryReset" }),
    );

    const results = container.querySelector("#model-directory-results");
    expect(count?.textContent).toBe("0");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(results);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" });
  });

  it("confirms clipboard success and reports copy failures", async () => {
    const writeText = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("clipboard blocked"));
    Object.defineProperty(window.navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    render(<UnifiedDiscoveryCatalog callableStatus="ready" />);
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "~deepseek/deepseek-pro-latest" },
    });

    fireEvent.click(
      screen.getByRole("button", { name: "models.directoryCopy" }),
    );
    expect((await screen.findByRole("status")).textContent).toContain(
      "models.directoryCopySuccess",
    );
    expect(writeText).toHaveBeenLastCalledWith("~deepseek/deepseek-pro-latest");

    fireEvent.click(
      screen.getByRole("button", { name: "models.directoryCopy" }),
    );
    expect((await screen.findByRole("status")).textContent).toContain(
      "models.directoryCopyFailed",
    );
  });

  it("searches the current catalog and persists pinned models across mounts", () => {
    const first = render(<UnifiedDiscoveryCatalog callableStatus="ready" />);
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "~deepseek/deepseek-pro-latest" },
    });
    expect(rows(first.container)).toHaveLength(1);
    fireEvent.click(
      screen.getByRole("button", { name: "models.directoryPin" }),
    );
    expect(JSON.parse(localStorage.getItem("agw.pinned-models")!)).toEqual([
      "~deepseek/deepseek-pro-latest",
    ]);
    first.unmount();
    const second = render(<UnifiedDiscoveryCatalog callableStatus="ready" />);
    fireEvent.click(
      screen.getByRole("button", { name: "models.directoryPinned" }),
    );
    expect(
      rows(second.container).map((row) => row.getAttribute("data-model-id")),
    ).toEqual(["~deepseek/deepseek-pro-latest"]);
  });

  it("hydrates query, provider, price, and context filters from route search", () => {
    const { container } = render(
      <UnifiedDiscoveryCatalog
        callableStatus="ready"
        initialSearch={{
          max_input_price: 1,
          max_output_price: 2,
          min_context: 1_000_000,
          provider: "deepseek",
          q: "~deepseek/deepseek-pro-latest",
        }}
      />,
    );

    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe(
      "~deepseek/deepseek-pro-latest",
    );
    expect(
      rows(container).map((row) => row.getAttribute("data-model-id")),
    ).toEqual(["~deepseek/deepseek-pro-latest"]);
  });

  it("writes route-exposed controls to a strict shareable URL", () => {
    window.history.replaceState(
      null,
      "",
      "/models?api_key=secret&unknown=private",
    );
    render(<UnifiedDiscoveryCatalog callableStatus="ready" />);

    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "  deepseek  " },
    });
    fireEvent.change(
      screen.getByRole("combobox", { name: "models.catalogAuthor" }),
      { target: { value: "deepseek" } },
    );
    fireEvent.change(
      screen.getByRole("combobox", { name: "models.referenceInputPrice" }),
      { target: { value: "5" } },
    );
    fireEvent.change(
      screen.getByRole("combobox", { name: "models.referenceOutputPrice" }),
      { target: { value: "20" } },
    );
    fireEvent.change(
      screen.getByRole("combobox", { name: "models.referenceContext" }),
      { target: { value: "131072" } },
    );
    fireEvent.change(
      screen.getByRole("combobox", { name: "models.capability" }),
      { target: { value: "streaming" } },
    );
    fireEvent.change(screen.getByRole("combobox", { name: "models.sort" }), {
      target: { value: "output" },
    });

    expect(window.location.search).toBe(
      "?capability=streaming&max_input_price=5&max_output_price=20&min_context=131072&provider=deepseek&q=deepseek&sort=output",
    );
    expect(window.location.href).not.toContain("secret");
    expect(window.location.href).not.toContain("unknown");
  });

  it("normalizes invalid model URL state and omits default values", () => {
    window.history.replaceState(null, "", "/models?token=private");

    replaceModelDirectorySearch({
      capability: "all",
      max_input_price: "not-a-number",
      max_output_price: -1,
      min_context: 1.5,
      provider: "all",
      q: "   ",
      sort: undefined,
    });

    expect(window.location.pathname).toBe("/models");
    expect(window.location.search).toBe("");
  });

  it("clears all shareable model filters on reset", () => {
    window.history.replaceState(
      null,
      "",
      "/models?q=deepseek&provider=deepseek&sort=context&api_key=secret",
    );
    render(
      <UnifiedDiscoveryCatalog
        initialSearch={{
          provider: "deepseek",
          q: "deepseek",
          sort: "context",
        }}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "models.directoryReset" }),
    );

    expect(window.location.pathname).toBe("/models");
    expect(window.location.search).toBe("");
  });

  it("hydrates capability filters and fails closed for uncertified providers", () => {
    const vision = render(
      <UnifiedDiscoveryCatalog
        initialSearch={{
          capability: "vision",
          q: "~deepseek/deepseek-flash-latest",
        }}
      />,
    );
    expect(
      rows(vision.container).map((row) => row.getAttribute("data-model-id")),
    ).toEqual(["~deepseek/deepseek-flash-latest"]);
    vision.unmount();

    const certified = render(
      <UnifiedDiscoveryCatalog
        initialSearch={{ capability: "byok", provider: "deepseek" }}
      />,
    );
    expect(rows(certified.container).length).toBeGreaterThan(0);
    expect(
      rows(certified.container).every((row) =>
        /^~?deepseek\//.test(row.getAttribute("data-model-id") ?? ""),
      ),
    ).toBe(true);
    certified.unmount();

    const unknown = render(
      <UnifiedDiscoveryCatalog
        initialSearch={{ capability: "byok", q: "aion-labs/aion-3.0" }}
      />,
    );
    expect(rows(unknown.container)).toHaveLength(0);
  });

  it.each([
    [undefined, "newest"],
    ["input", "input"],
    ["output", "output"],
    ["context", "context"],
    ["latency", "newest"],
    ["errors", "newest"],
  ] as const)(
    "maps the %s route sort into the unified catalog",
    (sort, expected) => {
      render(<UnifiedDiscoveryCatalog initialSearch={{ sort }} />);

      expect(
        (
          screen.getByRole("combobox", {
            name: "models.sort",
          }) as HTMLSelectElement
        ).value,
      ).toBe(expected);
    },
  );
  // Keep all checkbox/reset/table transitions; the bounded catalogue avoids
  // conflating hosted-runner DOM throughput with interaction correctness.
  it("combines input checkboxes, supports reset and toggles the table", () => {
    const { container } = render(
      <UnifiedDiscoveryCatalog callableStatus="ready" />,
    );
    const allCount = rows(container).length;
    fireEvent.click(
      screen.getByRole("checkbox", { name: "models.modality.image" }),
    );
    fireEvent.click(
      screen.getByRole("checkbox", { name: "models.modality.audio" }),
    );
    expect(rows(container).length).toBeLessThan(allCount);
    expect(
      (
        screen.getByRole("checkbox", {
          name: "models.modality.image",
        }) as HTMLInputElement
      ).checked,
    ).toBe(true);
    expect(
      (
        screen.getByRole("checkbox", {
          name: "models.modality.audio",
        }) as HTMLInputElement
      ).checked,
    ).toBe(true);
    fireEvent.click(
      screen.getByRole("button", { name: "models.directoryReset" }),
    );
    expect(rows(container)).toHaveLength(allCount);
    fireEvent.click(
      screen.getByRole("button", { name: "models.directoryTable" }),
    );
    expect(
      container.querySelector('[data-model-display="table"]'),
    ).toBeTruthy();
  }, 10_000);
  it("filters genuinely free variants and shows a useful empty search state", () => {
    const { container } = render(
      <UnifiedDiscoveryCatalog callableStatus="ready" />,
    );
    fireEvent.change(
      screen.getByRole("combobox", { name: "models.directoryVariants" }),
      { target: { value: "free" } },
    );
    expect(rows(container).length).toBeGreaterThan(0);
    expect(
      rows(container).some(
        (row) =>
          row.getAttribute("data-model-id") === "~deepseek/deepseek-pro-latest",
      ),
    ).toBe(false);
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "does-not-exist-9999" },
    });
    expect(rows(container)).toHaveLength(0);
    expect(screen.getByText("models.directoryEmpty")).toBeTruthy();
  });

  it("separates account-eligible models from public discovery metadata", () => {
    const eligibleModel = gatewayModels[0]!;
    const { container } = render(
      <UnifiedDiscoveryCatalog
        callableStatus="ready"
        localModels={[eligibleModel]}
      />,
    );

    expect(
      container.querySelector('[data-model-catalog-scope="eligibility"]')
        ?.textContent,
    ).toContain("models.catalogUnifiedBody");

    fireEvent.change(
      screen.getByRole("combobox", { name: "models.availability" }),
      { target: { value: "available" } },
    );

    expect(rows(container)).toHaveLength(1);
    expect(rows(container)[0]?.getAttribute("data-model-id")).toBe(
      eligibleModel.id,
    );
    expect(
      rows(container)[0]?.querySelector('[data-model-availability="available"]')
        ?.textContent,
    ).toBe("models.catalogEvidenceEligible");

    fireEvent.change(
      screen.getByRole("combobox", { name: "models.availability" }),
      { target: { value: "discovery" } },
    );

    expect(rows(container).length).toBeGreaterThan(0);
    expect(
      rows(container).some(
        (row) => row.getAttribute("data-model-id") === eligibleModel.id,
      ),
    ).toBe(false);
    expect(
      rows(container).every(
        (row) =>
          row.querySelector('[data-model-availability="discovery"]') !== null,
      ),
    ).toBe(true);
  });

  it("keeps the public directory visible when account eligibility is unknown", () => {
    const { container } = render(
      <UnifiedDiscoveryCatalog callableStatus="unavailable" />,
    );

    expect(rows(container).length).toBeGreaterThan(0);
    expect(
      container.querySelector('[data-model-eligibility="unavailable"]')
        ?.textContent,
    ).toBe("models.catalogEligibilityUnavailable");
    expect(
      container.querySelector('[data-model-catalog-scope="eligibility"]'),
    ).toBeNull();
    expect(
      rows(container).every(
        (row) =>
          row.querySelector('[data-model-availability="discovery"]') !== null,
      ),
    ).toBe(true);
  });

  it("keeps discovery badges fixed while model titles remain shrinkable", () => {
    const { container } = render(
      <UnifiedDiscoveryCatalog callableStatus="unavailable" />,
    );
    const row = rows(container)[0]!;
    const title = row.querySelector(".model-reference-title");
    const titleLink = title?.querySelector(".model-directory-title-link");
    const badge = title?.querySelector(
      '[data-model-availability="discovery"]',
    );

    expect(titleLink).toBeTruthy();
    expect(badge?.classList.contains("model-directory-availability-badge")).toBe(
      true,
    );
  });
});

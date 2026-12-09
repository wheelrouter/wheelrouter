// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProviderDirectory } from "./ProviderDirectory";
import { ProviderComparison } from "./ProviderComparison";
import {
  emptyProviderFilters,
  localProviderEntries,
  matchesProviderCapability,
  matchesProviderFilters,
  providerRetention,
  publicProviderSnapshot,
  sortProviderEntries,
  type ProviderEntry,
} from "./provider-directory-data";
import { parseProviderDirectorySearch } from "#/lib/public-route-search";

vi.mock("#/lib/i18n", () => ({ useI18n: () => ({ locale: "en" }) }));
afterEach(() => {
  cleanup();
  window.history.replaceState({}, "", "/providers");
});
describe("Provider directory data and interactions", () => {
  it("uses OR within training and retention, AND across distinct filter groups", () => {
    const rows = publicProviderSnapshot.providers;
    const filters = emptyProviderFilters();
    filters.training = ["trains", "no-training"];
    expect(
      rows.filter((p) => matchesProviderFilters(p, "", filters)),
    ).toHaveLength(rows.length);
    filters.retention = ["zero", "limited"];
    const matching = rows.filter((p) => matchesProviderFilters(p, "", filters));
    expect(matching.length).toBeGreaterThan(0);
    expect(
      matching.every((p) => ["zero", "limited"].includes(providerRetention(p))),
    ).toBe(true);
    filters.access = ["byok"];
    expect(
      rows
        .filter((p) => matchesProviderFilters(p, "", filters))
        .every((p) => p.byok),
    ).toBe(true);
  });
  it("never imports public usage or fills missing gateway policy facts", () => {
    const rows = localProviderEntries([
      {
        provider: "openai",
        totalTokens: 321,
        requests: 1,
        status: "operational",
      },
    ]);
    const row = rows.find((p) => p.id === "openai")!;
    expect(row.dailyTokens).toBe(321);
    expect(row.monthlyTokens).toBeNull();
    expect(row.freeModelCount).toBeNull();
    expect(row.moderation).toBeNull();
    expect(
      sortProviderEntries(
        [row, { ...row, id: "unknown", dailyTokens: null }],
        "dailyTokens",
        "asc",
      ).at(-1)?.id,
    ).toBe("unknown");
  });
  it("applies every shareable capability from certified public or local evidence", () => {
    const rows = publicProviderSnapshot.providers;
    expect(
      rows
        .filter((provider) => matchesProviderCapability(provider, "byok"))
        .every((provider) => provider.byok === true),
    ).toBe(true);
    expect(
      rows
        .filter((provider) => matchesProviderCapability(provider, "zdr"))
        .every((provider) => providerRetention(provider) === "zero"),
    ).toBe(true);
    expect(
      rows
        .filter((provider) => matchesProviderCapability(provider, "noTraining"))
        .every((provider) => provider.trains === false),
    ).toBe(true);
    expect(
      rows
        .filter((provider) => matchesProviderCapability(provider, "streaming"))
        .every((provider) => provider.streaming === true),
    ).toBe(true);
    expect(
      rows
        .filter((provider) => matchesProviderCapability(provider, "structured"))
        .every((provider) => provider.structuredOutputs === true),
    ).toBe(true);
    for (const capability of [
      "byok",
      "zdr",
      "noTraining",
      "streaming",
      "structured",
    ] as const) {
      expect(
        rows.some((provider) =>
          matchesProviderCapability(provider, capability),
        ),
      ).toBe(true);
    }
  });
  it("applies every capability deep link to the rendered provider set", () => {
    const rows = publicProviderSnapshot.providers;
    for (const capability of [
      "byok",
      "zdr",
      "noTraining",
      "streaming",
      "structured",
    ] as const) {
      const view = render(
        <ProviderDirectory
          initialCapability={capability}
          status={[]}
          resources={null}
        />,
      );
      expect(screen.getAllByRole("row")).toHaveLength(
        rows.filter((provider) =>
          matchesProviderCapability(provider, capability),
        ).length + 1,
      );
      view.unmount();
    }
  });
  it("fails closed when public or local capability evidence is unknown", () => {
    const publicOnly: ProviderEntry = {
      ...publicProviderSnapshot.providers.find(provider => provider.id === "tencent")!,
      streaming: null,
      structuredOutputs: null,
    };
    expect(publicOnly.streaming).toBeNull();
    expect(publicOnly.structuredOutputs).toBeNull();
    expect(matchesProviderCapability(publicOnly, "streaming")).toBe(false);
    expect(matchesProviderCapability(publicOnly, "structured")).toBe(false);

    const unknown: ProviderEntry = {
      byok: null,
      dailyTokens: null,
      freeModelCount: null,
      headquarters: null,
      iconUrl: null,
      id: "unknown",
      modalities: [],
      modelCount: null,
      moderation: null,
      monthlyTokens: null,
      name: "Unknown",
      privacyUrl: null,
      retentionDays: null,
      retainsPrompts: null,
      streaming: null,
      structuredOutputs: null,
      termsUrl: null,
      trains: null,
    };
    for (const capability of [
      "byok",
      "zdr",
      "noTraining",
      "streaming",
      "structured",
    ] as const) {
      expect(matchesProviderCapability(unknown, capability)).toBe(false);
    }
  });
  it("exposes checkbox-backed deep links and standalone capabilities accessibly", () => {
    const first = render(
      <ProviderDirectory
        initialCapability="noTraining"
        status={[]}
        resources={null}
      />,
    );
    expect(
      (
        screen.getByRole("checkbox", {
          name: /Does not train/,
        }) as HTMLInputElement
      ).checked,
    ).toBe(true);

    first.unmount();
    window.history.replaceState({}, "", "/providers?capability=streaming");
    render(
      <ProviderDirectory
        initialCapability="streaming"
        status={[]}
        resources={null}
      />,
    );
    expect(screen.getByRole("status").textContent).toContain(
      "Capability filter: Streaming",
    );
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.queryByRole("status")).toBeNull();
    expect(window.location.search).toBe("");
  });
  it("searches, filters, changes view and separates the local data source", () => {
    render(<ProviderDirectory status={[]} resources={null} />);
    expect(screen.getAllByRole("row")).toHaveLength(
      publicProviderSnapshot.providers.length + 1,
    );
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "OpenAI" },
    });
    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(
      screen.getByRole("link", { name: "OpenAI" }).getAttribute("href"),
    ).toBe("https://openrouter.ai/provider/openai");
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("link", { name: "Provider details" })).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Data source" }), {
      target: { value: "gateway" },
    });
    expect(
      screen.getByRole("link", { name: "OpenAI" }).getAttribute("href"),
    ).toBe("/providers/openai");
    expect(screen.queryByRole("link", { name: "Tencent Cloud" })).toBeNull();
  });
  it("hydrates every shareable directory control from validated search values", () => {
    render(
      <ProviderDirectory
        initialCapability="byok"
        initialDirection="asc"
        initialQuery="OpenAI"
        initialSort="models"
        initialSource="gateway"
        initialView="list"
        resources={null}
        status={[]}
      />,
    );

    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe(
      "OpenAI",
    );
    expect(
      (
        screen.getByRole("combobox", {
          name: "Data source",
        }) as HTMLSelectElement
      ).value,
    ).toBe("gateway");
    expect(
      screen.getByRole("button", { name: "List" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      (
        screen.getByRole("checkbox", {
          name: /BYOK supported/,
        }) as HTMLInputElement
      ).checked,
    ).toBe(true);
    expect(screen.queryByRole("table")).toBeNull();
  });
  it("replaces the URL with only allowlisted directory state", () => {
    window.history.replaceState(
      {},
      "",
      "/providers?policyUrl=https%3A%2F%2Fprivate.example&token=secret",
    );
    render(<ProviderDirectory status={[]} resources={null} />);

    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "OpenAI" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "Data source" }), {
      target: { value: "gateway" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Models/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Models/ }));
    fireEvent.click(screen.getByRole("button", { name: "List" }));

    expect(window.location.search).toBe(
      "?direction=asc&q=OpenAI&source=gateway&sort=models&view=list",
    );
    expect(window.location.search).not.toContain("policyUrl");
    expect(window.location.search).not.toContain("token");
  });
  it("normalizes invalid provider directory search values", () => {
    expect(
      parseProviderDirectorySearch({
        capability: "admin",
        direction: "sideways",
        q: "x".repeat(140),
        source: "private",
        sort: "cost",
        view: "cards",
      }),
    ).toEqual({
      capability: undefined,
      direction: undefined,
      q: "x".repeat(120),
      source: undefined,
      sort: undefined,
      view: undefined,
    });
  });
  it("clears query and capability without retaining stale or private parameters", () => {
    window.history.replaceState(
      {},
      "",
      "/providers?q=OpenAI&capability=byok&source=gateway&view=list&sort=models&direction=asc&token=secret",
    );
    render(
      <ProviderDirectory
        initialCapability="byok"
        initialDirection="asc"
        initialQuery="OpenAI"
        initialSort="models"
        initialSource="gateway"
        initialView="list"
        status={[]}
        resources={null}
      />,
    );

    fireEvent.click(
      screen.getAllByRole("button", { name: "Clear filters" })[0],
    );

    expect(window.location.search).toBe(
      "?direction=asc&source=gateway&sort=models&view=list",
    );
    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("");
    expect(screen.queryByText("Clear filters")).toBeNull();
  });
  it("opens and dismisses the mobile filter drawer accessibly", () => {
    render(<ProviderDirectory status={[]} resources={null} />);
    const trigger = screen.getByRole("button", { name: "Filters" });
    const filters = screen.getByRole("complementary", { name: "Filters" });
    expect(trigger.getAttribute("aria-controls")).toBe(filters.id);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const close = screen.getByRole("button", { name: "Close filters" });
    expect(document.activeElement).toBe(close);

    const focusable = Array.from(
      filters.querySelectorAll<HTMLElement>(
        'summary, input:not(:disabled), button:not(:disabled), select:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => !element.closest("details:not([open])"));
    const last = focusable.at(-1)!;
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(close);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    const backdrop = document.querySelector(
      '[data-provider-filter-backdrop="true"]',
    );
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop!);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);
    expect(
      screen
        .getAllByRole("button")
        .every((button) => button.getAttribute("type") === "button"),
    ).toBe(true);
  });
  it("keeps active filter count visible when the mobile drawer closes and clears it on reset", () => {
    render(<ProviderDirectory status={[]} resources={null} />);
    const trigger = screen.getByRole("button", { name: "Filters" });

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("checkbox", { name: /Does not train/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Zero retention/ }));
    expect(screen.getByLabelText("Filters: 2").textContent).toBe("2");

    fireEvent.click(screen.getByRole("button", { name: "Close filters" }));
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByLabelText("Filters: 2")).toBeTruthy();

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.queryByLabelText("Filters: 2")).toBeNull();
    expect(screen.queryByText("Clear filters")).toBeNull();
  });
  it("compares selected providers, prevents duplicates and updates shareable query", () => {
    render(<ProviderComparison status={[]} />);
    const comparisonRegion = screen.getByRole("region", {
      name: "Compare providers",
    });
    expect(comparisonRegion.getAttribute("tabindex")).toBe("0");
    expect(
      within(comparisonRegion).getByRole("table", {
        name: "Compare providers",
      }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Add first provider to compare" }),
    );
    const picker = screen.getByRole("dialog");
    fireEvent.change(within(picker).getByRole("searchbox"), {
      target: { value: "OpenAI" },
    });
    fireEvent.click(within(picker).getByRole("button", { name: /^OpenAI / }));
    fireEvent.click(
      screen.getByRole("button", { name: "Add second provider to compare" }),
    );
    expect(
      within(screen.getByRole("dialog"))
        .getByRole("button", { name: /^OpenAI / })
        .hasAttribute("disabled"),
    ).toBe(true);
    fireEvent.change(
      within(screen.getByRole("dialog")).getByRole("searchbox"),
      { target: { value: "Tencent" } },
    );
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /^Tencent Cloud /,
      }),
    );
    expect(
      screen.getByRole("heading", {
        name: "OpenAI vs Tencent Cloud: provider comparison",
      }),
    ).toBeTruthy();
    expect(window.location.search).toContain("providers=openai%2Ctencent");
    fireEvent.click(screen.getByRole("switch"));
    expect(document.querySelectorAll("td.is-best").length).toBeGreaterThan(0);
    fireEvent.click(
      screen.getByRole("button", { name: "Remove Tencent Cloud" }),
    );
    expect(
      screen.getByRole("heading", { name: "Compare providers" }),
    ).toBeTruthy();
  });
  it("shows an empty comparison picker state and restores candidates when search clears", () => {
    render(<ProviderComparison status={[]} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Add first provider to compare" }),
    );
    const picker = screen.getByRole("dialog");
    const search = within(picker).getByRole("searchbox");

    fireEvent.change(search, {
      target: { value: "provider-that-does-not-exist" },
    });
    expect(within(picker).getByRole("status").textContent).toBe(
      "No providers match your filters.",
    );
    expect(
      within(picker).queryByRole("button", { name: /^OpenAI / }),
    ).toBeNull();

    fireEvent.change(search, { target: { value: "" } });
    expect(within(picker).queryByRole("status")).toBeNull();
    expect(
      within(picker).getByRole("button", { name: /^OpenAI / }),
    ).toBeTruthy();
  });

  it("navigates enabled comparison candidates with arrow and boundary keys", () => {
    render(<ProviderComparison initialSelected={["openai"]} status={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Change provider" }));
    const picker = screen.getByRole("dialog");
    const search = within(picker).getByRole("searchbox");
    const options = Array.from(
      picker.querySelectorAll<HTMLButtonElement>(
        '[data-provider-picker-option="true"]:not(:disabled)',
      ),
    );
    expect(options.length).toBeGreaterThan(2);

    fireEvent.keyDown(search, { key: "ArrowDown" });
    expect(document.activeElement).toBe(options[0]);

    fireEvent.keyDown(options[0], { key: "End" });
    expect(document.activeElement).toBe(options.at(-1));

    fireEvent.keyDown(options.at(-1)!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(options[0]);

    fireEvent.keyDown(options[0], { key: "ArrowUp" });
    expect(document.activeElement).toBe(options.at(-1));

    search.focus();
    fireEvent.keyDown(search, { key: "ArrowUp" });
    expect(document.activeElement).toBe(options.at(-1));
  });
});

// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RankingsReference } from "./RankingsReference";
import type { ChartPoint } from "./rankings-data";
vi.mock("#/lib/i18n", () => ({ useI18n: () => ({ locale: "en" }) }));
vi.mock("./RankingsChart", () => ({
  RankingsChart: ({
    points,
    label,
    empty,
  }: {
    points: ChartPoint[];
    label: string;
    empty: string;
  }) => (
    <div role="img" aria-label={label}>
      {points.length ? `${points.length} chart points` : empty}
    </div>
  ),
}));
beforeEach(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const data = {
  rankings: [],
  modelWeekly: { weekLabels: [], models: [] },
  modelTrend: [],
};
describe("Rankings source and navigation", () => {
  it("offers local developer resources and the authenticated export page", () => {
    render(<RankingsReference {...data} initialSource="gateway" />);
    expect(
      screen
        .getByRole("link", { name: "Export usage dataset" })
        .getAttribute("href"),
    ).toBe("/datasets#rankings-daily");
    const resources = screen.getByRole("navigation", {
      name: "Developer resources",
    });
    for (const path of [
      "/playground",
      "/examples",
      "/pricing",
      "/api-reference",
      "/openapi.json",
      "/openapi.yaml",
    ]) {
      expect(resources.querySelector(`a[href="${path}"]`)).toBeTruthy();
    }
  });
  it("keeps public rankings separate from empty local gateway traffic", () => {
    render(<RankingsReference {...data} />);
    expect(screen.getAllByText("GPT-5.6 Luna").length).toBeGreaterThan(0);
    fireEvent.change(
      screen.getByRole("combobox", { name: "Rankings source" }),
      { target: { value: "gateway" } },
    );
    expect(screen.queryAllByText("GPT-5.6 Luna")).toHaveLength(0);
    expect(screen.getByText("Local gateway usage")).toBeTruthy();
    expect(
      screen.getAllByText("No usage data for this selection yet.").length,
    ).toBeGreaterThan(0);
  });
  it("changes modality, section navigation and period using real leaderboard data", () => {
    const onSelectionChange = vi.fn();
    render(
      <RankingsReference {...data} onSelectionChange={onSelectionChange} />,
    );
    fireEvent.click(
      within(
        screen.getByRole("navigation", { name: "Ranking modality" }),
      ).getByRole("button", { name: "Image Output" }),
    );
    expect(onSelectionChange).toHaveBeenCalledWith("image", "openrouter");
    expect(
      screen
        .getByRole("link", { name: "View all image output models" })
        .getAttribute("href"),
    ).toBe("https://openrouter.ai/models?output_modalities=image");
    expect(
      screen.getByRole("heading", { name: "Image Output Model Rankings" }),
    ).toBeTruthy();
    const nav = screen.getByRole("navigation", { name: "Rankings sections" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((a) => a.textContent),
    ).toEqual(["Top Models", "Leaderboard", "Market Share", "Benchmarks"]);
    expect(screen.queryByRole("group", { name: "Chart scale" })).toBeNull();
    const before = within(document.getElementById("leaderboard")!)
      .getAllByRole("listitem")
      .map((li) => li.textContent)
      .join("");
    fireEvent.change(screen.getByRole("combobox", { name: "Ranking period" }), {
      target: { value: "month" },
    });
    expect(
      within(document.getElementById("leaderboard")!)
        .getAllByRole("listitem")
        .map((li) => li.textContent)
        .join(""),
    ).not.toBe(before);
  });
  it("filters rankings and resets correctly when source changes", () => {
    render(<RankingsReference {...data} />);
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search ranked models" }),
      { target: { value: "not-a-real-model" } },
    );
    expect(
      screen.getByText("No usage data for this selection yet."),
    ).toBeTruthy();
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search ranked models" }),
      { target: { value: "GPT-5.6 Luna" } },
    );
    expect(
      within(document.getElementById("leaderboard")!)
        .getAllByRole("listitem")
        .every((item) => item.textContent?.includes("GPT-5.6 Luna")),
    ).toBe(true);
  });
  it("restores shareable leaderboard filters and reports URL state changes", () => {
    const onFiltersChange = vi.fn();
    render(
      <RankingsReference
        {...data}
        initialFilter="Luna"
        initialMetric="requests"
        initialOpenness="closed"
        initialPeriod="month"
        onFiltersChange={onFiltersChange}
      />,
    );

    expect(
      (
        screen.getByRole("searchbox", {
          name: "Search ranked models",
        }) as HTMLInputElement
      ).value,
    ).toBe("Luna");
    expect(
      (
        screen.getByRole("combobox", {
          name: "Model openness",
        }) as HTMLSelectElement
      ).value,
    ).toBe("closed");
    expect(
      (
        screen.getByRole("combobox", {
          name: "Ranking metric",
        }) as HTMLSelectElement
      ).value,
    ).toBe("requests");
    expect(
      (
        screen.getByRole("combobox", {
          name: "Ranking period",
        }) as HTMLSelectElement
      ).value,
    ).toBe("month");

    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search ranked models" }),
      {
        target: { value: "Claude" },
      },
    );
    fireEvent.change(screen.getByRole("combobox", { name: "Ranking period" }), {
      target: { value: "day" },
    });

    expect(onFiltersChange).toHaveBeenNthCalledWith(1, { filter: "Claude" });
    expect(onFiltersChange).toHaveBeenNthCalledWith(2, { period: "day" });
  });
});

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BenchmarkScatter, SessionCostChart } from "./RankingsComparisons";
vi.mock("#/lib/i18n", () => ({ useI18n: () => ({ locale: "en" }) }));
afterEach(cleanup);
describe("Ranking comparison chart controls", () => {
  it("shows all four measured session lengths together without inventing absent buckets", () => {
    const { container } = render(
      <SessionCostChart
        models={[
          {
            model: "test/model",
            points: [
              { bucket: "single", medianUsd: 0.001 },
              { bucket: "short", medianUsd: 0.02 },
              { bucket: "core", medianUsd: 0.3 },
              { bucket: "long", medianUsd: 2 },
            ],
          },
          {
            model: "test/partial",
            points: [{ bucket: "core", medianUsd: 0.7 }],
          },
        ]}
      />,
    );
    expect(container.querySelectorAll("circle")).toHaveLength(5);
    expect(
      screen.getByRole("img", {
        name: "Median session cost by session length",
      }),
    ).toBeTruthy();
    expect(screen.getByText("$0.700")).toBeTruthy();
  });
  it("plots the Pareto frontier only when requested and pins at most five extra models", () => {
    const points = Array.from({ length: 28 }, (_, i) => ({
      id: `test/${i}`,
      label: `Model ${i}`,
      score: 30 - i,
      price: i + 1,
      requestCost: 2 * (i + 1),
    }));
    const { container } = render(<BenchmarkScatter points={points} />);
    expect(container.querySelector("polyline")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Show Pareto" }));
    expect(container.querySelector("polyline")).toBeTruthy();
    const picker = screen.getByRole("combobox", { name: "Find a model" });
    for (let i = 20; i < 25; i++)
      fireEvent.change(picker, { target: { value: `test/${i}` } });
    expect(container.querySelectorAll("circle")).toHaveLength(25);
    expect((picker as HTMLSelectElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Model 20 ×" }));
    expect((picker as HTMLSelectElement).disabled).toBe(false);
    expect(container.querySelectorAll("circle")).toHaveLength(24);
  });
});

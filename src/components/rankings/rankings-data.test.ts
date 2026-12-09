import { describe, expect, it } from "vitest";
import {
  aggregateAuthors,
  chartSegmentHeight,
  rankingSnapshot,
  modalities,
  formatRankingUsd,
} from "./rankings-data";
describe("Rankings data integrity", () => {
  it("preserves tiny nonzero dollar amounts and exact logarithmic tick values", () => {
    expect(formatRankingUsd(0)).toBe("$0");
    expect(formatRankingUsd(0.00004)).toBe("$0.0000400");
    expect(formatRankingUsd(0.0000001, true)).toBe("$0.0000001");
    expect(formatRankingUsd(0.000001, true)).toBe("$0.000001");
    expect(formatRankingUsd(0.01, true)).toBe("$0.01");
    expect(formatRankingUsd(1e-14)).not.toMatch(/^\$0(?:\.0+)?$/);
  });
  it("scales the stack total logarithmically while preserving each model share", () => {
    const a = chartSegmentHeight(90, 100, 1000, "log");
    const b = chartSegmentHeight(10, 100, 1000, "log");
    expect(a / b).toBeCloseTo(9);
    expect(a + b).toBeCloseTo(Math.log10(101) / Math.log10(1001));
    expect(chartSegmentHeight(0, 0, 0, "percentage")).toBe(0);
    expect(chartSegmentHeight(20, 100, 200, "percentage")).toBe(0.2);
  });
  it("groups authors without losing measured volume or mixing weeks", () => {
    expect(
      aggregateAuthors([
        { x: "2026-09-01", ys: { "a/one": 20, "a/two": 30, "b/one": 5 } },
        { x: "2026-09-08", ys: { "a/one": 7 } },
      ]),
    ).toEqual([
      { x: "2026-09-01", ys: { a: 50, b: 5 } },
      { x: "2026-09-08", ys: { a: 7 } },
    ]);
  });
  it("has attributed nonnegative public data and real period rows for every modality", () => {
    expect(rankingSnapshot.source).toBe("https://openrouter.ai/rankings");
    expect(rankingSnapshot.license).toContain("by/4.0");
    for (const modality of modalities) {
      const points =
        rankingSnapshot.charts[modality === "text" ? "chart" : modality];
      expect(points.length).toBeGreaterThan(0);
      expect(
        points.every((p) =>
          Object.values(p.ys).every((v) => Number.isFinite(v) && v >= 0),
        ),
      ).toBe(true);
      for (const period of ["day", "week", "month"]) {
        const rows =
          rankingSnapshot.leaderboards[
            modality === "text" ? period : `${modality}-${period}`
          ];
        expect(rows.length).toBeGreaterThan(0);
        expect(new Set(rows.map((r) => r.model_permaslug)).size).toBe(
          rows.length,
        );
      }
    }
  });
});

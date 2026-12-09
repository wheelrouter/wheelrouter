// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BenchmarksDirectory } from "./BenchmarksDirectory";
import {
  benchmarkSnapshot,
  parseBenchmarkCategory,
  wantsBenchmarkPage,
  type BenchmarkCategory,
} from "./benchmarks-data";
vi.mock("#/lib/i18n", () => ({ useI18n: () => ({ locale: "en" }) }));
afterEach(cleanup);
function Directory() {
  const [category, setCategory] = useState<BenchmarkCategory>("all");
  return (
    <BenchmarksDirectory category={category} onCategoryChange={setCategory} />
  );
}
describe("benchmark directory", () => {
  it("filters actual rows by category, with keyboard tab selection", () => {
    render(<Directory />);
    expect(screen.getByRole("link", { name: /τ²-Bench Airline/ })).toBeTruthy();
    const media = screen.getByRole("tab", { name: "Media" });
    fireEvent.click(media);
    expect(screen.queryByRole("link", { name: /τ²-Bench Airline/ })).toBeNull();
    expect(
      screen
        .getByRole("link", { name: /Image prompts built to fail/ })
        .getAttribute("href"),
    ).toBe("https://openrouter.ai/benchmarks/media/images");
    fireEvent.keyDown(media, { key: "End" });
    expect(
      screen.getByRole("tab", { name: "Search" }).getAttribute("aria-selected"),
    ).toBe("true");
    expect(document.activeElement).toBe(
      screen.getByRole("tab", { name: "Search" }),
    );
    expect(screen.getByRole("link", { name: /BrowseComp/ })).toBeTruthy();
    expect(
      screen.queryByRole("link", { name: /Image prompts built to fail/ }),
    ).toBeNull();
  });
  it("retains authentic source attribution and does not invent quality scores for media", () => {
    render(<Directory />);
    expect(
      screen
        .getByRole("link", { name: "OpenRouter public benchmark snapshot" })
        .getAttribute("href"),
    ).toBe(benchmarkSnapshot.source);
    for (const row of benchmarkSnapshot.rows) {
      expect(row.href).toMatch(/^https:\/\/openrouter\.ai\/benchmarks\//);
      expect(row.modelCount).toBeGreaterThan(0);
      if (row.category === "media") {
        expect(row.quality).toBeNull();
        expect(row.samples.length).toBeGreaterThan(0);
      } else expect(row.quality?.value).toMatch(/%$/);
    }
  });
  it("reserves HTML navigation for browsers while preserving every previous API request form", () => {
    expect(
      wantsBenchmarkPage(
        new Request("http://localhost/benchmarks", {
          headers: { accept: "text/html,application/xhtml+xml" },
        }),
      ),
    ).toBe(true);
    for (const request of [
      new Request("http://localhost/benchmarks"),
      new Request("http://localhost/benchmarks", {
        headers: { accept: "*/*" },
      }),
      new Request("http://localhost/benchmarks", {
        headers: { accept: "application/json" },
      }),
      new Request("http://localhost/benchmarks?format=json", {
        headers: { accept: "text/html" },
      }),
      new Request("http://localhost/benchmarks", {
        headers: { accept: "text/html", authorization: "Bearer test-token" },
      }),
    ])
      expect(wantsBenchmarkPage(request)).toBe(false);
    expect(parseBenchmarkCategory("untrusted category")).toBe("all");
  });
});

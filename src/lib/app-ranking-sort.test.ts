import { describe, expect, it } from "vitest";

import {
  appRankingKey,
  matchesAppRankingQuery,
  matchesAppRankingUrl,
  normalizeAppRankingUrl,
  sortAppRankingRows,
  type AppRankingSortableRow,
} from "#/lib/app-ranking-sort";

function app(
  appName: string,
  totalTokens: bigint,
  appUrl = `https://${appName.toLowerCase()}.example`,
): AppRankingSortableRow {
  return { appId: null, appName, appUrl, totalTokens };
}

describe("app ranking sort", () => {
  it("keeps popular rankings ordered by current tokens", () => {
    expect(
      sortAppRankingRows([app("Alpha", 10n), app("Beta", 30n)], "popular"),
    ).toMatchObject([{ appName: "Beta" }, { appName: "Alpha" }]);
  });

  it("orders trending apps by growth over the previous three windows", () => {
    const alpha = app("Alpha", 100n);
    const beta = app("Beta", 80n);
    const previous = new Map([
      [appRankingKey(alpha), 270n],
      [appRankingKey(beta), 120n],
    ]);

    expect(
      sortAppRankingRows([alpha, beta], "trending", previous),
    ).toMatchObject([{ appName: "Beta" }, { appName: "Alpha" }]);
  });

  it("removes apps without positive growth", () => {
    const declining = app("Declining", 50n);
    const previous = new Map([[appRankingKey(declining), 150n]]);

    expect(sortAppRankingRows([declining], "trending", previous)).toEqual([]);
  });

  it("matches app ranking queries across name, URL, and categories", () => {
    const row = {
      appCategories: ["Coding", "IDE Extension"],
      appName: "Example Studio",
      appUrl: "https://studio.example/apps",
    };

    expect(matchesAppRankingQuery(row, "example studio")).toBe(true);
    expect(matchesAppRankingQuery(row, "STUDIO.EXAMPLE")).toBe(true);
    expect(matchesAppRankingQuery(row, "ide extension")).toBe(true);
    expect(matchesAppRankingQuery(row, "unrelated")).toBe(false);
    expect(matchesAppRankingQuery(row, "studio https")).toBe(false);
  });

  it("matches scoped app URLs without matching sibling paths", () => {
    const row = { appUrl: "https://EXAMPLE.com/app" };

    expect(matchesAppRankingUrl(row, "https://example.com/app#section")).toBe(
      true,
    );
    expect(
      matchesAppRankingUrl(
        row,
        "https://example.com/app?token=secret#section",
      ),
    ).toBe(true);
    expect(matchesAppRankingUrl(row, "https://example.com/app/child")).toBe(
      false,
    );
    expect(matchesAppRankingUrl(row, "https://example.com/application")).toBe(
      false,
    );
    expect(normalizeAppRankingUrl("https://example.com/")).toBe(
      "https://example.com",
    );
    expect(
      normalizeAppRankingUrl("https://alice:secret@example.com/app"),
    ).toBeNull();
  });
});

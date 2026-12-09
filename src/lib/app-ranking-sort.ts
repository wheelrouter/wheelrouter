export type AppRankingSortableRow = {
  appId: string | null;
  appName: string;
  appUrl: string;
  totalTokens: bigint;
};

export type AppRankingSearchableRow = {
  appCategories: Array<string>;
  appName: string;
  appUrl: string;
};

export function appRankingKey(row: AppRankingSortableRow) {
  return row.appUrl || row.appId || row.appName;
}

export function matchesAppRankingQuery(
  row: AppRankingSearchableRow,
  query: string | null,
) {
  const normalizedQuery = query?.trim().toLowerCase() ?? "";

  return (
    normalizedQuery.length === 0 ||
    [row.appName, row.appUrl, ...row.appCategories].some((field) =>
      field.toLowerCase().includes(normalizedQuery),
    )
  );
}

export function matchesAppRankingUrl(
  row: Pick<AppRankingSearchableRow, "appUrl">,
  appUrl: string | null,
) {
  if (!appUrl) return true;

  const expected = normalizeAppRankingUrl(appUrl);
  return expected !== null && normalizeAppRankingUrl(row.appUrl) === expected;
}

export function normalizeAppRankingUrl(value: string) {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;

    return `${url.origin}${url.pathname === "/" ? "" : url.pathname}`;
  } catch {
    return null;
  }
}

export function sortAppRankingRows<Row extends AppRankingSortableRow>(
  rows: Array<Row>,
  sort: "popular" | "trending",
  previousThreeWindowTokens = new Map<string, bigint>(),
) {
  if (sort === "popular") {
    return [...rows].sort(comparePopularRows);
  }

  return rows
    .map((row) => ({
      row,
      trendScore3x:
        row.totalTokens * 3n -
        (previousThreeWindowTokens.get(appRankingKey(row)) ?? 0n),
    }))
    .filter((entry) => entry.trendScore3x > 0n)
    .sort(
      (left, right) =>
        compareBigIntDescending(left.trendScore3x, right.trendScore3x) ||
        left.row.appName.localeCompare(right.row.appName),
    )
    .map((entry) => entry.row);
}

function comparePopularRows(
  left: AppRankingSortableRow,
  right: AppRankingSortableRow,
) {
  return (
    compareBigIntDescending(left.totalTokens, right.totalTokens) ||
    left.appName.localeCompare(right.appName)
  );
}

function compareBigIntDescending(left: bigint, right: bigint) {
  if (left === right) return 0;
  return left > right ? -1 : 1;
}

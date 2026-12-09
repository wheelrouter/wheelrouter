import snapshotJson from "./openrouter-rankings.snapshot.json";
export type ChartPoint = { x: string; ys: Record<string, number> };
export type PublicRanking = {
  model_permaslug: string;
  total_prompt_tokens: number;
  total_completion_tokens: number;
  count: number;
  change: number | null;
};
export type RankingSnapshot = {
  benchmarkPrices: Record<string, number>;
  benchmarkRequestCosts: Record<string, number>;
  modelOpenness: Record<string, "open" | "closed">;
  options: { languages: string[]; programming: string[]; context: string[] };
  source: string;
  license: string;
  fetchedAt: string;
  through: string;
  charts: Record<string, ChartPoint[]>;
  leaderboards: Record<string, PublicRanking[]>;
  modelLinks: Record<
    string,
    { shortName: string; author: string; href: string }
  >;
  tasks: Record<
    string,
    {
      macroCategories: Array<{
        key: string;
        label: string;
        spendShare: number;
      }>;
      tasks: Array<{
        tag: string;
        macroCategory: string;
        spendShareOfTotal: number;
        models: Array<{ model: string; share: number }>;
      }>;
    }
  >;
  cost: {
    harnesses: Array<{
      label: string;
      models: Array<{
        model: string;
        points: Array<{ bucket: string; medianUsd: number }>;
      }>;
    }>;
  };
  performance: Array<{
    id: string;
    name: string;
    p50_latency: number;
    p50_throughput: number;
    best_throughput_price: number;
    best_latency_price: number;
    best_throughput_provider: string;
    best_latency_provider: string;
  }>;
  benchmarks: Array<{ permaslug: string; aa_name: string; score: number }>;
};
export const rankingSnapshot = snapshotJson as unknown as RankingSnapshot;
export const modalities = [
  "text",
  "image",
  "embeddings",
  "rerank",
  "video",
  "speech",
  "transcription",
  "batch",
] as const;
export type RankingModality = (typeof modalities)[number];
export function compactNumber(value: number) {
  for (const [unit, size] of [
    ["T", 1e12],
    ["B", 1e9],
    ["M", 1e6],
    ["K", 1e3],
  ] as const) {
    if (value >= size) return `${Number((value / size).toFixed(2))}${unit}`;
  }
  return Number(value.toFixed(2)).toLocaleString("en-US");
}
export function modelLabel(id: string) {
  return (
    rankingSnapshot.modelLinks[id]?.shortName ??
    (id
      .split("/")
      .slice(1)
      .join("/")
      .replace(/-\d{8}(?=:|$)/, "")
      .replace(/-/g, " ") ||
      id)
  );
}
export function aggregateAuthors(points: ChartPoint[]): ChartPoint[] {
  return points.map((point) => {
    const ys: Record<string, number> = {};
    for (const [id, value] of Object.entries(point.ys)) {
      const author = id.includes("/") ? id.split("/")[0] : id;
      ys[author] = (ys[author] ?? 0) + value;
    }
    return { x: point.x, ys };
  });
}
export function chartSegmentHeight(
  value: number,
  total: number,
  max: number,
  scale: "linear" | "log" | "percentage",
) {
  if (total <= 0 || max <= 0) return 0;
  if (scale === "percentage") return value / total;
  if (scale === "log")
    return ((Math.log10(total + 1) / Math.log10(max + 1)) * value) / total;
  return value / max;
}

/** Keep tiny paid amounts distinct from genuinely zero-cost observations. */
export function formatRankingUsd(value: number, exactTick = false) {
  if (!Number.isFinite(value) || value < 0) return "—";
  if (value === 0) return "$0";
  if (value >= 1)
    return `$${exactTick ? value.toLocaleString("en-US") : value.toFixed(2)}`;
  const digits = exactTick
    ? Math.max(0, Math.round(-Math.log10(value)))
    : Math.max(2, Math.ceil(-Math.log10(value)) + 2);
  if (digits > 10) return `$${value.toExponential(exactTick ? 0 : 1)}`;
  return `$${value.toFixed(digits)}`;
}

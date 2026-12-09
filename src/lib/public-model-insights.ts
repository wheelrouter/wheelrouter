export type PublicModelInsightWindow = {
  startDate: string;
  endDate: string;
  completed: true;
};

export type PublicModelActivityPoint = {
  date: string;
  requests: number;
  tokens: number;
};

export type PublicModelActivity = {
  requests: number;
  successes: number;
  errors: number;
  totalTokens: number;
  avgLatencyMs: number | null;
  daily: Array<PublicModelActivityPoint>;
};

export type PublicModelEffectivePricing = {
  status: "available" | "no_usage" | "cost_unavailable" | "unavailable";
  observedCostPerMillionTotalTokensUsd: number | null;
};

export type PublicModelRanking = {
  rank: number | null;
  rankedModelCount: number;
  trend7dPercent: number | null;
};

export type PublicModelApp = {
  id: string;
  name: string;
  url: string;
  categories: Array<string>;
  requests: number;
  totalTokens: number;
};

export type PublicModelInsights = {
  status: "available" | "unavailable";
  modelId: string;
  window: PublicModelInsightWindow;
  activity: PublicModelActivity;
  effectivePricing: PublicModelEffectivePricing;
  ranking: PublicModelRanking;
  apps: Array<PublicModelApp>;
};

export function isSafePublicAppUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

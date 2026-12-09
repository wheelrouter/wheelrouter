export const PROVIDER_DEGRADED_ERROR_RATE = 0.2;
export const PROVIDER_SLOW_LATENCY_MS = 15_000;

export type ProviderHealthStatus = "degraded" | "healthy" | "ready" | "slow";

export function classifyProviderHealth(input: {
  avgLatencyMs: number | null;
  errorRate: number;
  requests: number;
}): ProviderHealthStatus {
  if (input.requests === 0) {
    return "ready";
  }

  if (input.errorRate >= PROVIDER_DEGRADED_ERROR_RATE) {
    return "degraded";
  }

  if (
    input.avgLatencyMs !== null &&
    input.avgLatencyMs >= PROVIDER_SLOW_LATENCY_MS
  ) {
    return "slow";
  }

  return "healthy";
}

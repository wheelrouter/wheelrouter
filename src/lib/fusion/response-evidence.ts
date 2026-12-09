export type FusionMeasuredUsage = {
  completionTokens: number | null;
  costMicroUsd: number | null;
  isByok: boolean;
  promptTokens: number | null;
  totalTokens: number | null;
};

export type FusionResponseEvidence = {
  cacheSourceId: string | null;
  generationId: string | null;
  model: string | null;
  provider: string | null;
  providerRequestId: string | null;
  providerResponseId: string | null;
  statusCode: number | null;
  upstreamModel: string | null;
  usage: FusionMeasuredUsage | null;
};

export function readFusionResponseEvidence(
  response: Response,
  value?: unknown,
): FusionResponseEvidence {
  const body = readRecord(value);
  const usage = readFusionMeasuredUsage(body?.usage);
  const byokHeader = response.headers.get("x-gateway-byok");

  return {
    cacheSourceId: readHeader(
      response.headers,
      "x-gateway-response-cache-source-id",
    ),
    generationId:
      readHeader(response.headers, "x-generation-id") ?? readString(body?.id),
    model: readString(body?.model),
    provider: readHeader(response.headers, "x-gateway-provider"),
    providerRequestId:
      readHeader(response.headers, "x-request-id") ??
      readHeader(response.headers, "request-id") ??
      readHeader(response.headers, "anthropic-request-id"),
    providerResponseId: readString(body?.provider_response_id),
    statusCode: response.status,
    upstreamModel:
      readString(body?.upstream_model) ??
      readHeader(response.headers, "x-gateway-upstream-model"),
    usage: usage
      ? {
          ...usage,
          isByok:
            byokHeader === "true" || (byokHeader === null && usage.isByok),
        }
      : null,
  };
}

export function readFusionMeasuredUsage(
  value: unknown,
): FusionMeasuredUsage | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const usage = value as Record<string, unknown>;
  const result = {
    completionTokens: readNonNegativeNumber(usage.completion_tokens),
    costMicroUsd: readNonNegativeNumber(usage.cost_micro_usd),
    isByok: usage.is_byok === true,
    promptTokens: readNonNegativeNumber(usage.prompt_tokens),
    totalTokens: readNonNegativeNumber(usage.total_tokens),
  };

  return Object.values(result).some((item) => typeof item === "number")
    ? result
    : null;
}

export function sumFusionMeasuredCostMicroUsd(
  evidence: Array<FusionResponseEvidence | null>,
) {
  return evidence.reduce(
    (total, item) => total + (item?.usage?.costMicroUsd ?? 0),
    0,
  );
}

function readNonNegativeNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

function readHeader(headers: Headers, name: string) {
  return readString(headers.get(name));
}

function readRecord(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

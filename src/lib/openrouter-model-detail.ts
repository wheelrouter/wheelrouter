export type OpenRouterAliasFact = {
  kind: "alias";
  id: string;
  target: { id: string; name: string } | null;
  source: string;
};

export type OpenRouterDetailFailureCode =
  | "not_found"
  | "rate_limited"
  | "upstream_error"
  | "invalid_json"
  | "invalid_schema"
  | "transport_error"
  | "timeout";
export type OpenRouterEndpointFact = {
  state: "available" | "empty" | "unavailable" | "not_applicable";
  reason: OpenRouterDetailFailureCode | "alias" | null;
  upstreamStatus: number | null;
};

export function isOpenRouterAliasId(id: string) {
  return id.startsWith("~") && id.includes("/");
}

export function readOpenRouterAliasFact(
  id: string,
  model: unknown,
): OpenRouterAliasFact | null {
  const data = readRecord(model);
  const target = readRecord(data.alias_target);
  const targetId =
    typeof target.slug === "string" &&
    /^[a-zA-Z0-9._~-]+\/[a-zA-Z0-9._:~-]+$/.test(target.slug)
      ? target.slug
      : null;
  const name =
    typeof target.name === "string" && target.name.trim()
      ? target.name.trim()
      : null;
  if (!isOpenRouterAliasId(id) && (!targetId || !name)) return null;
  return {
    kind: "alias",
    id,
    target: targetId && name ? { id: targetId, name } : null,
    source: `https://openrouter.ai/api/v1/model/${id.split("/").map(encodeURIComponent).join("/")}`,
  };
}

function readRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Read only the documented status fields; never surface arbitrary upstream errors. */
export function readOpenRouterEndpointFact(
  value: unknown,
): OpenRouterEndpointFact | null {
  const data = readRecord(value);
  const status = data.upstreamStatus;
  if (
    status !== null &&
    (typeof status !== "number" ||
      !Number.isInteger(status) ||
      status < 100 ||
      status > 599)
  )
    return null;
  if (
    data.state === "not_applicable" &&
    (data.reason === null || data.reason === "alias") &&
    status === null
  ) {
    return {
      state: "not_applicable",
      reason: data.reason,
      upstreamStatus: null,
    };
  }
  if (
    (data.state === "available" || data.state === "empty") &&
    data.reason === null &&
    typeof status === "number" &&
    status >= 200 &&
    status < 300
  ) {
    return { state: data.state, reason: null, upstreamStatus: status };
  }
  const failure = detailFailureCode(data.reason);
  if (data.state === "unavailable" && failure)
    return {
      state: "unavailable",
      reason: failure,
      upstreamStatus: status,
    };
  return null;
}

function detailFailureCode(value: unknown): OpenRouterDetailFailureCode | null {
  switch (value) {
    case "not_found":
    case "rate_limited":
    case "upstream_error":
    case "invalid_json":
    case "invalid_schema":
    case "transport_error":
    case "timeout":
      return value;
    default:
      return null;
  }
}

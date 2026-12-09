export type PlaygroundRoutingDebug = {
  openrouter_metadata: unknown | null;
  response_headers: Record<string, string | null>;
};

export type PlaygroundFailureRouteAttempt = {
  byok: boolean | null;
  model: string;
  provider: string;
  reason: string | null;
  status: number;
};

export type PlaygroundFailureFilteredRoute = {
  model: string;
  provider: string;
  reasons: Array<string>;
};

export type PlaygroundFailureRouteDiagnostics = {
  attempts: Array<PlaygroundFailureRouteAttempt> | null;
  fallback_used: boolean | null;
  filtered_routes: Array<PlaygroundFailureFilteredRoute> | null;
  final_upstream_status: number | null;
  is_byok: boolean | null;
  metadata_available: boolean;
  provider: string | null;
  provider_attempts: number | null;
  route_summary: string | null;
  route_trace: string | null;
  upstream_model: string | null;
};

export function buildPlaygroundFailureRouteDiagnostics(
  debug: PlaygroundRoutingDebug,
): PlaygroundFailureRouteDiagnostics {
  const headers = debug.response_headers;

  return {
    attempts: readRouteAttempts(headers["x-gateway-route-attempts"]),
    fallback_used: readBoolean(headers["x-gateway-fallback-used"]),
    filtered_routes: readFilteredRoutes(headers["x-gateway-filtered-routes"]),
    final_upstream_status: readInteger(headers["x-upstream-status"]),
    is_byok: readBoolean(headers["x-gateway-byok"]),
    metadata_available: debug.openrouter_metadata !== null,
    provider: readString(headers["x-gateway-provider"]),
    provider_attempts: readInteger(headers["x-provider-attempts"]),
    route_summary: readString(headers["x-gateway-route-summary"]),
    route_trace: readString(headers["x-gateway-route-trace"]),
    upstream_model: readString(headers["x-gateway-upstream-model"]),
  };
}

export function buildPlaygroundFailureUsageHref(generationId: string | null) {
  if (!generationId) {
    return "/dashboard#usage";
  }

  const params = new URLSearchParams({
    generation: generationId,
    receipt_source: "playground_failure_recovery",
  });

  return `/dashboard?${params.toString()}#usage`;
}

const playgroundFailureIdentifierAllowlist = new Set([
  "api_error",
  "authentication_error",
  "billing_error",
  "context_length_exceeded",
  "insufficient_credit",
  "insufficient_credits",
  "insufficient_quota",
  "invalid_body",
  "invalid_json",
  "invalid_request_error",
  "model_not_allowed",
  "model_not_found",
  "permission_error",
  "provider_not_configured",
  "provider_quota",
  "quota_exceeded",
  "rate_limit_error",
  "rate_limit_exceeded",
  "rate_limited",
  "server_error",
  "service_unavailable",
  "timeout",
  "upstream_error",
]);

export function normalizePlaygroundFailureIdentifier(value: string | null) {
  const normalized = value?.trim().toLowerCase() ?? "";
  return playgroundFailureIdentifierAllowlist.has(normalized)
    ? normalized
    : "unknown";
}

export function normalizePlaygroundRetryAfter(value: string | null) {
  const normalized = value?.trim() ?? "";
  return /^\d{1,7}$/.test(normalized) ? normalized : null;
}

function readRouteAttempts(value: string | null) {
  const rows = readJsonArray(value);
  if (!rows) {
    return null;
  }

  const attempts = rows.flatMap((row) => {
    const record = asRecord(row);
    const model = readString(record.model);
    const provider = readString(record.provider);
    const status = readInteger(record.status);

    if (!model || !provider || status === null) {
      return [];
    }

    return [
      {
        byok: readBoolean(record.byok),
        model,
        provider,
        reason: readString(record.reason),
        status,
      },
    ];
  });

  return attempts.length > 0 ? attempts : null;
}

function readFilteredRoutes(value: string | null) {
  const rows = readJsonArray(value);
  if (!rows) {
    return null;
  }

  const routes = rows.flatMap((row) => {
    const record = asRecord(row);
    const model = readString(record.model);
    const provider = readString(record.provider);

    if (!model || !provider) {
      return [];
    }

    return [
      {
        model,
        provider,
        reasons: Array.isArray(record.reasons)
          ? record.reasons.flatMap((reason) => {
              const value = readString(reason);
              return value ? [value] : [];
            })
          : [],
      },
    ];
  });

  return routes.length > 0 ? routes : null;
}

function readJsonArray(value: string | null) {
  if (!value) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readBoolean(value: unknown) {
  if (value === true || value === "true") {
    return true;
  }

  if (value === false || value === "false") {
    return false;
  }

  return null;
}

function readInteger(value: unknown) {
  if (typeof value === "number" && Number.isInteger(value)) {
    return value;
  }

  if (typeof value !== "string" || !/^-?\d+$/.test(value.trim())) {
    return null;
  }

  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function readString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

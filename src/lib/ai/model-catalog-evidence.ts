export const MODEL_CATALOG_EVIDENCE_SCHEMA_VERSION = 1 as const;

export type ModelCatalogScope =
  | { kind: "public" }
  | { kind: "workspace"; workspace_id: string };

export type ModelCatalogLiveVerification = {
  freshness: "fresh" | "stale";
  generation_id: string;
  max_age_seconds: number;
  model_id: string;
  provider: string;
  provider_request_id: string;
  source: "successful_gateway_request";
  usage_event_id: string;
  verified_at: string;
};

export type ModelCatalogEvidence = {
  discovered: {
    observed_at: string;
    source:
      | "gateway_static_registry"
      | "openai_user_catalog"
      | "openrouter_public_catalog"
      | "openrouter_user_catalog"
      | "sub2api_user_catalog";
  };
  eligible: null | {
    observed_at: string;
    source:
      | "gateway_static_registry"
      | "openai_user_catalog"
      | "openrouter_user_catalog"
      | "sub2api_user_catalog";
  };
  live_verified: ModelCatalogLiveVerification | null;
  scope: ModelCatalogScope;
  tier: "discovered" | "eligible";
};

export type ModelCatalogCountEvidence = {
  basis: "public_discovery_snapshot" | "workspace_eligible_catalog";
  filters_applied: Array<string>;
  input_rows_basis:
    | "after_source_eligibility_before_exact_model_id_deduplication"
    | "unavailable_historical_source_aggregate";
  input_rows: number | null;
  rows_deduplicated: number | null;
  returned: number;
};

export function createDiscoveredModelEvidence(input: {
  observedAt: string;
}): ModelCatalogEvidence {
  return {
    discovered: {
      observed_at: readIsoTimestamp(input.observedAt, "observedAt"),
      source: "openrouter_public_catalog",
    },
    eligible: null,
    live_verified: null,
    scope: { kind: "public" },
    tier: "discovered",
  };
}

export function createEligibleModelEvidence(input: {
  observedAt: string;
  source:
    | "gateway_static_registry"
    | "openai_user_catalog"
    | "openrouter_user_catalog"
    | "sub2api_user_catalog";
  workspaceId: string;
}): ModelCatalogEvidence {
  const observedAt = readIsoTimestamp(input.observedAt, "observedAt");
  const source = input.source;
  return parseModelCatalogEvidence(
    {
      discovered: { observed_at: observedAt, source },
      eligible: { observed_at: observedAt, source },
      live_verified: null,
      scope: {
        kind: "workspace",
        workspace_id: readNonEmptyString(input.workspaceId, "workspaceId"),
      },
      tier: "eligible",
    },
  );
}

export function parseModelCatalogEvidence(
  value: unknown,
  options: {
    expectedModelId?: string;
    expectedProvider?: string;
    now?: Date;
  } = {},
): ModelCatalogEvidence {
  const record = readRecord(value, "catalog_evidence");
  requireExactKeys(record, [
    "discovered",
    "eligible",
    "live_verified",
    "scope",
    "tier",
  ], "catalog_evidence");
  const discovered = readRecord(
    record.discovered,
    "catalog_evidence.discovered",
  );
  const eligible =
    record.eligible === null
      ? null
      : readRecord(record.eligible, "catalog_evidence.eligible");
  const scope = readRecord(record.scope, "catalog_evidence.scope");
  const discoveredSource = readSource(discovered.source, true);
  const eligibleSource = eligible ? readEligibleSource(eligible.source) : null;
  requireExactKeys(
    discovered,
    ["observed_at", "source"],
    "catalog_evidence.discovered",
  );
  if (eligible) {
    requireExactKeys(
      eligible,
      ["observed_at", "source"],
      "catalog_evidence.eligible",
    );
  }

  const parsedScope: ModelCatalogScope =
    scope.kind === "public"
      ? Object.keys(scope).length === 1
        ? { kind: "public" }
        : invalid("catalog_evidence public scope fields")
      : scope.kind === "workspace"
        ? Object.keys(scope).every(
            (key) => key === "kind" || key === "workspace_id",
          )
          ? {
              kind: "workspace",
              workspace_id: readNonEmptyString(
                scope.workspace_id,
                "catalog_evidence.scope.workspace_id",
              ),
            }
          : invalid("catalog_evidence workspace scope fields")
        : invalid("catalog_evidence.scope.kind");

  if ((eligible === null) !== (parsedScope.kind === "public")) {
    throw new Error(
      "Public evidence must be discovered-only; eligible evidence must be workspace-scoped.",
    );
  }
  if (
    (parsedScope.kind === "public" && record.tier !== "discovered") ||
    (parsedScope.kind === "workspace" && record.tier !== "eligible")
  ) {
    throw new Error("Catalog evidence tier does not match its scope.");
  }
  const tier = parsedScope.kind === "public" ? "discovered" : "eligible";

  const discoveredAt = readIsoTimestamp(
    discovered.observed_at,
    "catalog_evidence.discovered.observed_at",
  );
  const eligibleAt = eligible
    ? readIsoTimestamp(
        eligible.observed_at,
        "catalog_evidence.eligible.observed_at",
      )
    : null;
  const liveVerification =
    record.live_verified === null
      ? null
      : parseLiveVerification(record.live_verified, options.now ?? new Date());
  if (!eligible && liveVerification) {
    throw new Error(
      "Discovery-only evidence cannot contain workspace live verification.",
    );
  }
  if (
    liveVerification &&
    ((options.expectedModelId !== undefined &&
      liveVerification.model_id !== options.expectedModelId) ||
      (options.expectedProvider !== undefined &&
        liveVerification.provider !== options.expectedProvider))
  ) {
    throw new Error("Live verification receipt does not match its model row.");
  }
  return {
    discovered: {
      observed_at: discoveredAt,
      source: discoveredSource,
    },
    eligible: eligible
      ? {
          observed_at: eligibleAt!,
          source: eligibleSource!,
        }
      : null,
    live_verified: liveVerification,
    scope: parsedScope,
    tier,
  };
}

function parseLiveVerification(
  value: unknown,
  now: Date,
): ModelCatalogLiveVerification {
  const record = readRecord(value, "catalog_evidence.live_verified");
  requireExactKeys(
    record,
    [
      "freshness",
      "generation_id",
      "max_age_seconds",
      "model_id",
      "provider",
      "provider_request_id",
      "source",
      "usage_event_id",
      "verified_at",
    ],
    "catalog_evidence.live_verified",
  );
  if (record.source !== "successful_gateway_request") {
    throw new Error(
      "Live verification requires successful gateway request evidence.",
    );
  }
  if (record.freshness !== "fresh" && record.freshness !== "stale") {
    throw new Error("Live verification freshness is invalid.");
  }
  if (
    typeof record.max_age_seconds !== "number" ||
    !Number.isInteger(record.max_age_seconds) ||
    record.max_age_seconds <= 0
  ) {
    throw new Error("Live verification max age is invalid.");
  }
  const generationId = readNonEmptyString(
    record.generation_id,
    "catalog_evidence.live_verified.generation_id",
  );
  const usageEventId = readNonEmptyString(
    record.usage_event_id,
    "catalog_evidence.live_verified.usage_event_id",
  );
  if (generationId !== usageEventId) {
    throw new Error(
      "Live verification usage receipt must match its generation.",
    );
  }
  const verifiedAt = readIsoTimestamp(
    record.verified_at,
    "catalog_evidence.live_verified.verified_at",
  );
  const ageSeconds = (now.getTime() - new Date(verifiedAt).getTime()) / 1000;
  if (ageSeconds < 0) {
    throw new Error("Live verification cannot be in the future.");
  }
  const expectedFreshness =
    ageSeconds <= record.max_age_seconds ? "fresh" : "stale";
  if (record.freshness !== expectedFreshness) {
    throw new Error(
      "Live verification freshness does not match its verification age.",
    );
  }
  return {
    freshness: record.freshness,
    generation_id: generationId,
    max_age_seconds: record.max_age_seconds,
    model_id: readNonEmptyString(
      record.model_id,
      "catalog_evidence.live_verified.model_id",
    ),
    provider: readNonEmptyString(
      record.provider,
      "catalog_evidence.live_verified.provider",
    ),
    provider_request_id: readNonEmptyString(
      record.provider_request_id,
      "catalog_evidence.live_verified.provider_request_id",
    ),
    source: record.source,
    usage_event_id: usageEventId,
    verified_at: verifiedAt,
  };
}

function readSource(value: unknown, allowPublic: boolean) {
  if (
    value === "gateway_static_registry" ||
    value === "openai_user_catalog" ||
    value === "openrouter_user_catalog" ||
    value === "sub2api_user_catalog" ||
    (allowPublic && value === "openrouter_public_catalog")
  ) {
    return value;
  }
  return invalid("catalog_evidence source");
}

function readEligibleSource(value: unknown) {
  if (
    value === "gateway_static_registry" ||
    value === "openai_user_catalog" ||
    value === "openrouter_user_catalog" ||
    value === "sub2api_user_catalog"
  ) {
    return value;
  }
  return invalid("catalog_evidence eligible source");
}

function readIsoTimestamp(value: unknown, field: string) {
  const text = readNonEmptyString(value, field);
  const date = new Date(text);
  if (Number.isNaN(date.getTime()))
    throw new Error(`${field} must be an ISO timestamp.`);
  return date.toISOString();
}

function readNonEmptyString(value: unknown, field: string) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${field} must be a non-empty string.`);
  }
  return value;
}

function readRecord(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${field} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function invalid(field: string): never {
  throw new Error(`${field} is invalid.`);
}

function requireExactKeys(
  record: Record<string, unknown>,
  allowed: Array<string>,
  field: string,
) {
  const allowedKeys = new Set(allowed);
  if (Object.keys(record).some((key) => !allowedKeys.has(key))) {
    throw new Error(`${field} contains unsupported fields.`);
  }
}

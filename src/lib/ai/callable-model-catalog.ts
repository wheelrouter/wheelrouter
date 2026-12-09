import type {
  GatewayModel,
  ModelCategory,
  ModelInputModality,
  ModelOutputModality,
  ModelSupportedParameter,
  ProviderId,
} from "#/lib/ai/models";
import {
  MODEL_CATALOG_EVIDENCE_SCHEMA_VERSION,
  parseModelCatalogEvidence,
  type ModelCatalogCountEvidence,
  type ModelCatalogEvidence,
} from "#/lib/ai/model-catalog-evidence";

export type CallableModelCatalogSnapshot = {
  catalogContract: null | {
    count: ModelCatalogCountEvidence;
    observedAt: string;
    schemaVersion: typeof MODEL_CATALOG_EVIDENCE_SCHEMA_VERSION;
    tier: "eligible";
  };
  data: Array<GatewayModel & { catalogEvidence?: ModelCatalogEvidence }>;
  source: "local" | "native_account" | "sub2api_account" | "managed_account" | "session_byok";
  workspaceId: string | null;
};

const providers = new Set<ProviderId>([
  "anthropic",
  "baidu",
  "bytedance-seed",
  "deepseek",
  "gateway",
  "gemini",
  "groq",
  "mistral",
  "moonshotai",
  "openai",
  "openrouter",
  "qwen",
  "tencent",
  "together",
  "xai",
  "z-ai",
]);
const categories = new Set<ModelCategory>([
  "coding",
  "fast",
  "multimodal",
  "reasoning",
  "text",
]);
const inputModalities = new Set<ModelInputModality>(["file", "image", "text"]);
const outputModalities = new Set<ModelOutputModality>([
  "audio",
  "embeddings",
  "image",
  "text",
]);
const supportedParameters = new Set<ModelSupportedParameter>([
  "dimensions",
  "encoding_format",
  "frequency_penalty",
  "logit_bias",
  "logprobs",
  "max_completion_tokens",
  "max_tokens",
  "min_p",
  "parallel_tool_calls",
  "presence_penalty",
  "prediction",
  "reasoning",
  "response_format",
  "repetition_penalty",
  "seed",
  "service_tier",
  "stop",
  "stream",
  "stream_options",
  "structured_outputs",
  "temperature",
  "tool_choice",
  "tools",
  "top_a",
  "top_k",
  "top_logprobs",
  "top_p",
  "verbosity",
]);

export function parseCallableModelCatalogSnapshot(
  value: unknown,
  options: { expectedWorkspaceId?: string } = {},
): CallableModelCatalogSnapshot {
  const record = readRecord(value);
  const source = record.source;
  if (
    source !== "local" &&
    source !== "native_account" &&
    source !== "sub2api_account" &&
    source !== "managed_account" &&
    source !== "session_byok"
  ) {
    throw new Error("Callable model catalog source is invalid.");
  }
  if (!Array.isArray(record.data)) {
    throw new Error("Callable model catalog data is invalid.");
  }
  const contract = record.catalog_contract
    ? readRecord(record.catalog_contract)
    : null;
  const count = contract ? readRecord(contract.count) : null;
  if (contract) {
    requireExactKeys(record, [
      "catalog_contract",
      "data",
      "source",
      "workspace_id",
    ]);
    requireExactKeys(contract, [
      "count",
      "observed_at",
      "schema_version",
      "tier",
    ]);
    requireExactKeys(count!, [
      "basis",
      "filters_applied",
      "input_rows_basis",
      "input_rows",
      "rows_deduplicated",
      "returned",
    ]);
  } else {
    requireExactKeys(record, ["data", "source"]);
  }
  if (
    contract &&
    (contract.schema_version !== MODEL_CATALOG_EVIDENCE_SCHEMA_VERSION ||
      contract.tier !== "eligible" ||
      count?.basis !== "workspace_eligible_catalog" ||
      count.input_rows_basis !==
        "after_source_eligibility_before_exact_model_id_deduplication" ||
      !Array.isArray(count.filters_applied) ||
      count.filters_applied.some((filter) => typeof filter !== "string") ||
      !isNonNegativeInteger(count.input_rows) ||
      !isNonNegativeInteger(count.rows_deduplicated) ||
      !isNonNegativeInteger(count.returned) ||
      count.input_rows !== count.returned + count.rows_deduplicated)
  ) {
    throw new Error("Callable model catalog contract is invalid.");
  }
  const observedAt = contract ? readIsoTimestamp(contract.observed_at) : null;
  const workspaceId = contract ? readNonEmptyString(record.workspace_id) : null;
  if (
    workspaceId &&
    options.expectedWorkspaceId !== undefined &&
    workspaceId !== options.expectedWorkspaceId
  ) {
    throw new Error("Callable model catalog workspace does not match request.");
  }
  const parsedCount: ModelCatalogCountEvidence | null = count
    ? {
        basis: "workspace_eligible_catalog",
        filters_applied: [...(count.filters_applied as Array<string>)],
        input_rows_basis:
          "after_source_eligibility_before_exact_model_id_deduplication",
        input_rows: count.input_rows as number,
        rows_deduplicated: count.rows_deduplicated as number,
        returned: count.returned as number,
      }
    : null;

  const models = record.data.map((value) => {
    const modelRecord = readRecord(value);
    const model = readGatewayModel(value);
    const catalogEvidence = modelRecord.catalog_evidence
      ? parseModelCatalogEvidence(modelRecord.catalog_evidence, {
          expectedModelId: model.id,
          expectedProvider: model.provider,
        })
      : null;
    if (contract && !catalogEvidence) {
      throw new Error("Callable model catalog row is missing evidence.");
    }
    if (
      catalogEvidence &&
      (catalogEvidence.scope.kind !== "workspace" ||
        catalogEvidence.scope.workspace_id !== workspaceId)
    ) {
      throw new Error("Callable model evidence workspace does not match catalog.");
    }
    return {
      ...model,
      ...(modelRecord.catalog_evidence
        ? { catalogEvidence: catalogEvidence! }
        : {}),
    };
  });
  if (new Set(models.map((model) => model.id)).size !== models.length) {
    throw new Error("Callable model catalog must contain unique models.");
  }
  if (
    contract &&
    ((source === "managed_account" &&
      models.some(
        (model) =>
          model.catalogEvidence?.eligible?.source !==
          "sub2api_user_catalog",
      )) ||
      (source === "local" &&
        models.some(
          (model) =>
            model.catalogEvidence?.eligible?.source !==
            "gateway_static_registry",
        )) ||
      (source === "native_account" &&
        models.some(
          (model) =>
            model.catalogEvidence?.eligible?.source !==
            "openai_user_catalog",
        )) ||
      (source === "sub2api_account" &&
        models.some(
          (model) =>
            model.catalogEvidence?.eligible?.source !==
            "sub2api_user_catalog",
        )) ||
      (source === "session_byok" &&
        models.some(
          (model) =>
            model.catalogEvidence?.eligible?.source ===
            "sub2api_user_catalog",
        )))
  ) {
    throw new Error("Callable model catalog source does not match row evidence.");
  }

  if (
    parsedCount?.returned !== undefined &&
    parsedCount.returned !== models.length
  ) {
    throw new Error("Callable model catalog count is invalid.");
  }
  if (observedAt && models.length > 0) {
    const oldestRowObservation = models.reduce(
      (oldest, model) =>
        model.catalogEvidence!.eligible!.observed_at < oldest
          ? model.catalogEvidence!.eligible!.observed_at
          : oldest,
      models[0].catalogEvidence!.eligible!.observed_at,
    );
    if (observedAt !== oldestRowObservation) {
      throw new Error(
        "Callable model catalog observed_at must match its oldest row evidence.",
      );
    }
  }

  return {
    catalogContract:
      contract && parsedCount && observedAt
        ? {
            count: parsedCount,
            observedAt,
            schemaVersion: MODEL_CATALOG_EVIDENCE_SCHEMA_VERSION,
            tier: "eligible",
          }
        : null,
    data: models,
    source,
    workspaceId,
  };
}

export function readEvidenceBackedEligibleModels(
  snapshot: CallableModelCatalogSnapshot,
) {
  if (!snapshot.catalogContract) return null;
  const models = snapshot.data.filter(
    (model) =>
      model.catalogEvidence?.eligible !== null &&
      model.catalogEvidence?.scope.kind === "workspace" &&
      model.catalogEvidence.scope.workspace_id === snapshot.workspaceId,
  );
  return models.length === snapshot.data.length ? models : null;
}

function readGatewayModel(value: unknown): GatewayModel {
  const record = readRecord(value);
  const capabilities = readRecord(record.capabilities);
  const pricing = readRecord(record.pricing);
  const id = readNonEmptyString(record.id);
  const provider = readEnum(record.provider, providers);
  const input = readEnumArray(capabilities.input, inputModalities);
  const output = readEnumArray(capabilities.output, outputModalities);
  const contextWindow = readPositiveFiniteNumber(capabilities.contextWindow);
  const inputPrice = readNonNegativeFiniteNumber(pricing.inputPerMillionUsd);
  const outputPrice = readNonNegativeFiniteNumber(pricing.outputPerMillionUsd);
  if (
    record.billingMode !== undefined &&
    record.billingMode !== "external_byok" &&
    record.billingMode !== "platform"
  ) {
    throw new Error("Callable model catalog billing mode is invalid.");
  }

  if (record.catalogCreatedAt !== undefined && !isNonNegativeInteger(record.catalogCreatedAt)) {
    throw new Error("Callable model catalog publication date is invalid.");
  }

  return {
    catalogCreatedAt: record.catalogCreatedAt,
    billingMode:
      record.billingMode === "external_byok" ? "external_byok" : "platform",
    capabilities: {
      contextWindow,
      input,
      output,
      quantization: "unknown",
    },
    categories: readEnumArray(record.categories, categories),
    id,
    name: readNonEmptyString(record.name),
    ownedBy: readNonEmptyString(record.ownedBy),
    pricing: {
      inputPerMillionUsd: inputPrice,
      outputPerMillionUsd: outputPrice,
    },
    provider,
    supportedParameters: readEnumArray(
      record.supportedParameters,
      supportedParameters,
    ),
    upstreamModel: readNonEmptyString(record.upstreamModel),
  };
}

function readRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Callable model catalog object is invalid.");
  }
  return value as Record<string, unknown>;
}

function requireExactKeys(
  record: Record<string, unknown>,
  allowed: Array<string>,
) {
  const allowedKeys = new Set(allowed);
  if (Object.keys(record).some((key) => !allowedKeys.has(key))) {
    throw new Error("Callable model catalog contains unsupported fields.");
  }
}

function readNonEmptyString(value: unknown) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error("Callable model catalog string is invalid.");
  }
  return value;
}

function readEnum<T extends string>(value: unknown, allowed: Set<T>): T {
  if (typeof value !== "string" || !allowed.has(value as T)) {
    throw new Error("Callable model catalog enum is invalid.");
  }
  return value as T;
}

function readEnumArray<T extends string>(value: unknown, allowed: Set<T>) {
  if (!Array.isArray(value)) {
    throw new Error("Callable model catalog array is invalid.");
  }
  return value.map((entry) => readEnum(entry, allowed));
}

function readPositiveFiniteNumber(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new Error("Callable model catalog positive number is invalid.");
  }
  return value;
}

function readNonNegativeFiniteNumber(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error("Callable model catalog price is invalid.");
  }
  return value;
}

function readIsoTimestamp(value: unknown) {
  if (typeof value !== "string" || Number.isNaN(new Date(value).getTime())) {
    throw new Error("Callable model catalog observed_at is invalid.");
  }
  return new Date(value).toISOString();
}

function isNonNegativeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

export const OPENROUTER_DISCOVERY_LIST_URL =
  "https://openrouter.ai/api/v1/models";
export const OPENROUTER_DISCOVERY_COUNT_URL =
  "https://openrouter.ai/api/v1/models/count";
export const OPENROUTER_DISCOVERY_OUTPUT_MODALITIES = [
  "text",
  "image",
  "embeddings",
  "audio",
  "video",
  "rerank",
  "speech",
  "transcription",
] as const;
export const OPENROUTER_DISCOVERY_LIST_URLS =
  OPENROUTER_DISCOVERY_OUTPUT_MODALITIES.map(
    (modality) =>
      `${OPENROUTER_DISCOVERY_LIST_URL}?output_modalities=${modality}`,
  );
export const OPENROUTER_DISCOVERY_SCHEMA_VERSION = 1 as const;

export type JsonValue =
  | boolean
  | null
  | number
  | string
  | Array<JsonValue>
  | { [key: string]: JsonValue };

export type OpenRouterDiscoveryModel = {
  architecture: {
    inputModalities: Array<string>;
    instructType: string | null;
    modality: string;
    outputModalities: Array<string>;
    tokenizer: string;
  };
  availability: "discovery_only";
  benchmarks?: Record<string, JsonValue> | null;
  canonicalSlug: string;
  contextLength: number;
  created: number;
  defaultParameters?: Record<string, JsonValue> | null;
  description: string;
  expirationDate: string | null;
  huggingFaceId?: string | null;
  id: string;
  knowledgeCutoff?: string | null;
  links: { details: string };
  name: string;
  pricing: Record<string, JsonValue>;
  reasoning?: Record<string, JsonValue> | null;
  supportedParameters: Array<string>;
  supportedVoices?: Array<string> | null;
  topProvider: {
    contextLength: number | null;
    isModerated: boolean | null;
    maxCompletionTokens: number | null;
  };
};

export type OpenRouterDiscoverySnapshot = {
  availability: "discovery_only";
  fetchedAt: string;
  models: Array<OpenRouterDiscoveryModel>;
  schemaVersion: typeof OPENROUTER_DISCOVERY_SCHEMA_VERSION;
  source: {
    countUrl: typeof OPENROUTER_DISCOVERY_COUNT_URL;
    listUrl: typeof OPENROUTER_DISCOVERY_LIST_URL;
  };
  sourceCount: number;
};

export function buildOpenRouterDiscoverySnapshot(input: {
  countPayload: unknown;
  fetchedAt: string;
  listPayload: unknown;
}): OpenRouterDiscoverySnapshot {
  const fetchedAt = new Date(input.fetchedAt);
  if (Number.isNaN(fetchedAt.getTime())) {
    throw new Error("OpenRouter discovery fetchedAt must be an ISO timestamp.");
  }

  const sourceCount = readSourceCount(input.countPayload);
  const models = readOpenRouterDiscoveryModels(input.listPayload);
  if (sourceCount !== models.length) {
    throw new Error(
      `OpenRouter discovery list/count mismatch: list=${models.length}, count=${sourceCount}.`,
    );
  }

  return {
    availability: "discovery_only",
    fetchedAt: fetchedAt.toISOString(),
    models,
    schemaVersion: OPENROUTER_DISCOVERY_SCHEMA_VERSION,
    source: {
      countUrl: OPENROUTER_DISCOVERY_COUNT_URL,
      listUrl: OPENROUTER_DISCOVERY_LIST_URL,
    },
    sourceCount,
  };
}

export function buildOpenRouterDiscoverySnapshotFromLists(input: {
  fetchedAt: string;
  listPayloads: Array<unknown>;
}): OpenRouterDiscoverySnapshot {
  const fetchedAt = new Date(input.fetchedAt);
  if (Number.isNaN(fetchedAt.getTime())) {
    throw new Error("OpenRouter discovery fetchedAt must be an ISO timestamp.");
  }

  const modelsById = new Map<string, OpenRouterDiscoveryModel>();
  for (const payload of input.listPayloads) {
    for (const model of readOpenRouterDiscoveryModels(payload)) {
      const existing = modelsById.get(model.id);
      modelsById.set(
        model.id,
        existing ? mergeOpenRouterDiscoveryModels(existing, model) : model,
      );
    }
  }
  const models = Array.from(modelsById.values()).sort((left, right) =>
    left.id.localeCompare(right.id),
  );

  return {
    availability: "discovery_only",
    fetchedAt: fetchedAt.toISOString(),
    models,
    schemaVersion: OPENROUTER_DISCOVERY_SCHEMA_VERSION,
    source: {
      countUrl: OPENROUTER_DISCOVERY_COUNT_URL,
      listUrl: OPENROUTER_DISCOVERY_LIST_URL,
    },
    sourceCount: models.length,
  };
}

export function findOpenRouterDiscoveryModel(
  snapshot: OpenRouterDiscoverySnapshot,
  id: string,
) {
  return snapshot.models.find((model) => model.id === id) ?? null;
}

export function parseOpenRouterDiscoverySnapshot(
  payload: unknown,
): OpenRouterDiscoverySnapshot {
  const snapshot = readRecord(payload);
  if (snapshot.schemaVersion !== OPENROUTER_DISCOVERY_SCHEMA_VERSION) {
    throw new Error("OpenRouter discovery snapshot schema version is invalid.");
  }
  if (snapshot.availability !== "discovery_only") {
    throw new Error("OpenRouter discovery snapshot availability is invalid.");
  }

  const fetchedAt = readRequiredString(snapshot.fetchedAt, "fetchedAt");
  if (Number.isNaN(new Date(fetchedAt).getTime())) {
    throw new Error("OpenRouter discovery snapshot fetchedAt is invalid.");
  }
  if (!Array.isArray(snapshot.models)) {
    throw new Error("OpenRouter discovery snapshot models must be an array.");
  }

  const models = snapshot.models.map(readSnapshotDiscoveryModel);
  const uniqueIds = new Set(models.map((model) => model.id));
  if (uniqueIds.size !== models.length) {
    throw new Error("OpenRouter discovery snapshot model IDs must be unique.");
  }

  const sourceCount = readNonNegativeInteger(
    snapshot.sourceCount,
    "sourceCount",
  );
  if (sourceCount !== models.length) {
    throw new Error("OpenRouter discovery snapshot model count is invalid.");
  }

  const source = readRecord(snapshot.source);
  if (
    source.countUrl !== OPENROUTER_DISCOVERY_COUNT_URL ||
    source.listUrl !== OPENROUTER_DISCOVERY_LIST_URL
  ) {
    throw new Error("OpenRouter discovery snapshot source is invalid.");
  }

  return {
    availability: "discovery_only",
    fetchedAt: new Date(fetchedAt).toISOString(),
    models,
    schemaVersion: OPENROUTER_DISCOVERY_SCHEMA_VERSION,
    source: {
      countUrl: OPENROUTER_DISCOVERY_COUNT_URL,
      listUrl: OPENROUTER_DISCOVERY_LIST_URL,
    },
    sourceCount,
  };
}

export function readOpenRouterDiscoveryModels(payload: unknown) {
  const list = readRecord(payload);
  if (!Array.isArray(list.data)) {
    throw new Error("OpenRouter discovery list must contain a data array.");
  }

  const models = list.data.map(readDiscoveryModel);
  const uniqueIds = new Set(models.map((model) => model.id));
  if (uniqueIds.size !== models.length) {
    throw new Error("OpenRouter discovery model IDs must be unique.");
  }

  return models.sort((left, right) => left.id.localeCompare(right.id));
}

export function renderOpenRouterDiscoverySnapshotModule(
  snapshot: OpenRouterDiscoverySnapshot,
) {
  return [
    "// Generated by scripts/sync-openrouter-discovery-catalog.ts.",
    "// Discovery metadata only: importing this file must never make a model routable.",
    'import type { OpenRouterDiscoverySnapshot } from "#/lib/openrouter-discovery-catalog";',
    "",
    // The sync path already validates every row before this module is written.
    // Keeping the payload in one JSON string avoids constructing a 300+ object
    // TypeScript AST during every application typecheck.
    `export const openRouterDiscoverySnapshot = JSON.parse(${JSON.stringify(JSON.stringify(snapshot))}) as OpenRouterDiscoverySnapshot;`,
    "",
  ].join("\n");
}

function readDiscoveryModel(
  value: unknown,
  index: number,
): OpenRouterDiscoveryModel {
  const row = readRecord(value);
  const architecture = readRecord(row.architecture);
  const links = readRecord(row.links);
  const topProvider = readRecord(row.top_provider);
  const id = readRequiredString(row.id, `data[${index}].id`);
  const benchmarks = readOptionalNullableJsonRecord(
    row.benchmarks,
    `data[${index}].benchmarks`,
  );
  const defaultParameters = readOptionalNullableJsonRecord(
    row.default_parameters,
    `data[${index}].default_parameters`,
  );
  const huggingFaceId = readOptionalNullableString(
    row.hugging_face_id,
    `data[${index}].hugging_face_id`,
  );
  const knowledgeCutoff = readOptionalNullableString(
    row.knowledge_cutoff,
    `data[${index}].knowledge_cutoff`,
  );
  const reasoning = readOptionalNullableJsonRecord(
    row.reasoning,
    `data[${index}].reasoning`,
  );
  const supportedVoices = readOptionalNullableStringArray(
    row.supported_voices,
    `data[${index}].supported_voices`,
  );

  return {
    architecture: {
      inputModalities: readStringArray(
        architecture.input_modalities,
        `data[${index}].architecture.input_modalities`,
      ),
      instructType: readNullableString(architecture.instruct_type),
      modality: readRequiredString(
        architecture.modality,
        `data[${index}].architecture.modality`,
      ),
      outputModalities: readStringArray(
        architecture.output_modalities,
        `data[${index}].architecture.output_modalities`,
      ),
      tokenizer: readRequiredString(
        architecture.tokenizer,
        `data[${index}].architecture.tokenizer`,
      ),
    },
    availability: "discovery_only",
    ...(benchmarks === undefined ? {} : { benchmarks }),
    canonicalSlug: readRequiredString(
      row.canonical_slug,
      `data[${index}].canonical_slug`,
    ),
    contextLength: readNonNegativeInteger(
      row.context_length,
      `data[${index}].context_length`,
    ),
    created: readNonNegativeInteger(row.created, `data[${index}].created`),
    ...(defaultParameters === undefined ? {} : { defaultParameters }),
    description: readRequiredString(
      row.description,
      `data[${index}].description`,
      { allowEmpty: true },
    ),
    expirationDate: readNullableString(row.expiration_date),
    ...(huggingFaceId === undefined ? {} : { huggingFaceId }),
    id,
    ...(knowledgeCutoff === undefined ? {} : { knowledgeCutoff }),
    links: {
      details: readRequiredString(
        links.details,
        `data[${index}].links.details`,
      ),
    },
    name: readRequiredString(row.name, `data[${index}].name`),
    pricing: readJsonRecord(row.pricing, `data[${index}].pricing`),
    ...(reasoning === undefined ? {} : { reasoning }),
    supportedParameters: readStringArray(
      row.supported_parameters,
      `data[${index}].supported_parameters`,
    ),
    ...(supportedVoices === undefined ? {} : { supportedVoices }),
    topProvider: {
      contextLength: readNullableNonNegativeInteger(topProvider.context_length),
      isModerated:
        typeof topProvider.is_moderated === "boolean"
          ? topProvider.is_moderated
          : null,
      maxCompletionTokens: readNullableNonNegativeInteger(
        topProvider.max_completion_tokens,
      ),
    },
  };
}

function readSnapshotDiscoveryModel(
  value: unknown,
  index: number,
): OpenRouterDiscoveryModel {
  const row = readRecord(value);
  const architecture = readRecord(row.architecture);
  const links = readRecord(row.links);
  const topProvider = readRecord(row.topProvider);
  const path = `models[${index}]`;
  const benchmarks = readOptionalNullableJsonRecord(
    row.benchmarks,
    `${path}.benchmarks`,
  );
  const defaultParameters = readOptionalNullableJsonRecord(
    row.defaultParameters,
    `${path}.defaultParameters`,
  );
  const huggingFaceId = readOptionalNullableString(
    row.huggingFaceId,
    `${path}.huggingFaceId`,
  );
  const knowledgeCutoff = readOptionalNullableString(
    row.knowledgeCutoff,
    `${path}.knowledgeCutoff`,
  );
  const reasoning = readOptionalNullableJsonRecord(
    row.reasoning,
    `${path}.reasoning`,
  );
  const supportedVoices = readOptionalNullableStringArray(
    row.supportedVoices,
    `${path}.supportedVoices`,
  );

  if (row.availability !== "discovery_only") {
    throw new Error(`${path}.availability is invalid.`);
  }

  return {
    architecture: {
      inputModalities: readStringArray(
        architecture.inputModalities,
        `${path}.architecture.inputModalities`,
      ),
      instructType: readNullableString(architecture.instructType),
      modality: readRequiredString(
        architecture.modality,
        `${path}.architecture.modality`,
      ),
      outputModalities: readStringArray(
        architecture.outputModalities,
        `${path}.architecture.outputModalities`,
      ),
      tokenizer: readRequiredString(
        architecture.tokenizer,
        `${path}.architecture.tokenizer`,
      ),
    },
    availability: "discovery_only",
    ...(benchmarks === undefined ? {} : { benchmarks }),
    canonicalSlug: readRequiredString(
      row.canonicalSlug,
      `${path}.canonicalSlug`,
    ),
    contextLength: readNonNegativeInteger(
      row.contextLength,
      `${path}.contextLength`,
    ),
    created: readNonNegativeInteger(row.created, `${path}.created`),
    ...(defaultParameters === undefined ? {} : { defaultParameters }),
    description: readRequiredString(row.description, `${path}.description`, {
      allowEmpty: true,
    }),
    expirationDate: readNullableString(row.expirationDate),
    ...(huggingFaceId === undefined ? {} : { huggingFaceId }),
    id: readRequiredString(row.id, `${path}.id`),
    ...(knowledgeCutoff === undefined ? {} : { knowledgeCutoff }),
    links: {
      details: readRequiredString(links.details, `${path}.links.details`),
    },
    name: readRequiredString(row.name, `${path}.name`),
    pricing: readJsonRecord(row.pricing, `${path}.pricing`),
    ...(reasoning === undefined ? {} : { reasoning }),
    supportedParameters: readStringArray(
      row.supportedParameters,
      `${path}.supportedParameters`,
    ),
    ...(supportedVoices === undefined ? {} : { supportedVoices }),
    topProvider: {
      contextLength: readNullableNonNegativeInteger(topProvider.contextLength),
      isModerated:
        typeof topProvider.isModerated === "boolean"
          ? topProvider.isModerated
          : null,
      maxCompletionTokens: readNullableNonNegativeInteger(
        topProvider.maxCompletionTokens,
      ),
    },
  };
}

function mergeOpenRouterDiscoveryModels(
  left: OpenRouterDiscoveryModel,
  right: OpenRouterDiscoveryModel,
): OpenRouterDiscoveryModel {
  const benchmarks = mergeOptionalJsonRecords(
    left.benchmarks,
    right.benchmarks,
  );
  const defaultParameters = mergeOptionalJsonRecords(
    left.defaultParameters,
    right.defaultParameters,
  );
  const huggingFaceId = chooseOptionalString(
    left.huggingFaceId,
    right.huggingFaceId,
  );
  const knowledgeCutoff = chooseOptionalString(
    left.knowledgeCutoff,
    right.knowledgeCutoff,
  );
  const reasoning = mergeOptionalJsonRecords(left.reasoning, right.reasoning);
  const supportedVoices = mergeOptionalStringArrays(
    left.supportedVoices,
    right.supportedVoices,
  );

  return {
    ...left,
    ...right,
    architecture: {
      ...left.architecture,
      ...right.architecture,
      inputModalities: mergeStringArrays(
        left.architecture.inputModalities,
        right.architecture.inputModalities,
      ),
      outputModalities: mergeStringArrays(
        left.architecture.outputModalities,
        right.architecture.outputModalities,
      ),
    },
    ...(benchmarks === undefined ? {} : { benchmarks }),
    ...(defaultParameters === undefined ? {} : { defaultParameters }),
    description:
      right.description.length >= left.description.length
        ? right.description
        : left.description,
    ...(huggingFaceId === undefined ? {} : { huggingFaceId }),
    ...(knowledgeCutoff === undefined ? {} : { knowledgeCutoff }),
    pricing: mergeJsonRecords(left.pricing, right.pricing),
    ...(reasoning === undefined ? {} : { reasoning }),
    supportedParameters: mergeStringArrays(
      left.supportedParameters,
      right.supportedParameters,
    ),
    ...(supportedVoices === undefined ? {} : { supportedVoices }),
    topProvider: {
      contextLength:
        right.topProvider.contextLength ?? left.topProvider.contextLength,
      isModerated:
        right.topProvider.isModerated ?? left.topProvider.isModerated,
      maxCompletionTokens:
        right.topProvider.maxCompletionTokens ??
        left.topProvider.maxCompletionTokens,
    },
  };
}

function readSourceCount(payload: unknown) {
  const row = readRecord(payload);
  const data = readRecord(row.data);
  const candidate = data.count ?? row.count ?? row.total_count;
  return readNonNegativeInteger(candidate, "count");
}

function readRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readRequiredString(
  value: unknown,
  path: string,
  options: { allowEmpty?: boolean } = {},
) {
  if (typeof value !== "string" || (!options.allowEmpty && !value.trim())) {
    throw new Error(`${path} must be a string.`);
  }
  return value;
}

function readNullableString(value: unknown) {
  return typeof value === "string" ? value : null;
}

function readOptionalNullableString(value: unknown, path: string) {
  if (value === undefined) return undefined;
  if (value === null || typeof value === "string") return value;
  throw new Error(`${path} must be a string or null.`);
}

function readStringArray(value: unknown, path: string) {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`${path} must be a string array.`);
  }
  return Array.from(new Set(value));
}

function readOptionalNullableStringArray(value: unknown, path: string) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return readStringArray(value, path);
}

function readNonNegativeInteger(value: unknown, path: string) {
  if (!Number.isInteger(value) || Number(value) < 0) {
    throw new Error(`${path} must be a non-negative integer.`);
  }
  return Number(value);
}

function readNullableNonNegativeInteger(value: unknown) {
  return value === null || value === undefined
    ? null
    : readNonNegativeInteger(value, "top_provider numeric field");
}

function readJsonRecord(value: unknown, path: string) {
  if (!isJsonRecord(value)) {
    throw new Error(`${path} must contain JSON-compatible values.`);
  }
  return value;
}

function readOptionalNullableJsonRecord(value: unknown, path: string) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return readJsonRecord(value, path);
}

function chooseOptionalString(
  left: string | null | undefined,
  right: string | null | undefined,
) {
  if (typeof right === "string") return right;
  if (typeof left === "string") return left;
  if (right === null || left === null) return null;
  return undefined;
}

function mergeOptionalStringArrays(
  left: Array<string> | null | undefined,
  right: Array<string> | null | undefined,
) {
  if (Array.isArray(left) && Array.isArray(right)) {
    return mergeStringArrays(left, right);
  }
  if (Array.isArray(right)) return right;
  if (Array.isArray(left)) return left;
  if (right === null || left === null) return null;
  return undefined;
}

function mergeStringArrays(left: Array<string>, right: Array<string>) {
  return Array.from(new Set([...left, ...right]));
}

function mergeOptionalJsonRecords(
  left: Record<string, JsonValue> | null | undefined,
  right: Record<string, JsonValue> | null | undefined,
) {
  if (left && right) return mergeJsonRecords(left, right);
  if (right) return right;
  if (left) return left;
  if (right === null || left === null) return null;
  return undefined;
}

function mergeJsonRecords(
  left: Record<string, JsonValue>,
  right: Record<string, JsonValue>,
): Record<string, JsonValue> {
  const merged: Record<string, JsonValue> = { ...left };
  for (const [key, rightValue] of Object.entries(right)) {
    const leftValue = merged[key];
    merged[key] =
      leftValue === undefined
        ? rightValue
        : mergeJsonValues(leftValue, rightValue);
  }
  return merged;
}

function mergeJsonValues(left: JsonValue, right: JsonValue): JsonValue {
  if (left === null) return right;
  if (right === null) return left;
  if (isJsonRecord(left) && isJsonRecord(right)) {
    return mergeJsonRecords(left, right);
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    const values = new Map<string, JsonValue>();
    for (const value of [...left, ...right]) {
      values.set(JSON.stringify(value), value);
    }
    return Array.from(values.values());
  }
  return right;
}

function isJsonRecord(value: unknown): value is Record<string, JsonValue> {
  return (
    Boolean(value) &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.values(value as Record<string, unknown>).every(isJsonValue)
  );
}

function isJsonValue(value: unknown): value is JsonValue {
  if (
    value === null ||
    typeof value === "boolean" ||
    typeof value === "string"
  ) {
    return true;
  }
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isJsonValue);
  return isJsonRecord(value);
}

import { getModelPath, type GatewayModel } from "#/lib/ai/models";
import {
  findOpenRouterDiscoveryModel,
  parseOpenRouterDiscoverySnapshot,
  type JsonValue,
  type OpenRouterDiscoveryModel,
} from "#/lib/openrouter-discovery-catalog";
import { openRouterDiscoverySnapshot } from "#/lib/openrouter-discovery-catalog.snapshot";

const LOCAL_ORIGIN = "https://ai-gateway.invalid";
const COMPETITOR_HOSTS = new Set(["openrouter.ai", "www.openrouter.ai"]);

const snapshot = parseOpenRouterDiscoverySnapshot(openRouterDiscoverySnapshot);
const failuresById = new Map<string, Array<string>>();
const globalFailures: Array<string> = [];
const inputModalityCounts = new Map<string, number>();
const outputModalityCounts = new Map<string, number>();
let modelsWithEmptyPricing = 0;
let modelsWithNullPricingValues = 0;
let modelsWithPricing = 0;
let pricingFieldCount = 0;
let internalDetailPathCount = 0;
let identityCount = 0;
let modalityCount = 0;
let rawPricingRetentionCount = 0;

const rawModelsById = new Map(
  openRouterDiscoverySnapshot.models.map((model) => [model.id, model]),
);

if (snapshot.sourceCount !== snapshot.models.length) {
  globalFailures.push(
    `sourceCount=${snapshot.sourceCount} does not match models=${snapshot.models.length}`,
  );
}

for (const model of snapshot.models) {
  const failures = validateModel(model);
  if (failures.length > 0) {
    failuresById.set(model.id, failures);
  }
}

const uniqueModelCount = new Set(snapshot.models.map((model) => model.id)).size;
if (uniqueModelCount !== snapshot.models.length) {
  globalFailures.push(
    `unique models=${uniqueModelCount} does not match models=${snapshot.models.length}`,
  );
}

const failureIds = Array.from(failuresById.keys()).sort((left, right) =>
  left.localeCompare(right),
);
const report = {
  object: "model_detail_coverage",
  status:
    globalFailures.length === 0 && failureIds.length === 0
      ? "passed"
      : "failed",
  snapshot: {
    fetched_at: snapshot.fetchedAt,
    source_count: snapshot.sourceCount,
    unique_model_count: uniqueModelCount,
  },
  coverage: {
    covered_model_count: snapshot.models.length - failureIds.length,
    identity_count: identityCount,
    internal_detail_path_count: internalDetailPathCount,
    modality_count: modalityCount,
    raw_pricing_retention_count: rawPricingRetentionCount,
  },
  modalities: {
    input: sortedCountRecord(inputModalityCounts),
    output: sortedCountRecord(outputModalityCounts),
  },
  pricing: {
    field_count: pricingFieldCount,
    models_with_empty_pricing: modelsWithEmptyPricing,
    models_with_null_values: modelsWithNullPricingValues,
    models_with_pricing: modelsWithPricing,
  },
  failures: {
    global: globalFailures,
    model_count: failureIds.length,
    model_ids: failureIds,
    models: failureIds.map((id) => ({
      id,
      reasons: failuresById.get(id) ?? [],
    })),
  },
};

process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);

if (report.status === "failed") {
  process.exitCode = 1;
}

function validateModel(model: OpenRouterDiscoveryModel) {
  const failures: Array<string> = [];
  const identityValid = [
    ["id", model.id],
    ["name", model.name],
    ["canonicalSlug", model.canonicalSlug],
  ].every(([field, value]) => {
    if (typeof value === "string" && value.trim()) return true;
    failures.push(`${field} must be non-empty`);
    return false;
  });
  if (identityValid) identityCount += 1;

  const detailPath = getModelPath({
    id: model.id,
  } as GatewayModel);
  if (validateInternalDetailPath(model.id, detailPath, failures)) {
    internalDetailPathCount += 1;
  }

  const inputModalitiesValid = validateModalityArray(
    model.id,
    "input",
    model.architecture.inputModalities,
    inputModalityCounts,
    failures,
  );
  const outputModalitiesValid = validateModalityArray(
    model.id,
    "output",
    model.architecture.outputModalities,
    outputModalityCounts,
    failures,
  );
  const declaredModalityValid = validateDeclaredModality(model, failures);
  if (inputModalitiesValid && outputModalitiesValid && declaredModalityValid) {
    modalityCount += 1;
  }

  const rawModel = rawModelsById.get(model.id);
  if (!rawModel) {
    failures.push("model is missing from the checked-in raw snapshot");
  } else if (!jsonValuesEqual(rawModel.pricing, model.pricing)) {
    failures.push("pricing changed while parsing the checked-in snapshot");
  } else {
    rawPricingRetentionCount += 1;
  }

  const pricingEntries = Object.entries(model.pricing);
  pricingFieldCount += pricingEntries.length;
  if (pricingEntries.length === 0) {
    modelsWithEmptyPricing += 1;
  } else {
    modelsWithPricing += 1;
  }
  if (pricingEntries.some(([, value]) => containsNull(value))) {
    modelsWithNullPricingValues += 1;
  }

  if (!findOpenRouterDiscoveryModel(snapshot, model.id)) {
    failures.push("model cannot be resolved by the discovery lookup helper");
  }

  return failures;
}

function validateInternalDetailPath(
  modelId: string,
  detailPath: string,
  failures: Array<string>,
) {
  const [provider, modelSlug, ...extraSegments] = modelId.split("/");
  if (!provider?.trim() || !modelSlug?.trim() || extraSegments.length > 0) {
    failures.push("id cannot map to the provider/model detail route");
    return false;
  }

  let url: URL;
  try {
    url = new URL(detailPath, LOCAL_ORIGIN);
  } catch {
    failures.push(`invalid product detail path ${JSON.stringify(detailPath)}`);
    return false;
  }

  const expectedPath = `/models/${provider}/${modelSlug}`;
  const competitorProductLink =
    COMPETITOR_HOSTS.has(url.hostname.toLowerCase()) ||
    detailPath.includes("openrouter.ai");
  const valid =
    detailPath === expectedPath &&
    detailPath.startsWith("/") &&
    url.origin === LOCAL_ORIGIN &&
    url.pathname === expectedPath &&
    !url.search &&
    !url.hash &&
    !competitorProductLink;

  if (detailPath !== expectedPath) {
    failures.push(
      `product detail path ${JSON.stringify(detailPath)} must equal ${JSON.stringify(expectedPath)}`,
    );
  }
  if (!detailPath.startsWith("/") || url.origin !== LOCAL_ORIGIN) {
    failures.push("product detail link must be an internal absolute path");
  }
  if (url.search || url.hash) {
    failures.push("product detail link must not contain query or hash state");
  }
  if (competitorProductLink) {
    failures.push("product detail link exposes an external competitor URL");
  }

  return valid;
}

function validateModalityArray(
  modelId: string,
  direction: "input" | "output",
  modalities: Array<string>,
  counts: Map<string, number>,
  failures: Array<string>,
) {
  if (modalities.length === 0) {
    failures.push(`${direction} modalities must not be empty`);
    return false;
  }

  let valid = true;
  const seen = new Set<string>();
  for (const modality of modalities) {
    const normalized = modality.trim();
    if (!normalized) {
      failures.push(`${direction} modalities contain an empty value`);
      valid = false;
      continue;
    }
    if (normalized !== modality) {
      failures.push(
        `${direction} modality ${JSON.stringify(modality)} is not normalized`,
      );
      valid = false;
    }
    if (seen.has(normalized)) {
      failures.push(
        `${direction} modality ${JSON.stringify(normalized)} is duplicated`,
      );
      valid = false;
      continue;
    }
    seen.add(normalized);
    counts.set(normalized, (counts.get(normalized) ?? 0) + 1);
  }

  if (!valid) {
    return false;
  }

  if (!modelId.trim()) {
    failures.push(`${direction} modalities have no model identity`);
    return false;
  }

  return true;
}

function validateDeclaredModality(
  model: OpenRouterDiscoveryModel,
  failures: Array<string>,
) {
  const [declaredInput, declaredOutput, ...extraParts] =
    model.architecture.modality.split("->");
  if (
    !declaredInput ||
    !declaredOutput ||
    extraParts.length > 0 ||
    !sameStringSet(
      declaredInput.split("+"),
      model.architecture.inputModalities,
    ) ||
    !sameStringSet(
      declaredOutput.split("+"),
      model.architecture.outputModalities,
    )
  ) {
    failures.push(
      `architecture.modality ${JSON.stringify(model.architecture.modality)} does not match its input/output arrays`,
    );
    return false;
  }
  return true;
}

function sameStringSet(left: Array<string>, right: Array<string>) {
  const normalizedLeft = Array.from(new Set(left)).sort();
  const normalizedRight = Array.from(new Set(right)).sort();
  return jsonValuesEqual(normalizedLeft, normalizedRight);
}

function containsNull(value: JsonValue): boolean {
  if (value === null) return true;
  if (Array.isArray(value)) return value.some(containsNull);
  if (typeof value === "object") {
    return Object.values(value).some(containsNull);
  }
  return false;
}

function jsonValuesEqual(left: unknown, right: unknown) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function sortedCountRecord(counts: Map<string, number>) {
  return Object.fromEntries(
    Array.from(counts.entries()).sort(([left], [right]) =>
      left.localeCompare(right),
    ),
  );
}

export type ResponseCacheEvictionConfig =
  | { enabled: false }
  | {
      batchLimit: number;
      enabled: true;
      secret: string;
    };

const DEFAULT_BATCH_LIMIT = 500;
const MAX_BATCH_LIMIT = 5_000;
const PLACEHOLDER_SECRET =
  /(change-?me|example|placeholder|replace-(?:me|with))/i;

/**
 * Response-cache eviction is an independently enabled destructive capability.
 * It remains off unless every required setting is explicitly valid.
 */
export function readResponseCacheEvictionConfig(
  environment: NodeJS.ProcessEnv = process.env,
): ResponseCacheEvictionConfig {
  const enabled = readEnabled(environment.RESPONSE_CACHE_EVICTION_ENABLED);
  if (!enabled) return { enabled: false };

  const secret = environment.RESPONSE_CACHE_EVICTION_SECRET?.trim() ?? "";
  if (secret.length < 32 || PLACEHOLDER_SECRET.test(secret)) {
    throw new Error(
      "RESPONSE_CACHE_EVICTION_SECRET must be a non-placeholder secret of at least 32 characters",
    );
  }

  return {
    batchLimit: readBatchLimit(environment.RESPONSE_CACHE_EVICTION_BATCH_LIMIT),
    enabled: true,
    secret,
  };
}

function readEnabled(value: string | undefined) {
  const normalized = value?.trim().toLowerCase();
  if (normalized === undefined || normalized === "" || normalized === "false") {
    return false;
  }
  if (normalized === "true") return true;
  throw new Error("RESPONSE_CACHE_EVICTION_ENABLED must be true or false");
}

function readBatchLimit(value: string | undefined) {
  if (value === undefined || value.trim() === "") return DEFAULT_BATCH_LIMIT;

  const normalized = value.trim();
  if (!/^\d+$/.test(normalized)) {
    throw new Error("RESPONSE_CACHE_EVICTION_BATCH_LIMIT must be an integer");
  }

  const parsed = Number(normalized);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_BATCH_LIMIT) {
    throw new Error(
      `RESPONSE_CACHE_EVICTION_BATCH_LIMIT must be between 1 and ${MAX_BATCH_LIMIT}`,
    );
  }
  return parsed;
}

export type ManagedRecoveryConfig =
  | { enabled: false }
  | { enabled: true; secret: string; batchLimit: number };

const MAX_BATCH_LIMIT = 50;
const PLACEHOLDER_SECRET = /(replace-with|change-?me|placeholder|example)/i;

/**
 * Recovery scheduling is a separate production capability from managed-core
 * request handling. Requiring an explicit switch prevents a copied example
 * secret from accidentally turning an internal repair endpoint into a job.
 */
export function readManagedRecoveryConfig(
  environment: NodeJS.ProcessEnv = process.env,
): ManagedRecoveryConfig {
  const enabled = readBoolean(
    environment.MANAGED_RECOVERY_ENABLED,
    "MANAGED_RECOVERY_ENABLED",
  );
  if (!enabled) return { enabled: false };

  if (
    !readBoolean(environment.SUB2API_MANAGED_ENABLED, "SUB2API_MANAGED_ENABLED")
  ) {
    throw new Error(
      "MANAGED_RECOVERY_ENABLED requires SUB2API_MANAGED_ENABLED=true",
    );
  }

  const secret = environment.MANAGED_RECOVERY_SECRET?.trim() ?? "";
  if (secret.length < 32 || PLACEHOLDER_SECRET.test(secret)) {
    throw new Error(
      "MANAGED_RECOVERY_SECRET must be a non-placeholder secret of at least 32 characters",
    );
  }

  return {
    enabled: true,
    secret,
    batchLimit: readBatchLimit(environment.MANAGED_RECOVERY_BATCH_LIMIT),
  };
}

function readBoolean(value: string | undefined, name: string) {
  const normalized = value?.trim().toLowerCase();
  if (normalized === undefined || normalized === "" || normalized === "false") {
    return false;
  }
  if (normalized === "true") return true;
  throw new Error(`${name} must be true or false`);
}

function readBatchLimit(value: string | undefined) {
  if (value === undefined || value.trim() === "") return MAX_BATCH_LIMIT;
  if (!/^\d+$/.test(value.trim())) {
    throw new Error("MANAGED_RECOVERY_BATCH_LIMIT must be an integer");
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_BATCH_LIMIT) {
    throw new Error(
      `MANAGED_RECOVERY_BATCH_LIMIT must be between 1 and ${MAX_BATCH_LIMIT}`,
    );
  }
  return parsed;
}

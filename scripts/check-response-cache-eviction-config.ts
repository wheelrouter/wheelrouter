import { readResponseCacheEvictionConfig } from "../src/lib/response-cache-eviction-config";

type ReadinessResult = {
  object: "response_cache_eviction_readiness";
  status: "disabled" | "enabled" | "invalid";
  eviction_enabled: boolean;
  batch_limit: number | null;
  secret_configured: boolean;
};

const environment = process.env;
let requireEnabled = false;

try {
  requireEnabled = readRequireEnabled(process.argv.slice(2));
  const result = checkReadiness(environment);
  writeResult(result);
  if (
    result.status === "invalid" ||
    (result.status === "disabled" && requireEnabled)
  ) {
    process.exitCode = 1;
  }
} catch {
  writeResult(invalidResult(environment));
  process.exitCode = 1;
}

function checkReadiness(input: NodeJS.ProcessEnv): ReadinessResult {
  try {
    const configuration = readResponseCacheEvictionConfig(input);
    if (!configuration.enabled) {
      return {
        object: "response_cache_eviction_readiness",
        status: "disabled",
        eviction_enabled: false,
        batch_limit: null,
        secret_configured: hasConfiguredSecret(input),
      };
    }

    return {
      object: "response_cache_eviction_readiness",
      status: "enabled",
      eviction_enabled: true,
      batch_limit: configuration.batchLimit,
      secret_configured: true,
    };
  } catch {
    return invalidResult(input);
  }
}

function invalidResult(input: NodeJS.ProcessEnv): ReadinessResult {
  return {
    object: "response_cache_eviction_readiness",
    status: "invalid",
    eviction_enabled:
      input.RESPONSE_CACHE_EVICTION_ENABLED?.trim().toLowerCase() === "true",
    batch_limit: null,
    secret_configured: hasConfiguredSecret(input),
  };
}

function hasConfiguredSecret(input: NodeJS.ProcessEnv) {
  return (input.RESPONSE_CACHE_EVICTION_SECRET?.trim().length ?? 0) > 0;
}

function readRequireEnabled(arguments_: Array<string>) {
  if (arguments_.length === 0) return false;
  if (arguments_.length === 1 && arguments_[0] === "--require-enabled") {
    return true;
  }
  throw new Error("Invalid arguments");
}

function writeResult(result: ReadinessResult) {
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

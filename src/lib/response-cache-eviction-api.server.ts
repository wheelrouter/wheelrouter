import { createHash, timingSafeEqual } from "node:crypto";

import {
  readResponseCacheEvictionConfig,
  type ResponseCacheEvictionConfig,
} from "#/lib/response-cache-eviction-config";
import {
  previewExpiredResponseCacheEntries,
  runResponseCacheEviction,
  type ResponseCacheEvictionPreview,
  type ResponseCacheEvictionReceipt,
} from "#/lib/response-cache-eviction.server";

const responseHeaders = { "cache-control": "private, no-store" };

export type ResponseCacheEvictionApiDependencies = {
  readConfig(): ResponseCacheEvictionConfig;
  preview(input: { batchLimit: number }): Promise<ResponseCacheEvictionPreview>;
  run(input: { batchLimit: number }): Promise<ResponseCacheEvictionReceipt>;
};

/** Default-off authenticated boundary for global response-cache maintenance. */
export async function handleResponseCacheEvictionRequest(
  request: Request,
  dependencies: Partial<ResponseCacheEvictionApiDependencies> = {},
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "POST") {
    return errorResponse("method_not_allowed", 405);
  }

  let config: ResponseCacheEvictionConfig;
  try {
    config = (dependencies.readConfig ?? readResponseCacheEvictionConfig)();
  } catch {
    return errorResponse("response_cache_eviction_unavailable", 503);
  }

  if (!config.enabled) return errorResponse("not_found", 404);
  if (!isAuthorized(request.headers.get("authorization"), config.secret)) {
    return errorResponse("unauthorized", 401);
  }

  try {
    if (request.method === "GET") {
      const preview =
        dependencies.preview ?? previewExpiredResponseCacheEntries;
      return Response.json(
        readPublicResult(
          await preview({ batchLimit: config.batchLimit }),
          "response_cache_eviction_preview",
          config.batchLimit,
        ),
        { headers: responseHeaders },
      );
    }

    const run = dependencies.run ?? runResponseCacheEviction;
    return Response.json(
      readPublicResult(
        await run({ batchLimit: config.batchLimit }),
        "response_cache_eviction_receipt",
        config.batchLimit,
      ),
      { headers: responseHeaders },
    );
  } catch {
    return errorResponse("response_cache_eviction_failed", 503);
  }
}

function readPublicResult(
  value: ResponseCacheEvictionPreview | ResponseCacheEvictionReceipt,
  expectedObject:
    | ResponseCacheEvictionPreview["object"]
    | ResponseCacheEvictionReceipt["object"],
  expectedBatchLimit: number,
) {
  if (
    value.object !== expectedObject ||
    !Number.isSafeInteger(value.expired_entries) ||
    value.expired_entries < 0 ||
    !Number.isSafeInteger(value.batch_limit) ||
    value.batch_limit !== expectedBatchLimit ||
    value.expired_entries > value.batch_limit ||
    typeof value.batch_full !== "boolean"
  ) {
    throw new Error("Invalid response cache eviction result.");
  }

  return {
    batch_full: value.batch_full,
    batch_limit: value.batch_limit,
    expired_entries: value.expired_entries,
    object: value.object,
  };
}

function isAuthorized(header: string | null, expected: string) {
  const presented = header?.startsWith("Bearer ") ? header.slice(7) : "";
  if (!presented) return false;

  return timingSafeEqual(
    createHash("sha256").update(presented).digest(),
    createHash("sha256").update(expected).digest(),
  );
}

function errorResponse(error: string, status: number) {
  return Response.json({ error }, { headers: responseHeaders, status });
}

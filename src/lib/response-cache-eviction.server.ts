import { and, asc, inArray, lt } from "drizzle-orm";

import { db } from "#/db";
import { responseCacheEntry } from "#/db/schema";

const MAX_BATCH_LIMIT = 5_000;

export type ResponseCacheEvictionPersistence = {
  deleteExpiredEntries(input: {
    cutoff: Date;
    ids: readonly string[];
  }): Promise<number>;
  listExpiredEntryIds(input: {
    cutoff: Date;
    limit: number;
  }): Promise<string[]>;
};

export type ResponseCacheEvictionDependencies = {
  persistence?: ResponseCacheEvictionPersistence;
};

export type ResponseCacheEvictionPreview = {
  batch_full: boolean;
  batch_limit: number;
  expired_entries: number;
  object: "response_cache_eviction_preview";
};

export type ResponseCacheEvictionReceipt = {
  batch_full: boolean;
  batch_limit: number;
  expired_entries: number;
  object: "response_cache_eviction_receipt";
};

export const drizzleResponseCacheEvictionPersistence: ResponseCacheEvictionPersistence =
  {
    async listExpiredEntryIds({ cutoff, limit }) {
      const rows = await db
        .select({ id: responseCacheEntry.id })
        .from(responseCacheEntry)
        .where(lt(responseCacheEntry.expiresAt, cutoff))
        .orderBy(asc(responseCacheEntry.expiresAt), asc(responseCacheEntry.id))
        .limit(limit);

      return rows.map((row) => row.id);
    },

    async deleteExpiredEntries({ cutoff, ids }) {
      if (ids.length === 0) return 0;

      const deleted = await db
        .delete(responseCacheEntry)
        .where(
          and(
            inArray(responseCacheEntry.id, [...ids]),
            lt(responseCacheEntry.expiresAt, cutoff),
          ),
        )
        .returning({ id: responseCacheEntry.id });

      return deleted.length;
    },
  };

/** Counts one bounded global batch without mutating response-cache entries. */
export async function previewExpiredResponseCacheEntries(
  input: { batchLimit: number; now?: Date },
  dependencies: ResponseCacheEvictionDependencies = {},
): Promise<ResponseCacheEvictionPreview> {
  const prepared = await prepareExpiredResponseCacheBatch(input, dependencies);

  return {
    batch_full: prepared.ids.length === input.batchLimit,
    batch_limit: input.batchLimit,
    expired_entries: prepared.ids.length,
    object: "response_cache_eviction_preview",
  };
}

/** Deletes one bounded global batch and returns aggregate counts only. */
export async function runResponseCacheEviction(
  input: { batchLimit: number; now?: Date },
  dependencies: ResponseCacheEvictionDependencies = {},
): Promise<ResponseCacheEvictionReceipt> {
  const prepared = await prepareExpiredResponseCacheBatch(input, dependencies);
  const expiredEntries =
    prepared.ids.length === 0
      ? 0
      : await prepared.persistence.deleteExpiredEntries({
          cutoff: prepared.cutoff,
          ids: prepared.ids,
        });

  if (
    !Number.isSafeInteger(expiredEntries) ||
    expiredEntries < 0 ||
    expiredEntries > prepared.ids.length
  ) {
    throw new Error(
      "Response cache eviction persistence returned an invalid delete count.",
    );
  }

  return {
    batch_full: prepared.ids.length === input.batchLimit,
    batch_limit: input.batchLimit,
    expired_entries: expiredEntries,
    object: "response_cache_eviction_receipt",
  };
}

async function prepareExpiredResponseCacheBatch(
  input: { batchLimit: number; now?: Date },
  dependencies: ResponseCacheEvictionDependencies,
) {
  validateBatchLimit(input.batchLimit);
  const cutoff = input.now ? new Date(input.now) : new Date();
  if (!Number.isFinite(cutoff.getTime())) {
    throw new Error("Response cache eviction requires a valid clock value.");
  }

  const persistence =
    dependencies.persistence ?? drizzleResponseCacheEvictionPersistence;
  const ids = await persistence.listExpiredEntryIds({
    cutoff,
    limit: input.batchLimit,
  });

  if (ids.length > input.batchLimit) {
    throw new Error("Response cache eviction enumeration exceeded its limit.");
  }

  return { cutoff, ids, persistence };
}

function validateBatchLimit(batchLimit: number) {
  if (
    !Number.isSafeInteger(batchLimit) ||
    batchLimit < 1 ||
    batchLimit > MAX_BATCH_LIMIT
  ) {
    throw new Error(
      "Response cache eviction batch limit must be from 1 to 5000.",
    );
  }
}

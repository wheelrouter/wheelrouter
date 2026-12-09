import { describe, expect, it, vi } from "vitest";

import {
  previewExpiredResponseCacheEntries,
  runResponseCacheEviction,
  type ResponseCacheEvictionPersistence,
} from "./response-cache-eviction.server";

const NOW = new Date("2026-09-24T14:00:00.000Z");

function createPersistence(
  ids: string[],
  deletedCount = ids.length,
): ResponseCacheEvictionPersistence & {
  deleteExpiredEntries: ReturnType<typeof vi.fn>;
  listExpiredEntryIds: ReturnType<typeof vi.fn>;
} {
  return {
    listExpiredEntryIds: vi.fn(async () => ids),
    deleteExpiredEntries: vi.fn(async () => deletedCount),
  };
}

describe("previewExpiredResponseCacheEntries", () => {
  it("previews one bounded global batch without deleting or exposing IDs", async () => {
    const persistence = createPersistence(["cache-a", "cache-b"]);

    const result = await previewExpiredResponseCacheEntries(
      { batchLimit: 3, now: NOW },
      { persistence },
    );

    expect(result).toEqual({
      batch_full: false,
      batch_limit: 3,
      expired_entries: 2,
      object: "response_cache_eviction_preview",
    });
    expect(JSON.stringify(result)).not.toContain("cache-a");
    expect(persistence.listExpiredEntryIds).toHaveBeenCalledWith({
      cutoff: NOW,
      limit: 3,
    });
    expect(persistence.deleteExpiredEntries).not.toHaveBeenCalled();
  });

  it("marks a full batch when enumeration reaches the requested limit", async () => {
    const persistence = createPersistence(["cache-a", "cache-b"]);

    await expect(
      previewExpiredResponseCacheEntries(
        { batchLimit: 2, now: NOW },
        { persistence },
      ),
    ).resolves.toMatchObject({ batch_full: true, expired_entries: 2 });
  });
});

describe("runResponseCacheEviction", () => {
  it("deletes selected IDs with the exact enumeration cutoff", async () => {
    const persistence = createPersistence(["cache-a", "cache-b"], 2);

    const result = await runResponseCacheEviction(
      { batchLimit: 2, now: NOW },
      { persistence },
    );

    const listedCutoff =
      persistence.listExpiredEntryIds.mock.calls[0][0].cutoff;
    const deleteInput = persistence.deleteExpiredEntries.mock.calls[0][0];
    expect(deleteInput).toEqual({
      cutoff: listedCutoff,
      ids: ["cache-a", "cache-b"],
    });
    expect(deleteInput.cutoff).toEqual(NOW);
    expect(result).toEqual({
      batch_full: true,
      batch_limit: 2,
      expired_entries: 2,
      object: "response_cache_eviction_receipt",
    });
    expect(JSON.stringify(result)).not.toContain("cache-a");
  });

  it("reports only rows still expired when delete re-checks the cutoff", async () => {
    const expiresAt = new Map([
      ["cache-a", new Date("2026-09-24T13:00:00.000Z")],
      ["cache-b", new Date("2026-09-24T13:30:00.000Z")],
    ]);
    const persistence: ResponseCacheEvictionPersistence = {
      async listExpiredEntryIds({ cutoff, limit }) {
        const ids = [...expiresAt]
          .filter(([, expiry]) => expiry < cutoff)
          .map(([id]) => id)
          .slice(0, limit);
        expiresAt.set("cache-b", new Date("2026-09-24T15:00:00.000Z"));
        return ids;
      },
      async deleteExpiredEntries({ cutoff, ids }) {
        return ids.filter((id) => expiresAt.get(id)! < cutoff).length;
      },
    };

    await expect(
      runResponseCacheEviction({ batchLimit: 2, now: NOW }, { persistence }),
    ).resolves.toEqual({
      batch_full: true,
      batch_limit: 2,
      expired_entries: 1,
      object: "response_cache_eviction_receipt",
    });
  });

  it("does not call delete when the batch is empty", async () => {
    const persistence = createPersistence([]);

    await expect(
      runResponseCacheEviction({ batchLimit: 10, now: NOW }, { persistence }),
    ).resolves.toMatchObject({ expired_entries: 0 });
    expect(persistence.deleteExpiredEntries).not.toHaveBeenCalled();
  });
});

describe("response cache eviction validation", () => {
  it.each([0, 5_001, 1.5, Number.NaN])(
    "rejects invalid batch limit %s before persistence access",
    async (batchLimit) => {
      const persistence = createPersistence([]);

      await expect(
        previewExpiredResponseCacheEntries(
          { batchLimit, now: NOW },
          { persistence },
        ),
      ).rejects.toThrow(
        "Response cache eviction batch limit must be from 1 to 5000.",
      );
      expect(persistence.listExpiredEntryIds).not.toHaveBeenCalled();
    },
  );

  it("rejects an invalid clock before persistence access", async () => {
    const persistence = createPersistence([]);

    await expect(
      runResponseCacheEviction(
        { batchLimit: 1, now: new Date("invalid") },
        { persistence },
      ),
    ).rejects.toThrow("Response cache eviction requires a valid clock value.");
    expect(persistence.listExpiredEntryIds).not.toHaveBeenCalled();
  });

  it("rejects persistence enumeration beyond the requested bound", async () => {
    const persistence = createPersistence(["cache-a", "cache-b"]);

    await expect(
      previewExpiredResponseCacheEntries(
        { batchLimit: 1, now: NOW },
        { persistence },
      ),
    ).rejects.toThrow(
      "Response cache eviction enumeration exceeded its limit.",
    );
  });

  it("rejects an impossible delete count", async () => {
    const persistence = createPersistence(["cache-a"], 2);

    await expect(
      runResponseCacheEviction({ batchLimit: 1, now: NOW }, { persistence }),
    ).rejects.toThrow(
      "Response cache eviction persistence returned an invalid delete count.",
    );
  });
});

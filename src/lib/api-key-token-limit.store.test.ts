import { beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  key: {
    disabledAt: null as Date | null,
    expiresAt: null as Date | null,
    revokedAt: null as Date | null,
    tokensPerMinute: 1_000 as number | null,
    includeByokUsageInLimits: true,
  },
  mutex: Promise.resolve(),
  reservations: new Map<string, Record<string, unknown>>(),
  transactionCalls: 0,
  windows: new Map<string, { reservedTokens: number; settledTokens: number }>(),
}));

vi.mock("#/lib/inference-admission.server", () => ({lockInferenceAdmission: async () => {}, assertInferenceAdmission: async () => {}}));

vi.mock("#/db", async () => {
  const schema = await import("#/db/schema");
  function contains(
    value: unknown,
    expected: string,
    seen = new Set<unknown>(),
  ): boolean {
    if (value === expected) return true;
    if (!value || typeof value !== "object" || seen.has(value)) return false;
    seen.add(value);
    return Object.values(value).some((child) =>
      contains(child, expected, seen),
    );
  }
  const tx = {
    select: () => {
      let table: unknown;
      let condition: unknown;
      const chain = {
        from(value: unknown) {
          table = value;
          return chain;
        },
        where(value: unknown) {
          condition = value;
          return chain;
        },
        for() {
          return chain;
        },
        async limit() {
          if (table === schema.apiKey) return [fake.key];
          if (table === schema.apiKeyTokenReservation) {
            const row = [...fake.reservations.values()].find((candidate) =>
              contains(condition, candidate.id as string),
            );
            return row ? [row] : [];
          }
          const latest = [...fake.windows.entries()].at(-1);
          return latest
            ? [
                {
                  apiKeyId: "key-1",
                  windowStartedAt: new Date(latest[0]),
                  ...latest[1],
                },
              ]
            : [];
        },
      };
      return chain;
    },
    insert: (table: unknown) => ({
      values(value: Record<string, unknown>) {
        const apply = () => {
          if (table === schema.apiKeyTokenWindow) {
            const key = (value.windowStartedAt as Date).toISOString();
            if (!fake.windows.has(key)) {
              fake.windows.set(key, { reservedTokens: 0, settledTokens: 0 });
            }
          } else {
            fake.reservations.set(value.id as string, {
              actualTokens: null,
              closedAt: null,
              state: "reserved",
              ...value,
            });
          }
        };
        return {
          async onConflictDoNothing() {
            apply();
          },
          then(resolve: (value: unknown) => unknown) {
            apply();
            return Promise.resolve().then(resolve);
          },
        };
      },
    }),
    update: (table: unknown) => ({
      set(value: Record<string, unknown>) {
        return {
          async where(condition: unknown) {
            if (table === schema.apiKeyTokenReservation) {
              const row = [...fake.reservations.values()].find((candidate) =>
                contains(condition, candidate.id as string),
              );
              if (row) Object.assign(row, value);
              return;
            }
            const window = [...fake.windows.values()][0];
            if (!window) return;
            if (typeof value.reservedTokens === "number") {
              window.reservedTokens = value.reservedTokens;
              window.settledTokens = value.settledTokens as number;
            } else {
              const latest = [...fake.reservations.values()].at(-1)!;
              window.reservedTokens += latest.reservedTokens as number;
            }
          },
        };
      },
    }),
  };
  return {
    db: {
      transaction<T>(callback: (value: typeof tx) => Promise<T>) {
        fake.transactionCalls += 1;
        const run = fake.mutex.then(() => callback(tx));
        fake.mutex = run.then(
          () => undefined,
          () => undefined,
        );
        return run;
      },
    },
  };
});

import { db } from "#/db";
import {
  ApiKeyNoLongerAuthorizedError,
  ApiKeyTokenLimitExceededError,
  ApiKeyTokenReservationConflictError,
  finalizeApiKeyTokenReservation,
  finalizeApiKeyTokenReservationWithTransaction,
  markApiKeyTokenReservationDispatched,
  releaseApiKeyTokens,
  reserveApiKeyTokens,
} from "./api-key-token-limit.server";

describe("API key token reservation store", () => {
  beforeEach(() => {
    fake.key = {
      disabledAt: null,
      expiresAt: null,
      revokedAt: null,
      tokensPerMinute: 1_000,
      includeByokUsageInLimits: true,
    };
    fake.mutex = Promise.resolve();
    fake.reservations.clear();
    fake.transactionCalls = 0;
    fake.windows.clear();
  });

  it("serializes concurrent reservations at the database transaction seam", async () => {
    const results = await Promise.allSettled([
      reserveApiKeyTokens(base("request-1", 700)),
      reserveApiKeyTokens(base("request-2", 700)),
    ]);
    expect(
      results.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(1);
    expect(
      results.find((result) => result.status === "rejected"),
    ).toMatchObject({
      reason: expect.any(ApiKeyTokenLimitExceededError),
    });
  });

  it("replays the same reservation without consuming the window twice", async () => {
    expect((await reserveApiKeyTokens(base("request-1", 400))).created).toBe(
      true,
    );
    expect((await reserveApiKeyTokens(base("request-1", 400))).created).toBe(
      false,
    );
    expect([...fake.windows.values()][0]).toEqual({
      reservedTokens: 400,
      settledTokens: 0,
    });
  });

  it("starts a fresh budget at the next UTC minute", async () => {
    await reserveApiKeyTokens(base("request-1", 900, "2026-09-10T10:11:59Z"));
    await expect(
      reserveApiKeyTokens(base("request-2", 900, "2026-09-10T10:12:00Z")),
    ).resolves.toMatchObject({ created: true, remaining: 100 });
  });

  it("rejects a key revoked while waiting for the transaction lock", async () => {
    fake.key.revokedAt = new Date("2026-09-10T10:11:30Z");
    await expect(
      reserveApiKeyTokens(base("request-1", 1)),
    ).rejects.toBeInstanceOf(ApiKeyNoLongerAuthorizedError);
  });

  it("persists an idempotency marker without consuming TPM for excluded BYOK", async () => {
    fake.key.includeByokUsageInLimits = false;
    const input = {
      ...base("request-byok", 400),
      includeByokUsageInLimits: false,
      isByok: true,
    };
    await expect(reserveApiKeyTokens(input)).resolves.toMatchObject({
      bypassed: true,
      created: true,
      limit: null,
      remaining: null,
      state: "reserved",
    });
    expect([...fake.windows.values()][0]).toEqual({
      reservedTokens: 0,
      settledTokens: 0,
    });
    await expect(reserveApiKeyTokens(input)).resolves.toMatchObject({
      bypassed: true,
      created: false,
    });
  });

  it("records cached requests as closed RPM markers without consuming the token window", async () => {
    await expect(reserveApiKeyTokens({ ...base("cached", 1), cachedRequest: true, estimatedCostMicroUsd: 0 }))
      .resolves.toMatchObject({ created: true, bypassed: true, state: "released" });
    expect([...fake.windows.values()]).toEqual([{ reservedTokens: 0, settledTokens: 0 }]);
    expect(fake.reservations.get("cached")).toMatchObject({ state: "released", actualTokens: 0, estimatedCostMicroUsd: 0, countsTowardLimit: false });
  });

  it("enforces the locked key TPM policy after BYOK inclusion is enabled", async () => {
    fake.key.includeByokUsageInLimits = false;
    const staleInput = { ...base("stale-byok", 400), isByok: true, includeByokUsageInLimits: false };
    await reserveApiKeyTokens(base("existing-platform", 700));
    fake.key.includeByokUsageInLimits = true;
    await expect(reserveApiKeyTokens(staleInput)).rejects.toBeInstanceOf(ApiKeyTokenLimitExceededError);
    expect(fake.reservations.has("stale-byok")).toBe(false);
    expect([...fake.windows.values()][0].reservedTokens).toBe(700);
  });

  it("honors the locked key BYOK exclusion despite a stale included snapshot", async () => {
    const staleInput = { ...base("stale-byok", 1400), isByok: true, includeByokUsageInLimits: true };
    fake.key.includeByokUsageInLimits = false;
    await expect(reserveApiKeyTokens(staleInput)).resolves.toMatchObject({ bypassed: true, created: true });
    expect(fake.reservations.get("stale-byok")?.countsTowardLimit).toBe(false);
    expect([...fake.windows.values()][0].reservedTokens).toBe(0);
  });

  it("rechecks excluded BYOK authorization before creating its marker", async () => {
    fake.key.disabledAt = new Date("2026-09-10T10:11:00Z");
    await expect(
      reserveApiKeyTokens({
        ...base("request-byok", 400),
        includeByokUsageInLimits: false,
        isByok: true,
      }),
    ).rejects.toBeInstanceOf(ApiKeyNoLongerAuthorizedError);
    expect(fake.reservations).toHaveLength(0);
  });

  it("records dispatch once for an excluded BYOK reservation", async () => {
    fake.key.includeByokUsageInLimits = false;
    await reserveApiKeyTokens({
      ...base("request-byok", 400),
      includeByokUsageInLimits: false,
      isByok: true,
    });
    await expect(
      markApiKeyTokenReservationDispatched({
        apiKeyId: "key-1",
        requestId: "request-byok",
      }),
    ).resolves.toMatchObject({ changed: true });
    await expect(
      markApiKeyTokenReservationDispatched({
        apiKeyId: "key-1",
        requestId: "request-byok",
      }),
    ).resolves.toMatchObject({ changed: false });
    await expect(
      markApiKeyTokenReservationDispatched({
        apiKeyId: "key-1",
        requestId: "missing",
      }),
    ).rejects.toBeInstanceOf(ApiKeyTokenReservationConflictError);
  });

  it("rechecks key authorization immediately before dispatch", async () => {
    await reserveApiKeyTokens({
      ...base("request-byok", 400),
      includeByokUsageInLimits: false,
      isByok: true,
    });
    fake.key.revokedAt = new Date("2026-09-10T10:11:31Z");
    await expect(
      markApiKeyTokenReservationDispatched({
        apiKeyId: "key-1",
        now: new Date("2026-09-10T10:11:32Z"),
        requestId: "request-byok",
      }),
    ).rejects.toBeInstanceOf(ApiKeyNoLongerAuthorizedError);
    expect(fake.reservations.get("request-byok")?.dispatchedAt).toBeUndefined();
  });

  it("never releases a reservation after dispatch", async () => {
    await reserveApiKeyTokens(base("request-1", 400));
    await markApiKeyTokenReservationDispatched({
      apiKeyId: "key-1",
      requestId: "request-1",
    });
    await expect(releaseApiKeyTokens("request-1")).rejects.toBeInstanceOf(
      ApiKeyTokenReservationConflictError,
    );
  });

  it("settles a dispatched pre-inference provider rejection at zero tokens", async () => {
    await reserveApiKeyTokens(base("request-rejected", 400));
    await markApiKeyTokenReservationDispatched({
      apiKeyId: "key-1",
      requestId: "request-rejected",
    });

    await expect(
      finalizeApiKeyTokenReservation({
        outcome: {
          actualTokens: 0,
          dispatched: true,
          kind: "provider_rejected_before_inference",
        },
        requestId: "request-rejected",
      }),
    ).resolves.toEqual({ changed: true, state: "settled" });
    expect(fake.reservations.get("request-rejected")).toMatchObject({
      actualTokens: 0,
      state: "settled",
    });
    expect([...fake.windows.values()][0]).toEqual({
      reservedTokens: 0,
      settledTokens: 0,
    });
  });

  it("settles zero-token rejection inside the caller transaction without nesting", async () => {
    await reserveApiKeyTokens(base("request-atomic-rejection", 400));
    await markApiKeyTokenReservationDispatched({
      apiKeyId: "key-1",
      requestId: "request-atomic-rejection",
    });
    const callsBeforeFinalization = fake.transactionCalls;

    await expect(
      db.transaction((tx) =>
        finalizeApiKeyTokenReservationWithTransaction(tx, {
          outcome: {
            actualTokens: 0,
            dispatched: true,
            kind: "provider_rejected_before_inference",
          },
          requestId: "request-atomic-rejection",
        }),
      ),
    ).resolves.toEqual({ changed: true, state: "settled" });
    expect(fake.transactionCalls - callsBeforeFinalization).toBe(1);
    expect(fake.reservations.get("request-atomic-rejection")).toMatchObject({
      actualTokens: 0,
      state: "settled",
    });
  });

  it("rejects zero-token rejection finalization before dispatch and conflicting replay", async () => {
    await reserveApiKeyTokens(base("request-rejection-conflict", 400));
    const outcome = {
      actualTokens: 0 as const,
      dispatched: true as const,
      kind: "provider_rejected_before_inference" as const,
    };

    await expect(
      db.transaction((tx) =>
        finalizeApiKeyTokenReservationWithTransaction(tx, {
          outcome,
          requestId: "request-rejection-conflict",
        }),
      ),
    ).rejects.toBeInstanceOf(ApiKeyTokenReservationConflictError);

    await markApiKeyTokenReservationDispatched({
      apiKeyId: "key-1",
      requestId: "request-rejection-conflict",
    });
    await finalizeApiKeyTokenReservation({
      outcome,
      requestId: "request-rejection-conflict",
    });
    await expect(
      db.transaction((tx) =>
        finalizeApiKeyTokenReservationWithTransaction(tx, {
          outcome: { actualTokens: 1, dispatched: true, kind: "succeeded" },
          requestId: "request-rejection-conflict",
        }),
      ),
    ).rejects.toBeInstanceOf(ApiKeyTokenReservationConflictError);
  });

  it("keeps malformed pre-inference rejection usage pending reconciliation", async () => {
    await reserveApiKeyTokens(base("request-uncertain", 400));
    await markApiKeyTokenReservationDispatched({
      apiKeyId: "key-1",
      requestId: "request-uncertain",
    });

    await expect(
      finalizeApiKeyTokenReservation({
        // @ts-expect-error Nonzero usage cannot prove a zero-cost rejection.
        outcome: {
          actualTokens: 1,
          dispatched: true,
          kind: "provider_rejected_before_inference",
        },
        requestId: "request-uncertain",
      }),
    ).resolves.toEqual({
      changed: true,
      state: "pending_reconciliation",
    });
    expect(fake.reservations.get("request-uncertain")).toMatchObject({
      actualTokens: null,
      state: "pending_reconciliation",
    });
    expect([...fake.windows.values()][0]).toEqual({
      reservedTokens: 400,
      settledTokens: 0,
    });
  });
});

function base(
  requestId: string,
  estimatedTokens: number,
  now = "2026-09-10T10:11:30Z",
) {
  return {
    apiKeyId: "key-1",
    estimatedTokens,
    includeByokUsageInLimits: true,
    isByok: false,
    now: new Date(now),
    requestId,
  };
}

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import {
  ApiKeyTokenReservationConflictError,
  applyApiKeyTokenLimitHeaders,
  applyTokenReservationSettlement,
  evaluateTokenReservation,
  getTokenLimitWindow,
  resolveApiKeyTokenReservationOutcome,
} from "./api-key-token-limit.server";

describe("API key token reservation policy", () => {
  it("ships the cross-instance reservation schema and authorization lock", () => {
    const migration = readFileSync(
      "drizzle/0076_api_key_token_reservations.sql",
      "utf8",
    );
    const implementation = readFileSync(
      "src/lib/api-key-token-limit.server.ts",
      "utf8",
    );
    expect(migration).toContain(
      'PRIMARY KEY ("api_key_id", "window_started_at")',
    );
    expect(migration).toContain('"id" text PRIMARY KEY');
    expect(implementation).toContain('.for("update")');
    expect(implementation).toContain("key.revokedAt");
  });

  it("wires Embeddings reservation before dispatch and terminal finalization", () => {
    const handler = readFileSync("src/lib/ai/embeddings-api.server.ts", "utf8");
    expect(handler).toContain("beforeAttempt: async");
    expect(handler).toContain("await reserveApiKeyTokens({");
    expect(handler).toContain("Boolean(credential)");
    expect(handler).toContain("await finalizeApiKeyTokenReservation({");
    expect(handler).toContain('kind: "unknown"');
  });
  it("rejects a second in-flight request that would exceed the same window", () => {
    const first = evaluateTokenReservation({
      estimatedTokens: 700,
      limit: 1_000,
      reservedTokens: 0,
      settledTokens: 0,
    });
    expect(first).toEqual({
      allowed: true,
      remaining: 1_000,
      remainingAfterReservation: 300,
    });

    expect(
      evaluateTokenReservation({
        estimatedTokens: 400,
        limit: 1_000,
        reservedTokens: 700,
        settledTokens: 0,
      }),
    ).toMatchObject({ allowed: false, remaining: 300 });
  });

  it("moves a reservation to actual usage without losing other in-flight tokens", () => {
    expect(
      applyTokenReservationSettlement({
        actualTokens: 250,
        reservedByRequest: 700,
        reservedTokens: 900,
        settledTokens: 50,
      }),
    ).toEqual({ reservedTokens: 200, settledTokens: 300 });
  });

  it("allows actual usage to exceed the conservative reservation for accounting", () => {
    expect(
      applyTokenReservationSettlement({
        actualTokens: 1_100,
        reservedByRequest: 1_000,
        reservedTokens: 1_000,
        settledTokens: 0,
      }),
    ).toEqual({ reservedTokens: 0, settledTokens: 1_100 });
  });

  it("rejects corrupt or replay-mismatched reservation arithmetic", () => {
    expect(() =>
      applyTokenReservationSettlement({
        actualTokens: 10,
        reservedByRequest: 101,
        reservedTokens: 100,
        settledTokens: 0,
      }),
    ).toThrow(ApiKeyTokenReservationConflictError);
  });

  it("uses fixed UTC minute windows and exact reset seconds", () => {
    expect(getTokenLimitWindow(new Date("2026-09-10T10:11:42.250Z"))).toEqual({
      resetSeconds: 18,
      windowStartedAt: new Date("2026-09-10T10:11:00.000Z"),
    });
    expect(getTokenLimitWindow(new Date("2026-09-10T10:11:59.999Z"))).toEqual({
      resetSeconds: 1,
      windowStartedAt: new Date("2026-09-10T10:11:00.000Z"),
    });
  });

  it("emits consistent OpenAI-compatible token-limit headers", () => {
    const response = new Response(null, { status: 429 });
    applyApiKeyTokenLimitHeaders(response, {
      limit: 40_000,
      remaining: 321,
      resetSeconds: 17,
    });
    expect(Object.fromEntries(response.headers)).toMatchObject({
      "retry-after": "17",
      "x-ratelimit-limit-tokens": "40000",
      "x-ratelimit-remaining-tokens": "321",
      "x-ratelimit-reset-tokens": "17",
    });
  });

  it("releases only failures known to occur before provider dispatch", () => {
    expect(
      resolveApiKeyTokenReservationOutcome({
        dispatched: false,
        kind: "failed",
      }),
    ).toEqual({ action: "release" });
    for (const kind of ["failed", "cancelled", "unknown"] as const) {
      expect(
        resolveApiKeyTokenReservationOutcome({ dispatched: true, kind }),
      ).toEqual({ action: "pending_reconciliation" });
    }
  });

  it("settles a successful request from reliable actual usage", () => {
    expect(
      resolveApiKeyTokenReservationOutcome({
        actualTokens: 321,
        dispatched: true,
        kind: "succeeded",
      }),
    ).toEqual({ action: "settle", actualTokens: 321 });
  });

  it("settles a dispatched pre-inference provider rejection only at zero tokens", () => {
    expect(
      resolveApiKeyTokenReservationOutcome({
        actualTokens: 0,
        dispatched: true,
        kind: "provider_rejected_before_inference",
      }),
    ).toEqual({ action: "settle", actualTokens: 0 });

    expect(
      // @ts-expect-error Runtime boundaries must fail closed without exact zero usage.
      resolveApiKeyTokenReservationOutcome({
        actualTokens: 1,
        dispatched: true,
        kind: "provider_rejected_before_inference",
      }),
    ).toEqual({ action: "pending_reconciliation" });
    expect(
      // @ts-expect-error Runtime boundaries may omit the required zero-token proof.
      resolveApiKeyTokenReservationOutcome({
        dispatched: true,
        kind: "provider_rejected_before_inference",
      }),
    ).toEqual({ action: "pending_reconciliation" });
    expect(
      resolveApiKeyTokenReservationOutcome({
        actualTokens: -0,
        dispatched: true,
        kind: "provider_rejected_before_inference",
      }),
    ).toEqual({ action: "pending_reconciliation" });
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { handleManagedRecoveryRequest } from "./managed-recovery-api.server";

const secret = "managed-recovery-test-secret-1234567890";
afterEach(() => vi.unstubAllEnvs());

function enableRecovery(batchLimit = "") {
  vi.stubEnv("MANAGED_RECOVERY_ENABLED", "true");
  vi.stubEnv("SUB2API_MANAGED_ENABLED", "true");
  vi.stubEnv("MANAGED_RECOVERY_SECRET", secret);
  vi.stubEnv("MANAGED_RECOVERY_BATCH_LIMIT", batchLimit);
}

function request(value = `Bearer ${secret}`, method = "POST") {
  return new Request("https://gateway.example/api/internal/managed-recovery", {
    method,
    headers: value ? { authorization: value } : {},
  });
}

const acquiredLock = async <T>(work: () => Promise<T>) => ({
  acquired: true as const,
  value: await work(),
});

describe("managed recovery scheduler endpoint", () => {
  it("is unreachable by default and does not run work", async () => {
    vi.stubEnv("MANAGED_RECOVERY_ENABLED", "false");
    const retryPayments = vi.fn();
    const reconcileUsage = vi.fn();
    const response = await handleManagedRecoveryRequest(request(), {
      retryPayments,
      reconcileUsage,
      withLock: acquiredLock,
    });
    expect(response.status).toBe(404);
    expect(retryPayments).not.toHaveBeenCalled();
    expect(reconcileUsage).not.toHaveBeenCalled();
  });

  it("fails closed when enabled configuration is invalid", async () => {
    vi.stubEnv("MANAGED_RECOVERY_ENABLED", "true");
    vi.stubEnv("SUB2API_MANAGED_ENABLED", "false");
    vi.stubEnv("MANAGED_RECOVERY_SECRET", secret);
    const response = await handleManagedRecoveryRequest(request(), {});
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: "managed_recovery_unavailable",
    });
  });

  it("rejects absent, short-configured and incorrect secrets without running work", async () => {
    vi.stubEnv("MANAGED_RECOVERY_ENABLED", "true");
    vi.stubEnv("SUB2API_MANAGED_ENABLED", "true");
    const retryPayments = vi.fn();
    const reconcileUsage = vi.fn();
    for (const configured of [undefined, "short"]) {
      if (configured === undefined) vi.stubEnv("MANAGED_RECOVERY_SECRET", "");
      else vi.stubEnv("MANAGED_RECOVERY_SECRET", configured);
      const response = await handleManagedRecoveryRequest(
        request("Bearer wrong"),
        { retryPayments, reconcileUsage },
      );
      expect(response.status).toBe(503);
    }
    vi.stubEnv("MANAGED_RECOVERY_SECRET", secret);
    expect(
      (
        await handleManagedRecoveryRequest(request("Bearer wrong"), {
          retryPayments,
          reconcileUsage,
          withLock: acquiredLock,
        })
      ).status,
    ).toBe(401);
    expect(retryPayments).not.toHaveBeenCalled();
    expect(reconcileUsage).not.toHaveBeenCalled();
  });

  it("runs bounded payment recovery before usage reconciliation", async () => {
    enableRecovery("12");
    const calls: string[] = [];
    const response = await handleManagedRecoveryRequest(request(), {
      withLock: acquiredLock,
      retryPayments: vi.fn(async (limit) => {
        calls.push(`payments:${limit}`);
        return { checked: 2, credited: 2, pending: 0 };
      }),
      reconcileUsage: vi.fn(async (limit) => {
        calls.push(`usage:${limit}`);
        return { checked: 3, finalized: 3, pending: 0, failed: 0 };
      }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      incomplete: false,
      payments: { checked: 2, credited: 2, pending: 0 },
      usage: { checked: 3, finalized: 3, pending: 0, failed: 0 },
    });
    expect(calls).toEqual(["payments:12", "usage:12"]);
  });

  it("returns accepted while durable work remains and never exposes thrown details", async () => {
    enableRecovery();
    const pending = await handleManagedRecoveryRequest(request(), {
      withLock: acquiredLock,
      retryPayments: async () => ({ checked: 1, credited: 0, pending: 1 }),
      reconcileUsage: async () => ({
        checked: 1,
        finalized: 0,
        pending: 1,
        failed: 0,
      }),
    });
    expect(pending.status).toBe(202);
    expect((await pending.json()).incomplete).toBe(true);

    const failure = await handleManagedRecoveryRequest(request(), {
      withLock: acquiredLock,
      retryPayments: async () => {
        throw new Error("private upstream response");
      },
    });
    expect(failure.status).toBe(503);
    expect(JSON.stringify(await failure.json())).not.toContain(
      "private upstream",
    );

    const lockFailure = await handleManagedRecoveryRequest(request(), {
      withLock: async () => {
        throw new Error("private database hostname");
      },
    });
    expect(lockFailure.status).toBe(503);
    expect(await lockFailure.json()).toEqual({
      error: "managed_recovery_failed",
    });
  });

  it("rejects non-POST requests", async () => {
    enableRecovery();
    expect(
      (await handleManagedRecoveryRequest(request(`Bearer ${secret}`, "GET")))
        .status,
    ).toBe(405);
  });

  it("rejects overlapping runs and releases the distributed lock after completion", async () => {
    enableRecovery();
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held = false;
    const distributedLock = async <T>(work: () => Promise<T>) => {
      if (held) return { acquired: false as const };
      held = true;
      try {
        return { acquired: true as const, value: await work() };
      } finally {
        held = false;
      }
    };
    const first = handleManagedRecoveryRequest(request(), {
      withLock: distributedLock,
      retryPayments: async () => {
        await blocked;
        return { checked: 0, credited: 0, pending: 0 };
      },
      reconcileUsage: async () => ({
        checked: 0,
        finalized: 0,
        pending: 0,
        failed: 0,
      }),
    });

    expect(
      (
        await handleManagedRecoveryRequest(request(), {
          withLock: distributedLock,
          retryPayments: async () => ({ checked: 0, credited: 0, pending: 0 }),
          reconcileUsage: async () => ({
            checked: 0,
            finalized: 0,
            pending: 0,
            failed: 0,
          }),
        })
      ).status,
    ).toBe(409);

    release();
    expect((await first).status).toBe(200);
    expect(
      (
        await handleManagedRecoveryRequest(request(), {
          withLock: distributedLock,
          retryPayments: async () => ({ checked: 0, credited: 0, pending: 0 }),
          reconcileUsage: async () => ({
            checked: 0,
            finalized: 0,
            pending: 0,
            failed: 0,
          }),
        })
      ).status,
    ).toBe(200);
  });
});

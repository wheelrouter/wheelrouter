import { describe, expect, it, vi } from "vitest";

import {
  runManagedRecoveryCli,
  type ManagedRecoveryCliDependencies,
} from "./managed-recovery-cli";

const payments = { checked: 1, credited: 1, pending: 0 };
const usage = { checked: 1, finalized: 1, pending: 0, failed: 0 };

function dependencies() {
  return {
    isManagedCoreConfigured: vi.fn(() => true),
    retryPayments: vi.fn(async () => payments),
    reconcileUsage: vi.fn(async () => usage),
    withLock: vi.fn<ManagedRecoveryCliDependencies["withLock"]>(async (work) => ({
      acquired: true as const,
      value: await work(),
    })),
  };
}

describe("managed recovery CLI execution", () => {
  it("runs payment and usage recovery only while the distributed lock is held", async () => {
    const events: string[] = [];
    const input = dependencies();
    input.withLock.mockImplementation(async (work) => {
      events.push("lock");
      const value = await work();
      events.push("unlock");
      return { acquired: true, value };
    });
    input.retryPayments.mockImplementation(async () => {
      events.push("payments");
      return payments;
    });
    input.reconcileUsage.mockImplementation(async () => {
      events.push("usage");
      return usage;
    });

    await expect(runManagedRecoveryCli(input)).resolves.toMatchObject({
      kind: "completed",
      exitCode: 0,
      incomplete: false,
    });
    expect(events).toEqual(["lock", "payments", "usage", "unlock"]);
  });

  it("returns incomplete nonzero without recovery work when the lock is owned", async () => {
    const input = dependencies();
    input.withLock.mockImplementation(async () => ({ acquired: false }));

    await expect(runManagedRecoveryCli(input)).resolves.toEqual({
      kind: "already_running",
      exitCode: 2,
      incomplete: true,
    });
    expect(input.retryPayments).not.toHaveBeenCalled();
    expect(input.reconcileUsage).not.toHaveBeenCalled();
  });

  it("fails closed when lock acquisition or release throws", async () => {
    const input = dependencies();
    input.withLock.mockRejectedValue(new Error("private lock detail"));

    await expect(runManagedRecoveryCli(input)).rejects.toThrow("private lock detail");
    expect(input.retryPayments).not.toHaveBeenCalled();
    expect(input.reconcileUsage).not.toHaveBeenCalled();
  });

  it("does not request a lock or run recovery without managed configuration", async () => {
    const input = dependencies();
    input.isManagedCoreConfigured.mockReturnValue(false);

    await expect(runManagedRecoveryCli(input)).resolves.toEqual({
      kind: "configuration_required",
      exitCode: 1,
    });
    expect(input.withLock).not.toHaveBeenCalled();
    expect(input.retryPayments).not.toHaveBeenCalled();
    expect(input.reconcileUsage).not.toHaveBeenCalled();
  });

  it.each([
    { paymentPending: 1, usagePending: 0, usageFailed: 0 },
    { paymentPending: 0, usagePending: 1, usageFailed: 0 },
    { paymentPending: 0, usagePending: 0, usageFailed: 1 },
  ])("keeps every pending or failed recovery result incomplete", async ({
    paymentPending,
    usagePending,
    usageFailed,
  }) => {
    const input = dependencies();
    input.retryPayments.mockResolvedValue({ ...payments, pending: paymentPending });
    input.reconcileUsage.mockResolvedValue({
      ...usage,
      pending: usagePending,
      failed: usageFailed,
    });

    await expect(runManagedRecoveryCli(input)).resolves.toMatchObject({
      kind: "completed",
      exitCode: 2,
      incomplete: true,
    });
  });
});

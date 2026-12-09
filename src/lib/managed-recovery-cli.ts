import type { ManagedRecoveryLockResult } from "./managed-recovery-lock.server";

type PaymentRecoveryResult = {
  checked: number;
  credited: number;
  pending: number;
};

type UsageRecoveryResult = {
  checked: number;
  finalized: number;
  pending: number;
  failed: number;
};

type RecoveryWorkResult = {
  payments: PaymentRecoveryResult;
  usage: UsageRecoveryResult;
};

export type ManagedRecoveryCliDependencies = {
  isManagedCoreConfigured: () => boolean;
  retryPayments: () => Promise<PaymentRecoveryResult>;
  reconcileUsage: () => Promise<UsageRecoveryResult>;
  withLock: (
    work: () => Promise<RecoveryWorkResult>,
  ) => Promise<ManagedRecoveryLockResult<RecoveryWorkResult>>;
};

export type ManagedRecoveryCliResult =
  | { kind: "configuration_required"; exitCode: 1 }
  | { kind: "already_running"; exitCode: 2; incomplete: true }
  | {
      kind: "completed";
      exitCode: 0 | 2;
      incomplete: boolean;
      payments: PaymentRecoveryResult;
      usage: UsageRecoveryResult;
    };

/**
 * Runs both manual recovery phases under the scheduler's distributed lock.
 * Lock acquisition/release failures deliberately propagate to the CLI's
 * fixed, non-sensitive failure boundary.
 */
export async function runManagedRecoveryCli(
  dependencies: ManagedRecoveryCliDependencies,
): Promise<ManagedRecoveryCliResult> {
  if (!dependencies.isManagedCoreConfigured()) {
    return { kind: "configuration_required", exitCode: 1 };
  }

  const locked = await dependencies.withLock(async () => {
    const payments = await dependencies.retryPayments();
    const usage = await dependencies.reconcileUsage();
    return { payments, usage };
  });
  if (!locked.acquired) {
    return { kind: "already_running", exitCode: 2, incomplete: true };
  }

  const { payments, usage } = locked.value;
  const incomplete =
    payments.pending > 0 || usage.pending > 0 || usage.failed > 0;
  return {
    kind: "completed",
    exitCode: incomplete ? 2 : 0,
    incomplete,
    payments,
    usage,
  };
}

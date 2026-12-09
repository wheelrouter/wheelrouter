import { createHash, timingSafeEqual } from "node:crypto";
import { readManagedRecoveryConfig } from "./managed-recovery-config";
import {
  withManagedRecoveryLock,
  type ManagedRecoveryLockResult,
} from "./managed-recovery-lock.server";

type RecoveryDependencies = {
  retryPayments?: (
    limit?: number,
  ) => Promise<{ checked: number; credited: number; pending: number }>;
  reconcileUsage?: (limit?: number) => Promise<{
    checked: number;
    finalized: number;
    pending: number;
    failed: number;
  }>;
  withLock?: <T>(
    work: () => Promise<T>,
  ) => Promise<ManagedRecoveryLockResult<T>>;
};

/** Authenticated scheduler target. It only repairs already-paid orders and
 * polls already-dispatched usage; it never creates a charge or replays inference. */
export async function handleManagedRecoveryRequest(
  request: Request,
  dependencies: RecoveryDependencies = {},
) {
  const headers = { "cache-control": "private, no-store" };
  if (request.method !== "POST")
    return Response.json(
      { error: "method_not_allowed" },
      { status: 405, headers },
    );
  let config;
  try {
    config = readManagedRecoveryConfig();
  } catch {
    return Response.json(
      { error: "managed_recovery_unavailable" },
      { status: 503, headers },
    );
  }
  if (!config.enabled) {
    return Response.json({ error: "not_found" }, { status: 404, headers });
  }
  if (!isAuthorized(request.headers.get("authorization"), config.secret)) {
    return Response.json({ error: "unauthorized" }, { status: 401, headers });
  }
  try {
    const lock = await (dependencies.withLock ?? withManagedRecoveryLock)(
      async () => {
        const retryPayments =
          dependencies.retryPayments ??
          (await import("./payment-order.server"))
            .retryPendingNativeCreditOrders;
        const reconcileUsage =
          dependencies.reconcileUsage ??
          (await import("./sub2api-managed-reconciliation.server"))
            .reconcilePendingManagedUsage;
        const payments = await retryPayments(config.batchLimit);
        const usage = await reconcileUsage(config.batchLimit);
        return { payments, usage };
      },
    );
    if (!lock.acquired) {
      return Response.json(
        { error: "recovery_already_running" },
        { status: 409, headers },
      );
    }
    const { payments, usage } = lock.value;
    const incomplete =
      payments.pending > 0 || usage.pending > 0 || usage.failed > 0;
    return Response.json(
      { incomplete, payments, usage },
      { status: incomplete ? 202 : 200, headers },
    );
  } catch {
    return Response.json(
      { error: "managed_recovery_failed" },
      { status: 503, headers },
    );
  }
}

function isAuthorized(
  header: string | null,
  configuredSecret: string | undefined,
) {
  const expected = configuredSecret?.trim();
  const presented = header?.startsWith("Bearer ") ? header.slice(7) : "";
  if (!expected || expected.length < 32 || !presented) return false;
  return timingSafeEqual(
    createHash("sha256").update(presented).digest(),
    createHash("sha256").update(expected).digest(),
  );
}

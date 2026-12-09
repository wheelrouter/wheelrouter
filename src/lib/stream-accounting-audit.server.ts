import { and, asc, eq, isNull, lte, or } from "drizzle-orm";

import { db } from "#/db";
import { usageEvent } from "#/db/schema";
import { currentUsageLedgerScope } from "#/lib/usage-ledger-scope.server";

const LEGACY_PENDING_ERROR = "stream_accounting_pending";

export async function auditOldPendingStreamingUsage(input: {
  before: Date;
  limit?: number;
}) {
  if (!Number.isFinite(input.before.getTime())) {
    throw new Error("Streaming audit cutoff must be a valid date.");
  }

  const limit = Math.max(1, Math.min(500, Math.floor(input.limit ?? 100)));
  const candidates = await db
    .select({
      createdAt: usageEvent.createdAt,
      id: usageEvent.id,
      providerRequestId: usageEvent.providerRequestId,
    })
    .from(usageEvent)
    .where(
      and(
        currentUsageLedgerScope(),
        eq(usageEvent.streamed, true),
        or(
          eq(usageEvent.streamAccountingState, "pending"),
          and(
            isNull(usageEvent.streamAccountingState),
            eq(usageEvent.errorMessage, LEGACY_PENDING_ERROR),
          ),
        ),
        lte(usageEvent.createdAt, input.before),
      ),
    )
    .orderBy(asc(usageEvent.createdAt), asc(usageEvent.id))
    .limit(limit);

  return { candidates, scanned: candidates.length };
}

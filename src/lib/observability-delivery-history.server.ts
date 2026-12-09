import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";

import { db } from "#/db";
import { observabilityDeliveryEvent } from "#/db/schema";

const DELIVERY_HISTORY_LIMIT = 100;
const deliveryErrorCodes = [
  "network",
  "rejected",
  "timeout",
  "unknown",
] as const;

export type ObservabilityDeliveryHistoryStatus = "delivered" | "failed";
export type ObservabilityDeliveryHistoryErrorCode =
  (typeof deliveryErrorCodes)[number];

type DeliveryHistoryRecord = {
  attemptCount: number;
  destinationId: string;
  errorCode: ObservabilityDeliveryHistoryErrorCode | null;
  id: string;
  occurredAt: Date;
  status: ObservabilityDeliveryHistoryStatus;
  userId: string;
  workspaceId: string;
};

type DeliveryHistoryRow = Pick<
  DeliveryHistoryRecord,
  "attemptCount" | "errorCode" | "id" | "status"
> & { occurredAt: Date | string };

type DestinationScope = {
  destinationId: string;
  userId: string;
  workspaceId?: string;
};

export type ObservabilityDeliveryHistoryTransaction = {
  countForDestination(destinationId: string): Promise<number>;
  deleteByIds(destinationId: string, ids: string[]): Promise<void>;
  destinationIsOwnedAndActive(scope: DestinationScope): Promise<boolean>;
  insert(record: DeliveryHistoryRecord): Promise<void>;
  listForDestination(input: {
    destinationId: string;
    limit: number;
    offset: number;
  }): Promise<DeliveryHistoryRow[]>;
  lockDestination(destinationId: string): Promise<void>;
  listIdsAfterRetentionLimit(
    destinationId: string,
    retentionLimit: number,
  ): Promise<string[]>;
};

export type ObservabilityDeliveryHistoryPersistence = {
  transaction<T>(
    operation: (
      transaction: ObservabilityDeliveryHistoryTransaction,
    ) => Promise<T>,
    options?: { readOnly?: boolean },
  ): Promise<T>;
};

export type RecordObservabilityDeliveryHistoryInput = {
  attemptCount: number;
  destinationId: string;
  errorCode?: ObservabilityDeliveryHistoryErrorCode;
  occurredAt?: Date;
  status: ObservabilityDeliveryHistoryStatus;
  userId: string;
  workspaceId: string;
};

export async function recordObservabilityDeliveryHistory(
  input: RecordObservabilityDeliveryHistoryInput,
  persistence: ObservabilityDeliveryHistoryPersistence = drizzleObservabilityDeliveryHistoryPersistence,
): Promise<boolean> {
  const record = normalizeRecord(input);

  return persistence.transaction(async (transaction) => {
    await transaction.lockDestination(record.destinationId);
    if (!(await transaction.destinationIsOwnedAndActive(record))) return false;

    await transaction.insert(record);
    const staleIds = await transaction.listIdsAfterRetentionLimit(
      record.destinationId,
      DELIVERY_HISTORY_LIMIT,
    );
    if (staleIds.length > 0) {
      await transaction.deleteByIds(record.destinationId, staleIds);
    }
    return true;
  });
}

export async function listObservabilityDeliveryHistoryForUser(
  userId: string,
  input: {
    destinationId: string;
    limit?: number;
    offset?: number;
    workspaceId?: string;
  },
  persistence: ObservabilityDeliveryHistoryPersistence = drizzleObservabilityDeliveryHistoryPersistence,
) {
  assertNonEmptyId(userId, "userId");
  assertNonEmptyId(input.destinationId, "destinationId");
  if (input.workspaceId !== undefined) {
    assertNonEmptyId(input.workspaceId, "workspaceId");
  }

  const limit = clampInteger(input.limit, 50, 1, 100);
  const offset = clampInteger(input.offset, 0, 0, Number.MAX_SAFE_INTEGER);
  const scope = {
    destinationId: input.destinationId,
    userId,
    workspaceId: input.workspaceId,
  };

  return persistence.transaction(
    async (transaction) => {
      if (!(await transaction.destinationIsOwnedAndActive(scope))) return null;

      const [totalCount, rows] = await Promise.all([
        transaction.countForDestination(input.destinationId),
        transaction.listForDestination({
          destinationId: input.destinationId,
          limit,
          offset,
        }),
      ]);

      return {
        data: rows.map((row) => ({
          attempt_count: row.attemptCount,
          error_code: row.errorCode,
          occurred_at: serializeOccurredAt(row.occurredAt),
          status: row.status,
        })),
        has_more: offset + rows.length < totalCount,
        limit,
        object: "observability_delivery_history" as const,
        offset,
        total_count: totalCount,
      };
    },
    { readOnly: true },
  );
}

const drizzleObservabilityDeliveryHistoryPersistence: ObservabilityDeliveryHistoryPersistence =
  {
    transaction(operation, options) {
      return db.transaction(
        async (databaseTransaction) =>
          operation(createDrizzleTransaction(databaseTransaction)),
        options?.readOnly ? { accessMode: "read only" } : undefined,
      );
    },
  };

type DrizzleTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

function createDrizzleTransaction(
  transaction: DrizzleTransaction,
): ObservabilityDeliveryHistoryTransaction {
  return {
    async countForDestination(destinationId) {
      const result = await transaction.execute<{ count: string }>(sql`
        SELECT count(*)::text AS count
        FROM observability_delivery_event
        WHERE destination_id = ${destinationId}
      `);
      return Number.parseInt(result.rows[0]?.count ?? "0", 10);
    },
    async deleteByIds(destinationId, ids) {
      if (ids.length === 0) return;
      await transaction.execute(sql`
        DELETE FROM observability_delivery_event
        WHERE destination_id = ${destinationId}
          AND id IN (${sql.join(
            ids.map((id) => sql`${id}`),
            sql`, `,
          )})
      `);
    },
    async destinationIsOwnedAndActive(scope) {
      const workspaceFilter = scope.workspaceId
        ? sql`AND workspace_id = ${scope.workspaceId}`
        : sql``;
      const result = await transaction.execute<{ owned: boolean }>(sql`
        SELECT true AS owned
        FROM observability_destination
        WHERE id = ${scope.destinationId}
          AND user_id = ${scope.userId}
          ${workspaceFilter}
          AND deleted_at IS NULL
        LIMIT 1
      `);
      return result.rows[0]?.owned === true;
    },
    async insert(record) {
      await transaction.insert(observabilityDeliveryEvent).values(record);
    },
    async listForDestination({ destinationId, limit, offset }) {
      const result = await transaction.execute<{
        attemptCount: number;
        errorCode: ObservabilityDeliveryHistoryErrorCode | null;
        id: string;
        occurredAt: string;
        status: ObservabilityDeliveryHistoryStatus;
      }>(sql`
        SELECT
          id,
          status,
          error_code AS "errorCode",
          attempt_count AS "attemptCount",
          occurred_at AS "occurredAt"
        FROM observability_delivery_event
        WHERE destination_id = ${destinationId}
        ORDER BY occurred_at DESC, id DESC
        LIMIT ${limit}
        OFFSET ${offset}
      `);
      return result.rows;
    },
    async lockDestination(destinationId) {
      await transaction.execute(sql`
        SELECT pg_advisory_xact_lock(
          hashtextextended(${"observability-delivery-history:" + destinationId}, 0)
        )
      `);
    },
    async listIdsAfterRetentionLimit(destinationId, retentionLimit) {
      const result = await transaction.execute<{ id: string }>(sql`
        SELECT id
        FROM observability_delivery_event
        WHERE destination_id = ${destinationId}
        ORDER BY occurred_at DESC, id DESC
        OFFSET ${retentionLimit}
      `);
      return result.rows.map((row) => row.id);
    },
  };
}

function normalizeRecord(
  input: RecordObservabilityDeliveryHistoryInput,
): DeliveryHistoryRecord {
  assertNonEmptyId(input.destinationId, "destinationId");
  assertNonEmptyId(input.userId, "userId");
  assertNonEmptyId(input.workspaceId, "workspaceId");
  if (input.status !== "delivered" && input.status !== "failed") {
    throw new TypeError("Unsupported observability delivery status.");
  }
  if (
    !Number.isInteger(input.attemptCount) ||
    input.attemptCount < 1 ||
    input.attemptCount > 3
  ) {
    throw new TypeError(
      "Observability delivery attemptCount must be an integer from 1 to 3.",
    );
  }
  if (
    input.errorCode !== undefined &&
    !deliveryErrorCodes.includes(input.errorCode)
  ) {
    throw new TypeError("Unsupported observability delivery error code.");
  }
  if (input.status === "delivered" && input.errorCode !== undefined) {
    throw new TypeError("Successful delivery cannot include an error code.");
  }

  const occurredAt = input.occurredAt ?? new Date();
  if (!(occurredAt instanceof Date) || Number.isNaN(occurredAt.getTime())) {
    throw new TypeError(
      "Observability delivery occurredAt must be a valid Date.",
    );
  }

  return {
    attemptCount: input.attemptCount,
    destinationId: input.destinationId,
    errorCode:
      input.status === "failed" ? (input.errorCode ?? "unknown") : null,
    id: randomUUID(),
    occurredAt,
    status: input.status,
    userId: input.userId,
    workspaceId: input.workspaceId,
  };
}

function assertNonEmptyId(value: string, field: string) {
  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError(
      `Observability delivery ${field} must be a non-empty string.`,
    );
  }
}

function serializeOccurredAt(value: Date | string) {
  const serialized =
    typeof value === "string" && !/(?:z|[+-]\d\d(?::?\d\d)?)$/i.test(value)
      ? `${value.replace(" ", "T")}Z`
      : value;
  const date = serialized instanceof Date ? serialized : new Date(serialized);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid observability delivery history timestamp.");
  }
  return date.toISOString();
}

function clampInteger(
  value: number | undefined,
  fallback: number,
  minimum: number,
  maximum: number,
) {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(maximum, Math.max(minimum, Math.trunc(value)));
}

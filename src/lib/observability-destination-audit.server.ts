import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";

import { db } from "#/db";
import { observabilityDestinationAuditEvent } from "#/db/schema";

const auditActions = ["created", "enabled", "disabled", "deleted"] as const;

export type ObservabilityDestinationAuditAction = (typeof auditActions)[number];

export type RecordObservabilityDestinationAuditEventInput = {
  action: ObservabilityDestinationAuditAction;
  destinationId: string;
  occurredAt?: Date;
  workspaceId: string;
};

type ObservabilityDestinationAuditRecord = {
  action: ObservabilityDestinationAuditAction;
  actorUserId: string;
  destinationId: string;
  id: string;
  occurredAt: Date;
  workspaceId: string;
};

type ObservabilityDestinationAuditRow = {
  action: ObservabilityDestinationAuditAction;
  actorUserId: string | null;
  destinationId: string;
  occurredAt: Date | string;
};

export type ObservabilityDestinationAuditReadTransaction = {
  countForWorkspace(input: ObservabilityDestinationAuditFilters): Promise<number>;
  listForWorkspace(input: {
    action?: ObservabilityDestinationAuditAction;
    destinationId?: string;
    limit: number;
    offset: number;
    workspaceId: string;
  }): Promise<ObservabilityDestinationAuditRow[]>;
};

type ObservabilityDestinationAuditFilters = {
  action?: ObservabilityDestinationAuditAction;
  destinationId?: string;
  workspaceId: string;
};

export type ObservabilityDestinationAuditReadPersistence = {
  transaction<T>(
    operation: (
      transaction: ObservabilityDestinationAuditReadTransaction,
    ) => Promise<T>,
    options: { readOnly: true },
  ): Promise<T>;
};

export type ObservabilityDestinationAuditDependencies = {
  createId(): string;
  insert(record: ObservabilityDestinationAuditRecord): Promise<void>;
  now(): Date;
};

const drizzleObservabilityDestinationAuditDependencies: ObservabilityDestinationAuditDependencies =
  {
    createId: randomUUID,
    async insert(record) {
      await db.insert(observabilityDestinationAuditEvent).values(record);
    },
    now: () => new Date(),
  };

export async function recordObservabilityDestinationAuditEventForUserWithDependencies(
  actorUserId: string,
  input: RecordObservabilityDestinationAuditEventInput,
  dependencies: ObservabilityDestinationAuditDependencies,
): Promise<{ id: string }> {
  const record = normalizeAuditRecord(actorUserId, input, dependencies);

  try {
    await dependencies.insert(record);
  } catch {
    throw new Error("Unable to record observability destination audit event.");
  }

  return { id: record.id };
}

export async function recordObservabilityDestinationAuditEventForUser(
  actorUserId: string,
  input: RecordObservabilityDestinationAuditEventInput,
): Promise<{ id: string }> {
  return recordObservabilityDestinationAuditEventForUserWithDependencies(
    actorUserId,
    input,
    drizzleObservabilityDestinationAuditDependencies,
  );
}

export async function listObservabilityDestinationAuditEvents(
  input: {
    action?: ObservabilityDestinationAuditAction;
    destinationId?: string;
    limit?: number;
    offset?: number;
    workspaceId: string;
  },
  persistence: ObservabilityDestinationAuditReadPersistence = drizzleObservabilityDestinationAuditReadPersistence,
) {
  const workspaceId = normalizeId(input.workspaceId);
  if (!workspaceId) {
    throw new TypeError("workspaceId must be a non-empty string.");
  }

  const destinationId =
    input.destinationId === undefined
      ? undefined
      : normalizeId(input.destinationId);
  if (input.destinationId !== undefined && !destinationId) {
    throw new TypeError("destinationId must be a non-empty string.");
  }

  if (input.action !== undefined && !isAuditAction(input.action)) {
    throw new TypeError("action must be a supported audit action.");
  }
  const action = input.action;

  const limit = validatePaginationInteger("limit", input.limit ?? 25, 1, 100);
  const offset = validatePaginationInteger(
    "offset",
    input.offset ?? 0,
    0,
    Number.MAX_SAFE_INTEGER,
  );

  return persistence.transaction(
    async (transaction) => {
      const filters = { action, destinationId, workspaceId };
      const [totalCount, rows] = await Promise.all([
        transaction.countForWorkspace(filters),
        transaction.listForWorkspace({ ...filters, limit, offset }),
      ]);

      return {
        data: rows.map((row) => ({
          action: row.action,
          actor_user_id: row.actorUserId,
          destination_id: row.destinationId,
          occurred_at: serializeOccurredAt(row.occurredAt),
        })),
        has_more: offset + rows.length < totalCount,
        limit,
        object: "observability_destination_audit_events" as const,
        offset,
        total_count: totalCount,
      };
    },
    { readOnly: true },
  );
}

const drizzleObservabilityDestinationAuditReadPersistence: ObservabilityDestinationAuditReadPersistence =
  {
    transaction(operation, options) {
      return db.transaction(
        async (databaseTransaction) =>
          operation(createDrizzleReadTransaction(databaseTransaction)),
        options.readOnly ? { accessMode: "read only" } : undefined,
      );
    },
  };

type DrizzleTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

function createDrizzleReadTransaction(
  transaction: DrizzleTransaction,
): ObservabilityDestinationAuditReadTransaction {
  return {
    async countForWorkspace(filters) {
      const result = await transaction.execute<{ count: string }>(sql`
        SELECT count(*)::text AS count
        FROM observability_destination_audit_event
        WHERE ${buildAuditEventPredicates(filters)}
      `);
      return Number.parseInt(result.rows[0]?.count ?? "0", 10);
    },
    async listForWorkspace({ action, destinationId, limit, offset, workspaceId }) {
      const result = await transaction.execute<ObservabilityDestinationAuditRow>(sql`
        SELECT
          action,
          actor_user_id AS "actorUserId",
          destination_id AS "destinationId",
          occurred_at AS "occurredAt"
        FROM observability_destination_audit_event
        WHERE ${buildAuditEventPredicates({ action, destinationId, workspaceId })}
        ORDER BY occurred_at DESC, id DESC
        LIMIT ${limit}
        OFFSET ${offset}
      `);
      return result.rows;
    },
  };
}

function buildAuditEventPredicates({
  action,
  destinationId,
  workspaceId,
}: ObservabilityDestinationAuditFilters) {
  const predicates = [sql`workspace_id = ${workspaceId}`];
  if (destinationId !== undefined) {
    predicates.push(sql`destination_id = ${destinationId}`);
  }
  if (action !== undefined) {
    predicates.push(sql`action = ${action}`);
  }
  return sql.join(predicates, sql` AND `);
}

function normalizeAuditRecord(
  actorUserId: string,
  input: RecordObservabilityDestinationAuditEventInput,
  dependencies: Pick<ObservabilityDestinationAuditDependencies, "createId" | "now">,
): ObservabilityDestinationAuditRecord {
  const normalizedActorUserId = normalizeId(actorUserId);
  const destinationId = normalizeId(input.destinationId);
  const workspaceId = normalizeId(input.workspaceId);
  const occurredAt = input.occurredAt ?? dependencies.now();

  if (
    !normalizedActorUserId ||
    !destinationId ||
    !workspaceId ||
    !auditActions.includes(input.action) ||
    !isValidDate(occurredAt)
  ) {
    throw new Error("Invalid observability destination audit event.");
  }

  return {
    action: input.action,
    actorUserId: normalizedActorUserId,
    destinationId,
    id: dependencies.createId(),
    occurredAt,
    workspaceId,
  };
}

function normalizeId(value: string): string {
  return typeof value === "string" ? value.trim() : "";
}

function isAuditAction(value: unknown): value is ObservabilityDestinationAuditAction {
  return auditActions.includes(value as ObservabilityDestinationAuditAction);
}

function isValidDate(value: Date): boolean {
  return value instanceof Date && Number.isFinite(value.getTime());
}

function serializeOccurredAt(value: Date | string): string {
  const serialized =
    typeof value === "string" && !/(?:z|[+-]\d\d(?::?\d\d)?)$/i.test(value)
      ? `${value.replace(" ", "T")}Z`
      : value;
  const date = serialized instanceof Date ? serialized : new Date(serialized);
  if (!isValidDate(date)) {
    throw new Error("Invalid observability destination audit timestamp.");
  }
  return date.toISOString();
}

function validatePaginationInteger(
  field: "limit" | "offset",
  value: number,
  minimum: number,
  maximum: number,
): number {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new TypeError(
      `${field} must be an integer from ${minimum} to ${maximum}.`,
    );
  }
  return value;
}

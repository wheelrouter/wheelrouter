import { describe, expect, it, vi } from "vitest";

vi.mock("#/db/schema", () => ({
  observabilityDestinationAuditEvent: {},
}));

import {
  listObservabilityDestinationAuditEvents,
  recordObservabilityDestinationAuditEventForUserWithDependencies,
  type ObservabilityDestinationAuditDependencies,
  type ObservabilityDestinationAuditReadPersistence,
  type ObservabilityDestinationAuditReadTransaction,
} from "./observability-destination-audit.server";

function createDependencies(
  overrides: Partial<ObservabilityDestinationAuditDependencies> = {},
) {
  const dependencies: ObservabilityDestinationAuditDependencies = {
    createId: vi.fn(() => "audit-event-1"),
    insert: vi.fn().mockResolvedValue(undefined),
    now: vi.fn(() => new Date("2026-09-24T15:30:00.000Z")),
    ...overrides,
  };
  return dependencies;
}

function createReadPersistence(
  overrides: Partial<ObservabilityDestinationAuditReadTransaction> = {},
) {
  const transaction: ObservabilityDestinationAuditReadTransaction = {
    countForWorkspace: vi.fn().mockResolvedValue(0),
    listForWorkspace: vi.fn().mockResolvedValue([]),
    ...overrides,
  };
  const persistence: ObservabilityDestinationAuditReadPersistence = {
    transaction: vi.fn(async (operation) => operation(transaction)),
  };
  return { persistence, transaction };
}

describe("recordObservabilityDestinationAuditEventForUserWithDependencies", () => {
  it.each(["created", "enabled", "disabled", "deleted"] as const)(
    "records the bounded %s audit projection",
    async (action) => {
      const dependencies = createDependencies();

      await expect(
        recordObservabilityDestinationAuditEventForUserWithDependencies(
          " actor-1 ",
          {
            action,
            destinationId: " destination-1 ",
            workspaceId: " workspace-1 ",
            ...({
              config: { signing_secret: "must-not-be-stored" },
              headers: { authorization: "must-not-be-stored" },
              model: "must-not-be-stored",
              payload: "must-not-be-stored",
              rawError: "must-not-be-stored",
              url: "https://private.invalid",
            } as object),
          },
          dependencies,
        ),
      ).resolves.toEqual({ id: "audit-event-1" });

      expect(dependencies.insert).toHaveBeenCalledWith({
        action,
        actorUserId: "actor-1",
        destinationId: "destination-1",
        id: "audit-event-1",
        occurredAt: new Date("2026-09-24T15:30:00.000Z"),
        workspaceId: "workspace-1",
      });
    },
  );

  it("uses an explicitly supplied occurrence time", async () => {
    const dependencies = createDependencies();
    const occurredAt = new Date("2026-09-24T15:35:00.000Z");

    await recordObservabilityDestinationAuditEventForUserWithDependencies(
      "actor-1",
      {
        action: "enabled",
        destinationId: "destination-1",
        occurredAt,
        workspaceId: "workspace-1",
      },
      dependencies,
    );

    expect(dependencies.now).not.toHaveBeenCalled();
    expect(dependencies.insert).toHaveBeenCalledWith(
      expect.objectContaining({ occurredAt }),
    );
  });

  it.each([
    ["actor user ID", "", "destination-1", "workspace-1"],
    ["destination ID", "actor-1", "   ", "workspace-1"],
    ["workspace ID", "actor-1", "destination-1", "\t"],
  ])("rejects an empty %s before persistence", async (_label, actorUserId, destinationId, workspaceId) => {
    const dependencies = createDependencies();

    await expect(
      recordObservabilityDestinationAuditEventForUserWithDependencies(
        actorUserId,
        { action: "created", destinationId, workspaceId },
        dependencies,
      ),
    ).rejects.toThrow("Invalid observability destination audit event.");
    expect(dependencies.insert).not.toHaveBeenCalled();
  });

  it("rejects an invalid runtime action and timestamp", async () => {
    const dependencies = createDependencies();

    await expect(
      recordObservabilityDestinationAuditEventForUserWithDependencies(
        "actor-1",
        {
          action: "renamed",
          destinationId: "destination-1",
          occurredAt: new Date(Number.NaN),
          workspaceId: "workspace-1",
        } as never,
        dependencies,
      ),
    ).rejects.toThrow("Invalid observability destination audit event.");
    expect(dependencies.insert).not.toHaveBeenCalled();
  });

  it("returns a fixed safe persistence error without leaking input", async () => {
    const dependencies = createDependencies({
      insert: vi.fn().mockRejectedValue(
        new Error("https://private.invalid signing_secret=super-secret"),
      ),
    });

    const operation = recordObservabilityDestinationAuditEventForUserWithDependencies(
      "actor-1",
      {
        action: "deleted",
        destinationId: "destination-private",
        workspaceId: "workspace-private",
      },
      dependencies,
    );

    await expect(operation).rejects.toThrow(
      "Unable to record observability destination audit event.",
    );
    await expect(operation).rejects.not.toThrow(/private|secret/i);
  });
});

describe("listObservabilityDestinationAuditEvents", () => {
  it("returns the bounded audit projection in a read-only transaction", async () => {
    const occurredAt = "2026-09-24 15:35:00";
    const { persistence, transaction } = createReadPersistence({
      countForWorkspace: vi.fn().mockResolvedValue(4),
      listForWorkspace: vi.fn().mockResolvedValue([
        {
          action: "disabled",
          actorUserId: null,
          destinationId: "destination-1",
          occurredAt,
          ...({
            config: { signing_secret: "must-not-be-returned" },
            headers: { authorization: "must-not-be-returned" },
            model: "must-not-be-returned",
            payload: "must-not-be-returned",
            rawError: "must-not-be-returned",
            url: "https://private.invalid",
          } as object),
        },
      ]),
    });

    await expect(
      listObservabilityDestinationAuditEvents(
        { workspaceId: " workspace-1 ", limit: 1, offset: 2 },
        persistence,
      ),
    ).resolves.toEqual({
      data: [
        {
          action: "disabled",
          actor_user_id: null,
          destination_id: "destination-1",
          occurred_at: "2026-09-24T15:35:00.000Z",
        },
      ],
      has_more: true,
      limit: 1,
      object: "observability_destination_audit_events",
      offset: 2,
      total_count: 4,
    });
    expect(transaction.countForWorkspace).toHaveBeenCalledWith({
      action: undefined,
      destinationId: undefined,
      workspaceId: "workspace-1",
    });
    expect(transaction.listForWorkspace).toHaveBeenCalledWith({
      action: undefined,
      destinationId: undefined,
      limit: 1,
      offset: 2,
      workspaceId: "workspace-1",
    });
    expect(persistence.transaction).toHaveBeenCalledWith(expect.any(Function), {
      readOnly: true,
    });
  });

  it("defaults to limit 25 and offset 0", async () => {
    const { persistence, transaction } = createReadPersistence();

    const result = await listObservabilityDestinationAuditEvents(
      { workspaceId: "workspace-1" },
      persistence,
    );

    expect(result).toMatchObject({ limit: 25, offset: 0 });
    expect(transaction.listForWorkspace).toHaveBeenCalledWith({
      action: undefined,
      destinationId: undefined,
      limit: 25,
      offset: 0,
      workspaceId: "workspace-1",
    });
  });

  it("normalizes and applies destination and action filters to count and list", async () => {
    const { persistence, transaction } = createReadPersistence();

    await listObservabilityDestinationAuditEvents(
      {
        action: "disabled",
        destinationId: " destination-1 ",
        workspaceId: "workspace-1",
      },
      persistence,
    );

    expect(transaction.countForWorkspace).toHaveBeenCalledWith({
      action: "disabled",
      destinationId: "destination-1",
      workspaceId: "workspace-1",
    });
    expect(transaction.listForWorkspace).toHaveBeenCalledWith({
      action: "disabled",
      destinationId: "destination-1",
      limit: 25,
      offset: 0,
      workspaceId: "workspace-1",
    });
  });

  it.each(["", "   "])(
    "rejects empty destination filter %j before opening a transaction",
    async (destinationId) => {
      const { persistence } = createReadPersistence();

      await expect(
        listObservabilityDestinationAuditEvents(
          { destinationId, workspaceId: "workspace-1" },
          persistence,
        ),
      ).rejects.toThrow("destinationId");
      expect(persistence.transaction).not.toHaveBeenCalled();
    },
  );

  it("rejects an invalid action filter before opening a transaction", async () => {
    const { persistence } = createReadPersistence();

    await expect(
      listObservabilityDestinationAuditEvents(
        { action: "renamed", workspaceId: "workspace-1" } as never,
        persistence,
      ),
    ).rejects.toThrow("action");
    expect(persistence.transaction).not.toHaveBeenCalled();
  });

  it.each(["", "   "])(
    "rejects empty workspace scope %j before opening a transaction",
    async (workspaceId) => {
      const { persistence } = createReadPersistence();

      await expect(
        listObservabilityDestinationAuditEvents({ workspaceId }, persistence),
      ).rejects.toThrow("workspaceId");
      expect(persistence.transaction).not.toHaveBeenCalled();
    },
  );

  it.each([
    [{ limit: 0 }, "limit"],
    [{ limit: 101 }, "limit"],
    [{ limit: 1.5 }, "limit"],
    [{ offset: -1 }, "offset"],
    [{ offset: 1.5 }, "offset"],
  ] as const)("rejects invalid pagination %o", async (pagination, field) => {
    const { persistence } = createReadPersistence();

    await expect(
      listObservabilityDestinationAuditEvents(
        { workspaceId: "workspace-1", ...pagination },
        persistence,
      ),
    ).rejects.toThrow(field);
    expect(persistence.transaction).not.toHaveBeenCalled();
  });

  it("computes has_more from the returned page", async () => {
    const { persistence } = createReadPersistence({
      countForWorkspace: vi.fn().mockResolvedValue(1),
      listForWorkspace: vi.fn().mockResolvedValue([]),
    });

    await expect(
      listObservabilityDestinationAuditEvents(
        { workspaceId: "workspace-1", offset: 1 },
        persistence,
      ),
    ).resolves.toMatchObject({ has_more: false, total_count: 1 });
  });
});

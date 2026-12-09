import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const database = vi.hoisted(() => {
  const selectResults: Array<Array<unknown>> = [];

  const select = vi.fn(() => {
    const query = {
      from: vi.fn(),
      innerJoin: vi.fn(),
      limit: vi.fn(() => Promise.resolve(selectResults.shift() ?? [])),
      where: vi.fn(),
    };

    query.from.mockReturnValue(query);
    query.innerJoin.mockReturnValue(query);
    query.where.mockReturnValue(query);
    return query;
  });

  return {
    db: { select },
    queue(...results: Array<Array<unknown>>) {
      selectResults.push(...results);
    },
    reset() {
      select.mockClear();
      selectResults.length = 0;
    },
  };
});

vi.mock("#/db", () => ({ db: database.db }));

import {
  WORKSPACE_ROLES,
  getOpenRouterWorkspaceForUser,
  normalizeEmail,
  normalizeInviteRole,
  normalizeMemberUserIds,
  normalizeStoredRole,
  normalizeWorkspaceInput,
  requireWorkspaceCapabilityForUser,
  resolveWorkspaceCapabilityRoleForUser,
} from "#/lib/workspaces.server";

const originalDeveloperBillingFlag =
  process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED;

afterEach(() => {
  database.reset();
  if (originalDeveloperBillingFlag === undefined) {
    delete process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED;
  } else {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED =
      originalDeveloperBillingFlag;
  }
});

function workspaceRow(ownerId = "owner-user") {
  return {
    createdAt: new Date("2026-09-26T00:00:00.000Z"),
    createdBy: ownerId,
    dailyBudgetMicroUsd: null,
    defaultImageModel: null,
    defaultProviderSort: null,
    defaultTextModel: null,
    description: null,
    id: "workspace-1",
    ioLoggingApiKeyIds: null,
    ioLoggingSamplingRatePpm: 0,
    isDataDiscountLoggingEnabled: false,
    isObservabilityBroadcastEnabled: false,
    isObservabilityIoLoggingEnabled: false,
    lifetimeBudgetMicroUsd: null,
    monthlyBudgetMicroUsd: null,
    name: "Workspace One",
    slug: "workspace-one",
    updatedAt: null,
    userId: ownerId,
    weeklyBudgetMicroUsd: null,
  };
}

function queuePersistedRole(role: string) {
  const row = workspaceRow();
  database.queue([], [{ row }], [{ role }]);
  return row;
}

describe("OpenRouter workspace input normalization", () => {
  it("accepts the official create workspace shape and stores sampling deterministically", () => {
    const result = normalizeWorkspaceInput(
      {
        default_provider_sort: "price",
        default_text_model: "openai/gpt-4.1-mini",
        description: "Production environment",
        io_logging_api_key_ids: [123, 456],
        io_logging_sampling_rate: 0.25,
        is_data_discount_logging_enabled: true,
        is_observability_broadcast_enabled: false,
        is_observability_io_logging_enabled: true,
        name: " Production ",
        slug: "production",
      },
      { requireNameAndSlug: true },
    );

    expect(result).toEqual({
      value: {
        defaultProviderSort: "price",
        defaultTextModel: "openai/gpt-4.1-mini",
        description: "Production environment",
        ioLoggingApiKeyIds: "[123,456]",
        ioLoggingSamplingRatePpm: 250000,
        isDataDiscountLoggingEnabled: true,
        isObservabilityBroadcastEnabled: false,
        isObservabilityIoLoggingEnabled: true,
        name: "Production",
        slug: "production",
      },
    });
  });

  it("rejects slugs and provider sorts that would drift from OpenRouter contracts", () => {
    expect(
      normalizeWorkspaceInput(
        { name: "Prod", slug: "Bad Slug" },
        { requireNameAndSlug: true },
      ),
    ).toEqual({
      error: "Workspace slug must use lowercase letters, numbers, and hyphens.",
    });

    expect(
      normalizeWorkspaceInput(
        { default_provider_sort: "random" },
        { requireNameAndSlug: false },
      ),
    ).toEqual({
      error:
        "Default provider sort must be price, throughput, latency, or exacto.",
    });
  });

  it("deduplicates member ids while keeping external identity strings", () => {
    expect(normalizeMemberUserIds([" user_1 ", "user_2", "user_1"])).toEqual({
      value: ["user_1", "user_2"],
    });
  });
});

describe("workspace member role + invite normalization", () => {
  it("pins the supported role set (owner/admin/member/viewer)", () => {
    expect([...WORKSPACE_ROLES]).toEqual([
      "owner",
      "admin",
      "member",
      "viewer",
    ]);
  });

  it("lowercases and validates invite emails", () => {
    expect(normalizeEmail("  Person@Example.COM ")).toEqual({
      value: "person@example.com",
    });
    expect(normalizeEmail("not-an-email")).toEqual({
      error: "email must be a valid email address.",
    });
    expect(normalizeEmail(42)).toEqual({ error: "email must be a string." });
  });

  it("defaults invite role to member and forbids escalating to owner", () => {
    expect(normalizeInviteRole(undefined)).toEqual({ value: "member" });
    expect(normalizeInviteRole("")).toEqual({ value: "member" });
    expect(normalizeInviteRole("admin")).toEqual({ value: "admin" });
    expect(normalizeInviteRole("viewer")).toEqual({ value: "viewer" });
    expect(normalizeInviteRole("owner")).toEqual({
      error: "role must be admin, member, or viewer.",
    });
    expect(normalizeInviteRole("superuser")).toEqual({
      error: "role must be admin, member, or viewer.",
    });
  });

  it("fails closed for unknown persisted roles", () => {
    expect(normalizeStoredRole("owner")).toBe("owner");
    expect(normalizeStoredRole("admin")).toBe("admin");
    expect(normalizeStoredRole("member")).toBe("member");
    expect(normalizeStoredRole("viewer")).toBe("viewer");
    expect(normalizeStoredRole("developer")).toBeNull();
    expect(normalizeStoredRole("billing")).toBeNull();
    expect(normalizeStoredRole("")).toBeNull();
    expect(normalizeStoredRole(null)).toBeNull();
  });

  it("ships viewer database constraints without widening invite ownership", () => {
    const migration = readFileSync(
      "drizzle/0097_workspace_viewer_roles.sql",
      "utf8",
    );

    expect(migration).toContain(
      `CHECK ("role" IN ('owner', 'admin', 'member', 'viewer'))`,
    );
    expect(migration).toContain(
      `CHECK ("role" IN ('admin', 'member', 'viewer'))`,
    );
    expect(migration).not.toContain("'developer'");
    expect(migration).not.toContain("'billing'");
  });
});

describe("persisted workspace capability integration", () => {
  it.each(["developer", "billing"] as const)(
    "resolves persisted %s only through the explicitly enabled capability resolver",
    async (role) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
      database.queue([], [{ role, workspaceId: "workspace-1" }]);

      await expect(
        resolveWorkspaceCapabilityRoleForUser(`${role}-user`, "workspace-1"),
      ).resolves.toEqual({ role, workspaceId: "workspace-1" });
    },
  );

  it("keeps the dedicated capability resolver fail closed when the rollout flag is absent", async () => {
    delete process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED;
    queuePersistedRole("developer");

    await expect(
      resolveWorkspaceCapabilityRoleForUser("developer-user", "workspace-1"),
    ).resolves.toBeNull();
  });

  it("rejects unknown and ambiguous persisted capability roles", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    database.queue(
      [],
      [{ role: "support", workspaceId: "workspace-1" }],
      [],
      [
        { role: "developer", workspaceId: "workspace-1" },
        { role: "developer", workspaceId: "workspace-2" },
      ],
    );

    await expect(
      resolveWorkspaceCapabilityRoleForUser("user-1", "workspace-1"),
    ).resolves.toBeNull();
    await expect(
      resolveWorkspaceCapabilityRoleForUser("user-1", "duplicate-slug"),
    ).resolves.toBeNull();
  });

  it.each(["owner", "member", "viewer"] as const)(
    "allows a persisted %s to read the workspace",
    async (role) => {
      const row = workspaceRow();

      if (role === "owner") {
        database.queue([row], [row]);
      } else {
        queuePersistedRole(role);
        database.queue([], [{ row }]);
      }

      await expect(
        getOpenRouterWorkspaceForUser(
          role === "owner" ? row.userId : `${role}-user`,
          row.id,
        ),
      ).resolves.toMatchObject({ data: { id: row.id, slug: row.slug } });
    },
  );

  it("returns not_found for an unknown workspace or nonmember", async () => {
    database.queue([], []);

    await expect(
      requireWorkspaceCapabilityForUser(
        "unknown-user",
        "missing-workspace",
        "workspace_read",
      ),
    ).resolves.toEqual({ error: "not_found" });
  });

  it("does not return a workspace after membership disappears following the capability check", async () => {
    queuePersistedRole("member");
    database.queue([], []);

    await expect(
      getOpenRouterWorkspaceForUser("member-user", "workspace-1"),
    ).resolves.toBeNull();
  });

  it("returns forbidden when the persisted role lacks the capability", async () => {
    queuePersistedRole("member");

    await expect(
      requireWorkspaceCapabilityForUser(
        "member-user",
        "workspace-1",
        "real_funds_manage",
      ),
    ).resolves.toEqual({ error: "forbidden" });
  });

  it.each(["developer", "billing"] as const)(
    "keeps persisted %s access denied when the rollout flag is absent",
    async (role) => {
      delete process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED;
      queuePersistedRole(role);

      await expect(
        requireWorkspaceCapabilityForUser(
          `${role}-user`,
          "workspace-1",
          "workspace_read",
        ),
      ).resolves.toEqual({ error: "not_found" });
    },
  );

  it.each(["developer", "billing"] as const)(
    "keeps persisted %s access denied when the rollout flag is false",
    async (role) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "false";
      queuePersistedRole(role);

      await expect(
        requireWorkspaceCapabilityForUser(
          `${role}-user`,
          "workspace-1",
          "workspace_read",
        ),
      ).resolves.toEqual({ error: "not_found" });
    },
  );

  it("ignores a client-supplied role and authorizes only the persisted role", async () => {
    queuePersistedRole("member");

    await expect(
      Reflect.apply(requireWorkspaceCapabilityForUser, undefined, [
        "member-user",
        "workspace-1",
        "real_funds_manage",
        { role: "owner" },
      ]),
    ).resolves.toEqual({ error: "forbidden" });
  });
});

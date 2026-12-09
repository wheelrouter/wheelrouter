import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
} from "node:crypto";

import {
  and,
  asc,
  count,
  eq,
  gt,
  inArray,
  isNull,
  lt,
  lte,
  or,
  sql,
} from "drizzle-orm";

import { db } from "#/db";
import {
  apiKey,
  apiKeyAuditEvent,
  user,
  workspace,
  workspaceInvite,
  workspaceInviteAuditEvent,
  workspaceInviteOutbox,
  workspaceMember,
} from "#/db/schema";
import {
  WORKSPACE_ROLES as CAPABILITY_WORKSPACE_ROLES,
  evaluateWorkspaceCapability,
  parseWorkspaceDeveloperBillingRolesEnabled,
  type WorkspaceCapability,
  type WorkspaceRole as CapabilityWorkspaceRole,
} from "#/lib/workspace-capabilities";
import { canClaimWorkspaceInviteDelivery } from "#/lib/workspace-invite-delivery";

// Workspace member role model (owner / admin / member / viewer).
//
// - `owner` is the user in workspace.user_id. They are implicitly admin and can
//   never be demoted or removed.
// - `admin` and `owner` may mutate members, budgets, and workspace settings.
// - `member` and `viewer` are read-only. `viewer` is an explicit least-
//   privilege assignment for invitations and role changes; it intentionally
//   shares the current member permissions until narrower capabilities exist.
//
// SECURITY: every role decision is derived server-side from the persisted
// workspace_member row (or the workspace.user_id owner check) — never from a
// client-supplied role. Callers that resolve a workspace through the
// owner-scoped getWorkspaceRowForUser are, by construction, the owner, so they
// always pass the admin gate; the explicit assertions below additionally guard
// any future non-owner-admin path and keep the rule auditable in one place.
export const WORKSPACE_ROLES = ["owner", "admin", "member", "viewer"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];
const ASSIGNABLE_INVITE_ROLES = new Set<WorkspaceRole>([
  "admin",
  "member",
  "viewer",
]);

function isAdminRole(role: WorkspaceRole | null): boolean {
  return role === "owner" || role === "admin";
}

export type WorkspaceWriteInput = {
  daily_budget_micro_usd?: unknown;
  default_image_model?: string | null;
  default_provider_sort?: string | null;
  default_text_model?: string | null;
  description?: string | null;
  io_logging_api_key_ids?: Array<number> | null;
  io_logging_sampling_rate?: number;
  is_data_discount_logging_enabled?: boolean;
  is_observability_broadcast_enabled?: boolean;
  is_observability_io_logging_enabled?: boolean;
  lifetime_budget_micro_usd?: unknown;
  monthly_budget_micro_usd?: unknown;
  monthly_budget_usd?: unknown;
  name?: string;
  slug?: string;
  weekly_budget_micro_usd?: unknown;
};

export type OpenRouterWorkspace = {
  created_at: string;
  created_by: string | null;
  daily_budget: number | null;
  daily_budget_micro_usd: number | null;
  default_image_model: string | null;
  default_provider_sort: string | null;
  default_text_model: string | null;
  description: string | null;
  id: string;
  io_logging_api_key_ids: Array<number> | null;
  io_logging_sampling_rate: number;
  is_data_discount_logging_enabled: boolean;
  is_observability_broadcast_enabled: boolean;
  is_observability_io_logging_enabled: boolean;
  lifetime_budget: number | null;
  lifetime_budget_micro_usd: number | null;
  monthly_budget: number | null;
  monthly_budget_micro_usd: number | null;
  name: string;
  slug: string;
  updated_at: string | null;
  weekly_budget: number | null;
  weekly_budget_micro_usd: number | null;
};

export type OpenRouterWorkspaceProfile = Pick<
  OpenRouterWorkspace,
  "created_at" | "created_by" | "description" | "id" | "name" | "slug" | "updated_at"
>;

type WorkspaceBudgetInterval = "daily" | "weekly" | "monthly" | "lifetime";
const WORKSPACE_BUDGET_INTERVALS = [
  "daily",
  "weekly",
  "monthly",
  "lifetime",
] as const satisfies ReadonlyArray<WorkspaceBudgetInterval>;

export type OpenRouterWorkspaceBudget = {
  created_at: string;
  id: string;
  limit_usd: number | null;
  reset_interval: WorkspaceBudgetInterval;
  updated_at: string;
  workspace_id: string;
};

export type OpenRouterWorkspaceBudgetCapability = ReturnType<
  typeof buildWorkspaceBudgetCapability
>;

export type OpenRouterWorkspaceMember = {
  created_at: string;
  id: string;
  role: WorkspaceRole;
  user_id: string;
  workspace_id: string;
};
export type OpenRouterWorkspaceInvite = {
  created_at: string;
  email: string;
  expires_at: string;
  id: string;
  invited_by: string;
  role: Exclude<WorkspaceRole, "owner">;
  workspace_id: string;
};

type WorkspaceRow = typeof workspace.$inferSelect;
type WorkspaceMemberRow = typeof workspaceMember.$inferSelect;
type NormalizedWorkspaceWrite = Partial<typeof workspace.$inferInsert> &
  Pick<typeof workspace.$inferInsert, "name" | "slug">;

const WORKSPACE_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PROVIDER_SORTS = new Set(["price", "throughput", "latency", "exacto"]);
const defaultWorkspaceCreates = new Map<string, Promise<WorkspaceRow>>();
const WORKSPACE_PROFILE_SELECTION = {
  createdAt: workspace.createdAt,
  createdBy: workspace.createdBy,
  description: workspace.description,
  id: workspace.id,
  name: workspace.name,
  slug: workspace.slug,
  updatedAt: workspace.updatedAt,
} as const;

export async function listOpenRouterWorkspacesForUser(
  userId: string,
  input: { limit?: number; offset?: number } = {},
) {
  const limit = clampInteger(input.limit ?? 50, 1, 100);
  const offset = Math.max(0, input.offset ?? 0);
  const memberJoin = and(
    eq(workspaceMember.workspaceId, workspace.id),
    eq(workspaceMember.userId, userId),
    inArray(workspaceMember.role, WORKSPACE_ROLES),
  );
  const accessFilter = or(
    eq(workspace.userId, userId),
    eq(workspaceMember.userId, userId),
  );
  const [total] = await db
    .select({ value: count() })
    .from(workspace)
    .leftJoin(workspaceMember, memberJoin)
    .where(accessFilter);
  const rows = await db
    .select({ row: workspace })
    .from(workspace)
    .leftJoin(workspaceMember, memberJoin)
    .where(accessFilter)
    .limit(limit)
    .offset(offset);

  return {
    data: rows.map(({ row }) => toOpenRouterWorkspace(row)),
    has_more: offset + rows.length < (total?.value ?? 0),
    limit,
    offset,
    total_count: total?.value ?? 0,
  };
}

/**
 * Lists only non-secret Workspace profile fields. This is intentionally a
 * separate, currently unexposed seam so capability-gated roles never pass
 * through the full Workspace response or its default-Workspace side effect.
 */
export async function listOpenRouterWorkspaceProfilesForUser(
  userId: string,
  input: { limit?: number; offset?: number } = {},
) {
  const limit = clampInteger(input.limit ?? 50, 1, 100);
  const offset = Number.isSafeInteger(input.offset)
    ? Math.max(0, input.offset ?? 0)
    : 0;
  const developerBillingRolesEnabled =
    parseWorkspaceDeveloperBillingRolesEnabled(
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
    );
  const eligibleMembershipRoles = CAPABILITY_WORKSPACE_ROLES.filter(
    (role) =>
      role !== "owner" &&
      evaluateWorkspaceCapability(role, "workspace_read", {
        developerBillingRolesEnabled,
      }).decision === "allow",
  );
  const memberJoin = and(
    eq(workspaceMember.workspaceId, workspace.id),
    eq(workspaceMember.userId, userId),
    inArray(workspaceMember.role, eligibleMembershipRoles),
  );
  const accessFilter = or(
    eq(workspace.userId, userId),
    eq(workspaceMember.userId, userId),
  );

  return db.transaction(
    async (tx) => {
      const [total] = await tx
        .select({ value: count() })
        .from(workspace)
        .leftJoin(workspaceMember, memberJoin)
        .where(accessFilter);
      const rows = await tx
        .select(WORKSPACE_PROFILE_SELECTION)
        .from(workspace)
        .leftJoin(workspaceMember, memberJoin)
        .where(accessFilter)
        .orderBy(asc(workspace.createdAt), asc(workspace.id))
        .limit(limit)
        .offset(offset);

      return {
        data: rows.map(toOpenRouterWorkspaceProfile),
        has_more: offset + rows.length < (total?.value ?? 0),
        limit,
        offset,
        total_count: total?.value ?? 0,
      };
    },
    { accessMode: "read only", isolationLevel: "repeatable read" },
  );
}

export async function ensureDefaultWorkspaceForUser(userId: string) {
  const activeCreate = defaultWorkspaceCreates.get(userId);

  if (activeCreate) {
    return activeCreate;
  }

  const create = ensureDefaultWorkspaceForUserInner(userId).finally(() => {
    defaultWorkspaceCreates.delete(userId);
  });

  defaultWorkspaceCreates.set(userId, create);
  return create;
}

async function ensureDefaultWorkspaceForUserInner(userId: string) {
  const [existing] = await db
    .select()
    .from(workspace)
    .where(eq(workspace.userId, userId))
    .limit(1);

  if (existing) {
    return existing;
  }

  const id = randomUUID();
  const now = new Date();

  await waitForUserRow(userId);

  const insertWorkspace = () =>
    db.insert(workspace).values({
      createdAt: now,
      createdBy: userId,
      id,
      name: "Default",
      slug: "default",
      updatedAt: now,
      userId,
    });

  try {
    await insertWorkspace();
  } catch (error) {
    await waitForUserRow(userId, { attempts: 20, delayMs: 50 });

    try {
      await insertWorkspace();
    } catch (retryError) {
      if (isUniqueViolation(retryError)) {
        const [createdByConcurrentRequest] = await db
          .select()
          .from(workspace)
          .where(eq(workspace.userId, userId))
          .limit(1);

        if (createdByConcurrentRequest) {
          return createdByConcurrentRequest;
        }
      }

      throw retryError;
    }
  }
  await db.insert(workspaceMember).values({
    createdAt: now,
    id: randomUUID(),
    role: "admin",
    userId,
    workspaceId: id,
  });

  return (await getWorkspaceRowForUser(userId, id))!;
}

async function waitForUserRow(
  userId: string,
  options: { attempts?: number; delayMs?: number } = {},
) {
  const attempts = options.attempts ?? 5;
  const delayMs = options.delayMs ?? 25;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const [row] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);

    if (row) {
      return;
    }

    await new Promise((resolve) =>
      setTimeout(resolve, delayMs * (attempt + 1)),
    );
  }
}

export async function createOpenRouterWorkspaceForUser(
  userId: string,
  input: WorkspaceWriteInput,
) {
  const normalized = normalizeWorkspaceInput(input, {
    requireNameAndSlug: true,
  });

  if ("error" in normalized) {
    return normalized;
  }

  const id = randomUUID();
  const now = new Date();

  try {
    await db.insert(workspace).values({
      ...normalized.value,
      createdAt: now,
      createdBy: userId,
      id,
      userId,
    });
    await db.insert(workspaceMember).values({
      createdAt: now,
      id: randomUUID(),
      role: "admin",
      userId,
      workspaceId: id,
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { error: "Workspace slug already exists." };
    }
    throw error;
  }

  const row = await getWorkspaceRowForUser(userId, id);
  return { data: toOpenRouterWorkspace(row!) };
}

export async function getOpenRouterWorkspaceForUser(
  userId: string,
  idOrSlug: string,
) {
  const gate = await requireWorkspaceCapabilityForUser(
    userId,
    idOrSlug,
    "workspace_read",
  );

  if ("error" in gate) {
    return null;
  }

  const row = await getAccessibleWorkspaceRowForUser(userId, gate.workspaceId);
  return row ? { data: toOpenRouterWorkspace(row) } : null;
}

/**
 * Capability-gated, non-secret Workspace profile projection. This deliberately
 * excludes budgets, model defaults, logging configuration, and API-key ids.
 */
export async function getOpenRouterWorkspaceProfileForUser(
  userId: string,
  idOrSlug: string,
) {
  const developerBillingRolesEnabled =
    parseWorkspaceDeveloperBillingRolesEnabled(
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
    );

  if (developerBillingRolesEnabled) {
    const row = await db.transaction(async (tx) => {
      // Resolve and lock only the canonical identity first. Do not load the
      // Workspace profile until the persisted role has passed the capability
      // check in this same transaction.
      const candidates = await tx
        .select({ id: workspace.id, ownerId: workspace.userId })
        .from(workspace)
        .where(or(eq(workspace.id, idOrSlug), eq(workspace.slug, idOrSlug)))
        .limit(2)
        .for("share");

      if (candidates.length !== 1) return null;

      const candidate = candidates[0];
      let persistedRole: unknown = "owner";

      if (candidate.ownerId !== userId) {
        const [membership] = await tx
          .select({ role: workspaceMember.role })
          .from(workspaceMember)
          .where(
            and(
              eq(workspaceMember.workspaceId, candidate.id),
              eq(workspaceMember.userId, userId),
            ),
          )
          .limit(1)
          .for("share");

        if (!membership) return null;
        persistedRole = membership.role;
      }

      const evaluation = evaluateWorkspaceCapability(
        persistedRole,
        "workspace_read",
        { developerBillingRolesEnabled },
      );
      if (evaluation.decision !== "allow") return null;

      const [profile] = await tx
        .select({
          createdAt: workspace.createdAt,
          createdBy: workspace.createdBy,
          description: workspace.description,
          id: workspace.id,
          name: workspace.name,
          slug: workspace.slug,
          updatedAt: workspace.updatedAt,
        })
        .from(workspace)
        .where(eq(workspace.id, candidate.id))
        .limit(1);

      return profile ?? null;
    });

    return row ? { data: toOpenRouterWorkspaceProfile(row) } : null;
  }

  const gate = await requireWorkspaceCapabilityForUser(
    userId,
    idOrSlug,
    "workspace_read",
  );

  if ("error" in gate) {
    return null;
  }

  // Re-check the persisted membership on the final read so a concurrent
  // removal cannot turn the capability decision into a stale unscoped fetch.
  const row = await getAccessibleWorkspaceRowForUser(userId, gate.workspaceId);

  return row ? { data: toOpenRouterWorkspaceProfile(row) } : null;
}

export async function resolveOpenRouterWorkspaceIdForUser(
  userId: string,
  idOrSlug: string,
) {
  const row = await getWorkspaceRowForUser(userId, idOrSlug);
  return row?.id ?? null;
}

export async function listOpenRouterWorkspaceMembersForUser(
  userId: string,
  idOrSlug: string,
) {
  const existing = await getAccessibleWorkspaceRowForUser(userId, idOrSlug);

  if (!existing) {
    return null;
  }

  const rows = await db
    .select()
    .from(workspaceMember)
    .where(eq(workspaceMember.workspaceId, existing.id));

  const members = rows.flatMap((row) => {
    const member = toOpenRouterWorkspaceMember(row);
    return member ? [member] : [];
  });

  return {
    data: members,
    has_more: false,
    limit: members.length,
    offset: 0,
    total_count: members.length,
  };
}

export async function listOpenRouterWorkspaceInvitesForUser(
  userId: string,
  idOrSlug: string,
): Promise<
  | {
      data: Array<OpenRouterWorkspaceInvite>;
      has_more: boolean;
      limit: number;
      offset: number;
      total_count: number;
    }
  | { error: string; status?: number }
  | null
> {
  const existing = await getMutableWorkspaceForUser(userId, idOrSlug);

  if (!existing) {
    return null;
  }

  if ("error" in existing) {
    return {
      error: "Only workspace admins can view pending invites.",
      status: 403,
    };
  }

  const rows = await db
    .select()
    .from(workspaceInvite)
    .where(
      and(
        eq(workspaceInvite.workspaceId, existing.id),
        isNull(workspaceInvite.acceptedAt),
        isNull(workspaceInvite.expiredAt),
        isNull(workspaceInvite.rejectedAt),
        isNull(workspaceInvite.revokedAt),
        gt(workspaceInvite.expiresAt, new Date()),
      ),
    );

  const invites = rows.flatMap((row) => {
    const invite = toOpenRouterWorkspaceInvite(row);
    return invite ? [invite] : [];
  });

  return {
    data: invites,
    has_more: false,
    limit: invites.length,
    offset: 0,
    total_count: invites.length,
  };
}

// Resolve the caller's effective role within a workspace, identified by id or
// slug. Returns null when the workspace does not exist OR the caller is neither
// its owner nor a member — callers must treat null as "not found" (404), not as
// a distinguishable "forbidden", to avoid leaking workspace existence.
//
// The owner (workspace.user_id) is resolved as 'owner' even if no
// workspace_member row exists yet, so the implicit-admin rule holds
// independently of membership backfill.
export async function resolveWorkspaceRoleForUser(
  userId: string,
  idOrSlug: string,
): Promise<{ workspaceId: string; role: WorkspaceRole } | null> {
  const row = await getAccessibleWorkspaceRowForUser(userId, idOrSlug);

  if (!row) {
    return null;
  }

  if (row.userId === userId) {
    return { workspaceId: row.id, role: "owner" };
  }

  const [member] = await db
    .select({ role: workspaceMember.role })
    .from(workspaceMember)
    .where(
      and(
        eq(workspaceMember.workspaceId, row.id),
        eq(workspaceMember.userId, userId),
      ),
    )
    .limit(1);

  if (!member) {
    return null;
  }

  const role = normalizeStoredRole(member.role);
  if (!role) {
    return null;
  }
  return { workspaceId: row.id, role };
}

/**
 * Resolves a persisted role for capability-gated surfaces without widening the
 * legacy Workspace role, invitation, or assignment model. The phase-one roles
 * are reachable only when their strict rollout flag is enabled; otherwise this
 * delegates to the established legacy resolver.
 */
export async function resolveWorkspaceCapabilityRoleForUser(
  userId: string,
  idOrSlug: string,
): Promise<{ workspaceId: string; role: CapabilityWorkspaceRole } | null> {
  const developerBillingRolesEnabled =
    parseWorkspaceDeveloperBillingRolesEnabled(
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
    );

  if (!developerBillingRolesEnabled) {
    return resolveWorkspaceRoleForUser(userId, idOrSlug);
  }

  const owned = await getWorkspaceRowForUser(userId, idOrSlug);
  if (owned) {
    return { workspaceId: owned.id, role: "owner" };
  }

  const rows = await db
    .select({ role: workspaceMember.role, workspaceId: workspace.id })
    .from(workspace)
    .innerJoin(
      workspaceMember,
      and(
        eq(workspaceMember.workspaceId, workspace.id),
        eq(workspaceMember.userId, userId),
      ),
    )
    .where(or(eq(workspace.id, idOrSlug), eq(workspace.slug, idOrSlug)))
    .limit(2);

  if (rows.length !== 1) return null;

  const evaluation = evaluateWorkspaceCapability(
    rows[0].role,
    "workspace_read",
    { developerBillingRolesEnabled },
  );
  return evaluation.decision === "allow" && evaluation.role
    ? { role: evaluation.role, workspaceId: rows[0].workspaceId }
    : null;
}

// Admin gate for member/budget/settings mutations. Returns the resolved
// workspace id when the caller may mutate; otherwise a discriminated result the
// route can map to a status code:
//   - { error: 'not_found' }  -> 404 (unknown / non-member workspace)
//   - { error: 'forbidden' }  -> 403 (member-tier caller, read-only)
export async function requireWorkspaceAdminForUser(
  userId: string,
  idOrSlug: string,
): Promise<
  | { workspaceId: string; role: WorkspaceRole }
  | { error: "forbidden" | "not_found" }
> {
  const resolved = await resolveWorkspaceRoleForUser(userId, idOrSlug);

  if (!resolved) {
    return { error: "not_found" };
  }

  if (!isAdminRole(resolved.role)) {
    return { error: "forbidden" };
  }

  return resolved;
}

export async function requireWorkspaceCapabilityForUser(
  userId: string,
  idOrSlug: string,
  capability: WorkspaceCapability,
): Promise<
  | { workspaceId: string; role: WorkspaceRole }
  | { error: "forbidden" | "not_found" }
> {
  const resolved = await resolveWorkspaceRoleForUser(userId, idOrSlug);

  if (!resolved) {
    return { error: "not_found" };
  }

  const evaluation = evaluateWorkspaceCapability(resolved.role, capability, {
    developerBillingRolesEnabled: parseWorkspaceDeveloperBillingRolesEnabled(
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
    ),
  });

  if (evaluation.decision !== "allow") {
    return { error: "forbidden" };
  }

  return resolved;
}

export async function updateOpenRouterWorkspaceForUser(
  userId: string,
  idOrSlug: string,
  input: WorkspaceWriteInput,
): Promise<
  { data: OpenRouterWorkspace } | { error: string; status?: number } | null
> {
  const existing = await getMutableWorkspaceForUser(userId, idOrSlug);

  if (!existing) {
    return null;
  }

  if ("error" in existing) {
    return {
      error: "Only workspace admins can update workspace settings.",
      status: 403,
    };
  }

  const normalized = normalizeWorkspaceInput(input, {
    requireNameAndSlug: false,
  });

  if ("error" in normalized) {
    return normalized;
  }

  try {
    await db
      .update(workspace)
      .set({ ...normalized.value, updatedAt: new Date() })
      .where(eq(workspace.id, existing.id));
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { error: "Workspace slug already exists." };
    }
    throw error;
  }

  const [row] = await db
    .select()
    .from(workspace)
    .where(eq(workspace.id, existing.id))
    .limit(1);
  return { data: toOpenRouterWorkspace(row!) };
}

export async function updateWorkspaceBudgetForUser(
  userId: string,
  idOrSlug: string,
  input: { monthlyBudgetUsd?: unknown },
) {
  const existing = await getMutableWorkspaceForUser(userId, idOrSlug);

  if (!existing) {
    return null;
  }

  if ("error" in existing) {
    return { error: "Only workspace admins can update budgets.", status: 403 };
  }

  const monthlyBudgetMicroUsd = readNullableUsdMicroAmount(
    input.monthlyBudgetUsd,
    1_000_000,
  );
  const [updated] = await db
    .update(workspace)
    .set({ monthlyBudgetMicroUsd, updatedAt: new Date() })
    .where(eq(workspace.id, existing.id))
    .returning();

  return { data: toOpenRouterWorkspace(updated) };
}

export async function listOpenRouterWorkspaceBudgetsForUser(
  userId: string,
  idOrSlug: string,
) {
  const existing = await getWorkspaceRowForUser(userId, idOrSlug);

  if (!existing) {
    return null;
  }

  return {
    capability: buildWorkspaceBudgetCapability(),
    data: WORKSPACE_BUDGET_INTERVALS.filter(
      (interval) => readWorkspaceBudgetMicroUsd(existing, interval) !== null,
    ).map((interval) => toOpenRouterWorkspaceBudget(existing, interval)),
  };
}

export async function upsertOpenRouterWorkspaceBudgetForUser(
  userId: string,
  idOrSlug: string,
  interval: string,
  input: { limit_usd?: unknown },
): Promise<
  | { data: OpenRouterWorkspaceBudget }
  | { error: string; status?: number }
  | null
> {
  const normalizedInterval = normalizeWorkspaceBudgetInterval(interval);

  if ("error" in normalizedInterval) {
    return { ...normalizedInterval, status: 400 };
  }

  if (!Object.prototype.hasOwnProperty.call(input, "limit_usd")) {
    return { error: "limit_usd is required.", status: 400 };
  }

  const existing = await getMutableWorkspaceForUser(userId, idOrSlug);

  if (!existing) {
    return null;
  }

  if ("error" in existing) {
    return { error: "Only workspace admins can update budgets.", status: 403 };
  }

  const limitMicroUsd = readNullableUsdMicroAmount(input.limit_usd, 1_000_000);
  const budgetOrder = validateWorkspaceBudgetOrdering(
    workspaceBudgetLimitsWithCandidate(
      existing,
      normalizedInterval.value,
      limitMicroUsd,
    ),
  );

  if ("error" in budgetOrder) {
    return { ...budgetOrder, status: 400 };
  }

  const [updated] = await db
    .update(workspace)
    .set({
      ...workspaceBudgetUpdateForInterval(
        normalizedInterval.value,
        limitMicroUsd,
      ),
      updatedAt: new Date(),
    })
    .where(eq(workspace.id, existing.id))
    .returning();

  return {
    data: toOpenRouterWorkspaceBudget(updated, normalizedInterval.value),
  };
}

export async function deleteOpenRouterWorkspaceBudgetForUser(
  userId: string,
  idOrSlug: string,
  interval: string,
): Promise<{ deleted: true } | { error: string; status?: number } | null> {
  const normalizedInterval = normalizeWorkspaceBudgetInterval(interval);

  if ("error" in normalizedInterval) {
    return { ...normalizedInterval, status: 400 };
  }

  const existing = await getMutableWorkspaceForUser(userId, idOrSlug);

  if (!existing) {
    return null;
  }

  if ("error" in existing) {
    return { error: "Only workspace admins can update budgets.", status: 403 };
  }

  await db
    .update(workspace)
    .set({
      ...workspaceBudgetUpdateForInterval(normalizedInterval.value, null),
      updatedAt: new Date(),
    })
    .where(eq(workspace.id, existing.id));

  return { deleted: true };
}

export async function deleteOpenRouterWorkspaceForUser(
  userId: string,
  idOrSlug: string,
) {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(workspace)
      .where(
        and(
          eq(workspace.userId, userId),
          or(eq(workspace.id, idOrSlug), eq(workspace.slug, idOrSlug)),
        ),
      )
      .for("update")
      .limit(1);

    if (!existing) {
      return null;
    }

    if (existing.slug === "default") {
      return {
        error: "The default workspace cannot be deleted.",
        status: 400,
      };
    }

    const [workspaceApiKey] = await tx
      .select({ id: apiKey.id })
      .from(apiKey)
      .where(and(eq(apiKey.workspaceId, existing.id), isNull(apiKey.revokedAt)))
      .limit(1);

    if (workspaceApiKey) {
      return {
        error:
          "Workspaces with API keys cannot be deleted. Delete the workspace API keys first.",
        status: 400,
      };
    }

    await tx.delete(workspace).where(eq(workspace.id, existing.id));

    return { deleted: true as const };
  });
}

export async function addOpenRouterWorkspaceMembersForUser(
  userId: string,
  idOrSlug: string,
  memberUserIds: Array<string>,
): Promise<
  | {
      added_count: number;
      data: Array<OpenRouterWorkspaceMember>;
    }
  | { error: string; status?: number }
  | null
> {
  const existing = await getMutableWorkspaceForUser(userId, idOrSlug);

  if (!existing) {
    return null;
  }

  if ("error" in existing) {
    return { error: "Only workspace admins can manage members.", status: 403 };
  }

  const uniqueUserIds = normalizeMemberUserIds(memberUserIds);

  if ("error" in uniqueUserIds) {
    return uniqueUserIds;
  }

  const now = new Date();
  const rows = uniqueUserIds.value.map((memberUserId) => ({
    createdAt: now,
    id: randomUUID(),
    role: memberUserId === userId ? "admin" : "member",
    userId: memberUserId,
    workspaceId: existing.id,
  }));

  if (rows.length > 0) {
    await db.insert(workspaceMember).values(rows).onConflictDoNothing();
  }

  const members = await db
    .select()
    .from(workspaceMember)
    .where(eq(workspaceMember.workspaceId, existing.id));

  const added = members
    .filter((member) => uniqueUserIds.value.includes(member.userId))
    .flatMap((member) => {
      const formatted = toOpenRouterWorkspaceMember(member);
      return formatted ? [formatted] : [];
    });

  return {
    added_count: added.length,
    data: added,
  };
}

export async function removeOpenRouterWorkspaceMembersForUser(
  userId: string,
  idOrSlug: string,
  memberUserIds: Array<string>,
  audit?: { actorApiKeyId: string | null },
): Promise<
  { removed_count: number } | { error: string; status?: number } | null
> {
  const existing = await getMutableWorkspaceForUser(userId, idOrSlug);

  if (!existing) {
    return null;
  }

  if ("error" in existing) {
    return { error: "Only workspace admins can manage members.", status: 403 };
  }

  const uniqueUserIds = normalizeMemberUserIds(memberUserIds);

  if ("error" in uniqueUserIds) {
    return uniqueUserIds;
  }

  // The workspace owner is never removable, regardless of which admin issues
  // the request (the owner is the implicit super-admin).
  const removableUserIds = uniqueUserIds.value.filter(
    (memberUserId) => memberUserId !== existing.userId,
  );

  if (removableUserIds.length === 0) {
    return { removed_count: 0 };
  }

  return db.transaction(async (tx) => {
    const [lockedWorkspace] = await tx
      .select({ id: workspace.id, userId: workspace.userId })
      .from(workspace)
      .where(eq(workspace.id, existing.id))
      .for("update")
      .limit(1);

    if (!lockedWorkspace) {
      return null;
    }

    const sortedRemovableUserIds = removableUserIds
      .filter((memberUserId) => memberUserId !== lockedWorkspace.userId)
      .sort();
    const actorIsOwner = lockedWorkspace.userId === userId;
    const memberLockUserIds = [
      ...new Set([
        ...sortedRemovableUserIds,
        ...(actorIsOwner ? [] : [userId]),
      ]),
    ].sort();
    const lockedMembers =
      memberLockUserIds.length === 0
        ? []
        : await tx
            .select({
              role: workspaceMember.role,
              userId: workspaceMember.userId,
            })
            .from(workspaceMember)
            .where(
              and(
                eq(workspaceMember.workspaceId, lockedWorkspace.id),
                inArray(workspaceMember.userId, memberLockUserIds),
              ),
            )
            .orderBy(workspaceMember.userId)
            .for("update");

    if (!actorIsOwner) {
      const actorMember = lockedMembers.find(
        (member) => member.userId === userId,
      );

      if (actorMember?.role !== "admin") {
        return {
          error: "Only workspace admins can manage members.",
          status: 403,
        };
      }
    }

    const requestedRemovableUserIds = new Set(sortedRemovableUserIds);
    const existingUserIds = lockedMembers
      .filter((member) => requestedRemovableUserIds.has(member.userId))
      .map((member) => member.userId);

    if (existingUserIds.length === 0) {
      return { removed_count: 0 };
    }

    const removableMemberKeyCondition = or(
      inArray(apiKey.creatorUserId, existingUserIds),
      and(
        isNull(apiKey.creatorUserId),
        inArray(apiKey.userId, existingUserIds),
      ),
    );
    const activeWorkspaceApiKeys = await tx
      .select({
        creatorUserId: apiKey.creatorUserId,
        id: apiKey.id,
        userId: apiKey.userId,
      })
      .from(apiKey)
      .where(
        and(
          eq(apiKey.workspaceId, lockedWorkspace.id),
          removableMemberKeyCondition,
          isNull(apiKey.disabledAt),
          isNull(apiKey.revokedAt),
          or(isNull(apiKey.expiresAt), gt(apiKey.expiresAt, new Date())),
        ),
      );

    if (activeWorkspaceApiKeys.length > 0) {
      return {
        error:
          "Workspace members with active API keys cannot be removed. Delete or disable their active workspace API keys first.",
      };
    }

    const revokedKeys = await tx
      .update(apiKey)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(apiKey.workspaceId, lockedWorkspace.id),
          removableMemberKeyCondition,
          isNull(apiKey.revokedAt),
        ),
      )
      .returning({ id: apiKey.id });

    if (revokedKeys.length > 0) {
      await tx.insert(apiKeyAuditEvent).values(
        revokedKeys.map((revokedKey) => ({
          id: randomUUID(),
          action: "revoke",
          actorApiKeyId: audit?.actorApiKeyId ?? null,
          metadata: JSON.stringify({
            reason: "workspace_member_removed",
            workspaceId: lockedWorkspace.id,
          }),
          targetApiKeyId: revokedKey.id,
          userId,
        })),
      );
    }

    await tx
      .delete(workspaceMember)
      .where(
        and(
          eq(workspaceMember.workspaceId, lockedWorkspace.id),
          inArray(workspaceMember.userId, existingUserIds),
        ),
      );

    return {
      removed_count: existingUserIds.length,
    };
  });
}

export async function updateOpenRouterWorkspaceMemberRoleForUser(
  userId: string,
  idOrSlug: string,
  memberUserId: string,
  rawRole: unknown,
  audit?: { actorApiKeyId: string | null },
): Promise<
  | { data: OpenRouterWorkspaceMember }
  | { error: string; status?: number }
  | null
> {
  const existing = await getMutableWorkspaceForUser(userId, idOrSlug);

  if (!existing) {
    return null;
  }

  if ("error" in existing) {
    return {
      error: "Only workspace admins can update member roles.",
      status: 403,
    };
  }

  if (memberUserId === existing.userId) {
    return {
      error: "The workspace owner role cannot be changed.",
      status: 400,
    };
  }

  const role = normalizeInviteRole(rawRole);

  if ("error" in role) {
    return { ...role, status: 400 };
  }

  return db.transaction(async (tx) => {
    const [lockedWorkspace] = await tx
      .select({ id: workspace.id })
      .from(workspace)
      .where(eq(workspace.id, existing.id))
      .for("key share")
      .limit(1);

    if (!lockedWorkspace) {
      return null;
    }

    const memberUserIdsToLock =
      userId === existing.userId
        ? [memberUserId]
        : [...new Set([userId, memberUserId])];

    const lockedMembers = await tx
      .select()
      .from(workspaceMember)
      .where(
        and(
          eq(workspaceMember.workspaceId, existing.id),
          inArray(workspaceMember.userId, memberUserIdsToLock),
        ),
      )
      .orderBy(asc(workspaceMember.userId))
      .for("update");

    if (userId !== existing.userId) {
      const lockedActor = lockedMembers.find(
        (member) => member.userId === userId,
      );

      if (!lockedActor || lockedActor.role !== "admin") {
        return {
          error: "Only workspace admins can update member roles.",
          status: 403,
        };
      }
    }

    const lockedMember = lockedMembers.find(
      (member) => member.userId === memberUserId,
    );

    if (!lockedMember) {
      return { error: "Workspace member not found.", status: 404 };
    }

    if (!isAdminRole(role.value)) {
      const activeManagementKeys = await tx
        .select({ id: apiKey.id })
        .from(apiKey)
        .where(
          and(
            eq(apiKey.workspaceId, existing.id),
            or(
              eq(apiKey.userId, memberUserId),
              eq(apiKey.creatorUserId, memberUserId),
            ),
            eq(apiKey.canManageKeys, true),
            isNull(apiKey.disabledAt),
            isNull(apiKey.revokedAt),
            or(isNull(apiKey.expiresAt), gt(apiKey.expiresAt, new Date())),
          ),
        );

      if (activeManagementKeys.length > 0) {
        return {
          error:
            "Workspace admins with active management keys cannot be downgraded. Delete or disable their active management keys first.",
          status: 400,
        };
      }

      const revokedKeys = await tx
        .update(apiKey)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(apiKey.workspaceId, existing.id),
            or(
              eq(apiKey.userId, memberUserId),
              eq(apiKey.creatorUserId, memberUserId),
            ),
            eq(apiKey.canManageKeys, true),
            isNull(apiKey.revokedAt),
          ),
        )
        .returning({ id: apiKey.id });

      if (audit && revokedKeys.length > 0) {
        await tx.insert(apiKeyAuditEvent).values(
          revokedKeys.map((revokedKey) => ({
            id: randomUUID(),
            action: "revoke",
            actorApiKeyId: audit.actorApiKeyId,
            metadata: JSON.stringify({
              reason: "workspace_member_role_downgraded",
              workspaceId: lockedWorkspace.id,
              newRole: role.value,
            }),
            targetApiKeyId: revokedKey.id,
            userId,
          })),
        );
      }
    }

    const [member] = await tx
      .update(workspaceMember)
      .set({ role: role.value })
      .where(eq(workspaceMember.id, lockedMember.id))
      .returning();

    const formattedMember = toOpenRouterWorkspaceMember(member);
    return formattedMember
      ? { data: formattedMember }
      : { error: "Workspace member role is invalid.", status: 500 };
  });
}

export type WorkspaceInviteResult = {
  // Every address receives a pending, expiring, single-use invitation.
  status: "invite_pending";
  inviteId: string;
  email: string;
  role: WorkspaceRole;
  delivery: "sent" | "unavailable";
};

// Invite a member by email (admin-gated). Membership is granted only after the
// signed-in account with the exact invited email accepts the pending invite.
//
// SECURITY: admin enforcement runs first via getMutableWorkspaceForUser. The
// token is high-entropy and is returned to the caller exactly once; it is never
// logged. Email is matched case-insensitively against the unique user.email.
export async function inviteWorkspaceMemberByEmailForUser(
  userId: string,
  idOrSlug: string,
  rawEmail: unknown,
  rawRole: unknown = "member",
): Promise<WorkspaceInviteResult | { error: string; status?: number } | null> {
  const existing = await getMutableWorkspaceForUser(userId, idOrSlug);

  if (!existing) {
    return null;
  }

  if ("error" in existing) {
    return { error: "Only workspace admins can invite members.", status: 403 };
  }

  const email = normalizeEmail(rawEmail);

  if ("error" in email) {
    return { ...email, status: 400 };
  }

  const role = normalizeInviteRole(rawRole);

  if ("error" in role) {
    return { ...role, status: 400 };
  }

  // Always require explicit acceptance, including for an existing account.
  // A fresh token is minted on every call so
  // re-inviting rotates the link; the unique (workspace_id, email) index keeps
  // one live invite per address.
  const token = `agw-invite_${randomBytes(32).toString("base64url")}`;
  const tokenHash = hashWorkspaceInviteToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1_000);
  const queued = await db.transaction(async (tx) => {
    const [lockedWorkspace] = await tx
      .select({ ownerId: workspace.userId })
      .from(workspace)
      .where(eq(workspace.id, existing.id))
      .for("update")
      .limit(1);
    if (!lockedWorkspace) return null;
    if (lockedWorkspace.ownerId !== userId) {
      const [actor] = await tx
        .select({ role: workspaceMember.role })
        .from(workspaceMember)
        .where(
          and(
            eq(workspaceMember.workspaceId, existing.id),
            eq(workspaceMember.userId, userId),
          ),
        )
        .for("update")
        .limit(1);
      if (actor?.role !== "admin") return null;
    }

    const [account] = await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, email.value))
      .limit(1);
    if (account) {
      if (account.id === lockedWorkspace.ownerId)
        return { memberExists: true } as const;
      const [member] = await tx
        .select({ id: workspaceMember.id })
        .from(workspaceMember)
        .where(
          and(
            eq(workspaceMember.workspaceId, existing.id),
            eq(workspaceMember.userId, account.id),
          ),
        )
        .limit(1);
      if (member) return { memberExists: true } as const;
    }

    const inviteId = randomUUID();
    const [currentInvite] = await tx
      .select()
      .from(workspaceInvite)
      .where(
        and(
          eq(workspaceInvite.workspaceId, existing.id),
          eq(workspaceInvite.email, email.value),
        ),
      )
      .for("update")
      .limit(1);
    const deliveryVersion = (currentInvite?.nextDeliveryVersion ?? 0) + 1;
    const reopening =
      currentInvite &&
      (currentInvite.acceptedAt ||
        currentInvite.rejectedAt ||
        currentInvite.revokedAt ||
        currentInvite.expiredAt ||
        currentInvite.expiresAt <= now);
    if (reopening) {
      await supersedeWorkspaceInvitationDeliveries(tx, currentInvite.id, now);
    }
    const [invite] = currentInvite
      ? await tx
          .update(workspaceInvite)
          .set({
            nextDeliveryVersion: deliveryVersion,
            updatedAt: now,
            // Only an explicit, authorized re-invitation may reopen a terminal
            // invitation. Fence every previous delivery and keep its token invalid.
            ...(reopening
              ? {
                  acceptedAt: null,
                  acceptedByUserId: null,
                  activeDeliveryVersion: currentInvite.nextDeliveryVersion,
                  expiredAt: null,
                  expiresAt,
                  invitedBy: userId,
                  rejectedAt: null,
                  rejectedByUserId: null,
                  revokedAt: null,
                  revokedByUserId: null,
                  role: role.value,
                  tokenHash: null,
                }
              : {}),
          })
          .where(eq(workspaceInvite.id, currentInvite.id))
          .returning()
      : await tx
          .insert(workspaceInvite)
          .values({
            activeDeliveryVersion: 0,
            createdAt: now,
            email: email.value,
            expiresAt,
            id: inviteId,
            invitedBy: userId,
            nextDeliveryVersion: deliveryVersion,
            role: role.value,
            tokenHash: null,
            updatedAt: now,
            workspaceId: existing.id,
          })
          .returning();
    const outboxId = randomUUID();
    const encryptedToken = encryptWorkspaceInviteToken(token);
    await tx.insert(workspaceInviteOutbox).values({
      createdAt: now,
      deliveryVersion,
      encryptedToken: encryptedToken.ciphertext,
      encryptionKeyVersion: encryptedToken.keyVersion,
      encryptionIv: encryptedToken.iv,
      encryptionTag: encryptedToken.tag,
      expiresAt,
      id: outboxId,
      invitedBy: userId,
      inviteId: invite.id,
      role: role.value,
      status: "pending",
      tokenHash,
      updatedAt: now,
    });
    await tx.insert(workspaceInviteAuditEvent).values({
      action: currentInvite ? "resent" : "created",
      actorUserId: userId,
      id: randomUUID(),
      inviteId: invite.id,
      workspaceId: existing.id,
    });
    return { invite, outboxId };
  });

  if (!queued) {
    return { error: "Only workspace admins can invite members.", status: 403 };
  }
  if ("memberExists" in queued) {
    return { error: "This user is already a workspace member.", status: 409 };
  }
  const delivery = await deliverWorkspaceInvitationOutbox(queued.outboxId);

  return {
    status: "invite_pending",
    inviteId: queued.invite.id,
    email: queued.invite.email,
    role: role.value,
    delivery,
  };
}

export async function deliverWorkspaceInvitationOutbox(
  outboxId: string,
  leaseOwner = `workspace-invite-worker:${process.pid}`,
): Promise<"sent" | "unavailable"> {
  const leaseToken = randomUUID();
  const claimed = await db.transaction(async (tx) => {
    const [reference] = await tx
      .select({ inviteId: workspaceInviteOutbox.inviteId })
      .from(workspaceInviteOutbox)
      .where(eq(workspaceInviteOutbox.id, outboxId))
      .limit(1);
    if (!reference) return null;
    // All invitation transitions lock the invite before its outbox rows.
    const [invite] = await tx
      .select()
      .from(workspaceInvite)
      .where(eq(workspaceInvite.id, reference.inviteId))
      .for("update")
      .limit(1);
    if (!invite) return null;
    const [row] = await tx
      .select()
      .from(workspaceInviteOutbox)
      .where(eq(workspaceInviteOutbox.id, outboxId))
      .for("update")
      .limit(1);
    const now = new Date();
    if (
      !row ||
      !canClaimWorkspaceInviteDelivery({
        leaseExpiresAt: row.leaseExpiresAt,
        now,
        status: row.status,
      })
    )
      return null;
    if (
      invite.acceptedAt ||
      invite.rejectedAt ||
      invite.revokedAt ||
      invite.expiredAt ||
      row.expiresAt <= now ||
      row.deliveryVersion <= invite.activeDeliveryVersion
    ) {
      await tx
        .update(workspaceInviteOutbox)
        .set({
          leaseExpiresAt: null,
          leaseOwner: null,
          leaseToken: null,
          status: "superseded",
          updatedAt: now,
        })
        .where(eq(workspaceInviteOutbox.id, row.id));
      return null;
    }
    const [leased] = await tx
      .update(workspaceInviteOutbox)
      .set({
        attemptCount: sql`${workspaceInviteOutbox.attemptCount} + 1`,
        leaseExpiresAt: new Date(now.getTime() + 60_000),
        leaseOwner,
        leaseToken,
        status: "sending",
        updatedAt: now,
      })
      .where(eq(workspaceInviteOutbox.id, row.id))
      .returning();
    return leased ? { invite, row: leased } : null;
  });
  if (!claimed) return "unavailable";

  try {
    const token = decryptWorkspaceInviteToken({
      ciphertext: claimed.row.encryptedToken,
      keyVersion: claimed.row.encryptionKeyVersion,
      iv: claimed.row.encryptionIv,
      tag: claimed.row.encryptionTag,
    });
    const { createAuthEmailDelivery } = await import("#/lib/auth-email.server");
    const { resolvePublicAppUrl } = await import("#/lib/public-app-url");
    const delivery = createAuthEmailDelivery();
    delivery.assertConfigured();
    await delivery.send({
      purpose: "workspace_invite",
      to: claimed.invite.email,
      url: new URL(
        `/workspaces/invites/${token}`,
        resolvePublicAppUrl(),
      ).toString(),
    });

    const activated = await db.transaction(async (tx) => {
      const [invite] = await tx
        .select({ id: workspaceInvite.id })
        .from(workspaceInvite)
        .where(eq(workspaceInvite.id, claimed.invite.id))
        .for("update")
        .limit(1);
      if (!invite) return false;
      const completedAt = new Date();
      const [outbox] = await tx
        .update(workspaceInviteOutbox)
        .set({
          leaseExpiresAt: null,
          leaseOwner: null,
          leaseToken: null,
          sentAt: completedAt,
          status: "sent",
          updatedAt: completedAt,
        })
        .where(
          and(
            eq(workspaceInviteOutbox.id, claimed.row.id),
            eq(workspaceInviteOutbox.status, "sending"),
            eq(workspaceInviteOutbox.leaseOwner, leaseOwner),
            eq(workspaceInviteOutbox.leaseToken, leaseToken),
          ),
        )
        .returning();
      if (!outbox) return false;
      if (outbox.expiresAt <= completedAt) {
        await tx
          .update(workspaceInviteOutbox)
          .set({ status: "superseded", updatedAt: completedAt })
          .where(eq(workspaceInviteOutbox.id, outbox.id));
        return false;
      }
      const activatedRows = await tx
        .update(workspaceInvite)
        .set({
          activeDeliveryVersion: outbox.deliveryVersion,
          expiresAt: outbox.expiresAt,
          invitedBy: outbox.invitedBy,
          role: outbox.role,
          tokenHash: outbox.tokenHash,
          updatedAt: completedAt,
        })
        .where(
          and(
            eq(workspaceInvite.id, outbox.inviteId),
            lt(workspaceInvite.activeDeliveryVersion, outbox.deliveryVersion),
            isNull(workspaceInvite.acceptedAt),
            isNull(workspaceInvite.rejectedAt),
            isNull(workspaceInvite.revokedAt),
            isNull(workspaceInvite.expiredAt),
          ),
        )
        .returning({ id: workspaceInvite.id });
      if (activatedRows.length !== 1) {
        await tx
          .update(workspaceInviteOutbox)
          .set({ status: "superseded", updatedAt: new Date() })
          .where(eq(workspaceInviteOutbox.id, outbox.id));
      }
      return activatedRows.length === 1;
    });
    return activated ? "sent" : "unavailable";
  } catch {
    await db
      .update(workspaceInviteOutbox)
      .set({
        lastErrorAt: new Date(),
        leaseExpiresAt: null,
        leaseOwner: null,
        leaseToken: null,
        status: "failed",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(workspaceInviteOutbox.id, claimed.row.id),
          eq(workspaceInviteOutbox.status, "sending"),
          eq(workspaceInviteOutbox.leaseOwner, leaseOwner),
          eq(workspaceInviteOutbox.leaseToken, leaseToken),
        ),
      );
    return "unavailable";
  }
}

export async function retryWorkspaceInvitationDeliveries(
  limit = 20,
  leaseOwner = `workspace-invite-worker:${process.pid}:${randomUUID()}`,
) {
  const rows = await db
    .select({ id: workspaceInviteOutbox.id })
    .from(workspaceInviteOutbox)
    .where(
      or(
        inArray(workspaceInviteOutbox.status, ["pending", "failed"]),
        and(
          eq(workspaceInviteOutbox.status, "sending"),
          lte(workspaceInviteOutbox.leaseExpiresAt, new Date()),
        ),
      ),
    )
    .orderBy(asc(workspaceInviteOutbox.createdAt))
    .limit(Math.max(1, Math.min(100, limit)));
  return Promise.all(
    rows.map((row) => deliverWorkspaceInvitationOutbox(row.id, leaseOwner)),
  );
}

async function supersedeWorkspaceInvitationDeliveries(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  inviteId: string,
  now: Date,
) {
  await tx
    .update(workspaceInviteOutbox)
    .set({
      leaseExpiresAt: null,
      leaseOwner: null,
      leaseToken: null,
      status: "superseded",
      updatedAt: now,
    })
    .where(
      and(
        eq(workspaceInviteOutbox.inviteId, inviteId),
        inArray(workspaceInviteOutbox.status, ["pending", "failed", "sending"]),
      ),
    );
}

export async function cancelWorkspaceInviteForUser(
  userId: string,
  idOrSlug: string,
  inviteId: string,
): Promise<
  { cancelled_count: number } | { error: string; status?: number } | null
> {
  const existing = await getMutableWorkspaceForUser(userId, idOrSlug);

  if (!existing) {
    return null;
  }

  if ("error" in existing) {
    return { error: "Only workspace admins can cancel invites.", status: 403 };
  }

  if (typeof inviteId !== "string" || inviteId.trim().length < 1) {
    return { error: "invite_id must be a non-empty string.", status: 400 };
  }

  return db.transaction(async (tx) => {
    const [lockedWorkspace] = await tx
      .select({ ownerId: workspace.userId })
      .from(workspace)
      .where(eq(workspace.id, existing.id))
      .for("key share")
      .limit(1);
    if (!lockedWorkspace) return { cancelled_count: 0 };
    if (lockedWorkspace.ownerId !== userId) {
      const [actor] = await tx
        .select({ role: workspaceMember.role })
        .from(workspaceMember)
        .where(
          and(
            eq(workspaceMember.workspaceId, existing.id),
            eq(workspaceMember.userId, userId),
          ),
        )
        .for("update")
        .limit(1);
      if (actor?.role !== "admin") {
        return {
          error: "Only workspace admins can cancel invites.",
          status: 403,
        };
      }
    }
    const now = new Date();
    const [revoked] = await tx
      .update(workspaceInvite)
      .set({ revokedAt: now, revokedByUserId: userId, updatedAt: now })
      .where(
        and(
          eq(workspaceInvite.id, inviteId.trim()),
          eq(workspaceInvite.workspaceId, existing.id),
          isNull(workspaceInvite.acceptedAt),
          isNull(workspaceInvite.expiredAt),
          isNull(workspaceInvite.rejectedAt),
          isNull(workspaceInvite.revokedAt),
        ),
      )
      .returning({ id: workspaceInvite.id });
    if (!revoked) return { cancelled_count: 0 };
    await supersedeWorkspaceInvitationDeliveries(tx, revoked.id, now);
    await tx.insert(workspaceInviteAuditEvent).values({
      action: "revoked",
      actorUserId: userId,
      id: randomUUID(),
      inviteId: revoked.id,
      workspaceId: existing.id,
    });
    return { cancelled_count: 1 };
  });
}

export type WorkspaceInviteDecision = "accept" | "reject";

export async function decideWorkspaceInviteForUser(
  userId: string,
  userEmail: string,
  rawToken: string,
  decision: WorkspaceInviteDecision,
): Promise<
  { status: "accepted" | "rejected" } | { error: string; status: number }
> {
  const email = normalizeEmail(userEmail);
  const token = typeof rawToken === "string" ? rawToken.trim() : "";
  if (
    "error" in email ||
    !token.startsWith("agw-invite_") ||
    token.length > 128
  ) {
    return unavailableInvite();
  }

  return db.transaction(async (tx) => {
    const tokenHash = hashWorkspaceInviteToken(token);
    const [reference] = await tx
      .select({ workspaceId: workspaceInvite.workspaceId })
      .from(workspaceInvite)
      .where(eq(workspaceInvite.tokenHash, tokenHash))
      .limit(1);
    if (!reference) return unavailableInvite();
    // Match the workspace -> invite order used by re-invitation and revocation.
    const [targetWorkspace] = await tx
      .select({ ownerId: workspace.userId })
      .from(workspace)
      .where(eq(workspace.id, reference.workspaceId))
      .for("key share")
      .limit(1);
    if (!targetWorkspace || targetWorkspace.ownerId === userId) {
      return unavailableInvite();
    }
    const [invite] = await tx
      .select()
      .from(workspaceInvite)
      .where(eq(workspaceInvite.tokenHash, tokenHash))
      .for("update")
      .limit(1);

    if (
      !invite ||
      invite.email !== email.value ||
      invite.acceptedAt ||
      invite.rejectedAt ||
      invite.revokedAt ||
      invite.expiredAt
    ) {
      return unavailableInvite();
    }

    const [existingMember] = await tx
      .select({ id: workspaceMember.id })
      .from(workspaceMember)
      .where(
        and(
          eq(workspaceMember.workspaceId, invite.workspaceId),
          eq(workspaceMember.userId, userId),
        ),
      )
      .for("update")
      .limit(1);
    if (existingMember) return unavailableInvite();

    const now = new Date();
    if (invite.expiresAt.getTime() <= now.getTime()) {
      const [expired] = await tx
        .update(workspaceInvite)
        .set({ expiredAt: now, updatedAt: now })
        .where(
          and(
            eq(workspaceInvite.id, invite.id),
            isNull(workspaceInvite.acceptedAt),
            isNull(workspaceInvite.rejectedAt),
            isNull(workspaceInvite.revokedAt),
            isNull(workspaceInvite.expiredAt),
            lte(workspaceInvite.expiresAt, now),
          ),
        )
        .returning({ id: workspaceInvite.id });
      if (expired) {
        await supersedeWorkspaceInvitationDeliveries(tx, invite.id, now);
        await tx.insert(workspaceInviteAuditEvent).values({
          action: "expired",
          actorUserId: userId,
          id: randomUUID(),
          inviteId: invite.id,
          workspaceId: invite.workspaceId,
        });
      }
      return unavailableInvite();
    }

    if (decision === "accept") {
      const inviteRole = normalizeStoredAssignableRole(invite.role);
      if (!inviteRole) return unavailableInvite();

      const [accepted] = await tx
        .update(workspaceInvite)
        .set({ acceptedAt: now, acceptedByUserId: userId, updatedAt: now })
        .where(
          and(
            eq(workspaceInvite.id, invite.id),
            isNull(workspaceInvite.acceptedAt),
            isNull(workspaceInvite.rejectedAt),
            isNull(workspaceInvite.revokedAt),
            isNull(workspaceInvite.expiredAt),
            gt(workspaceInvite.expiresAt, now),
          ),
        )
        .returning({ id: workspaceInvite.id });
      if (!accepted) return unavailableInvite();
      await tx
        .insert(workspaceMember)
        .values({
          createdAt: now,
          id: randomUUID(),
          role: inviteRole,
          userId,
          workspaceId: invite.workspaceId,
        })
        .onConflictDoUpdate({
          target: [workspaceMember.workspaceId, workspaceMember.userId],
          set: { role: inviteRole },
        });
    } else {
      const [rejected] = await tx
        .update(workspaceInvite)
        .set({ rejectedAt: now, rejectedByUserId: userId, updatedAt: now })
        .where(
          and(
            eq(workspaceInvite.id, invite.id),
            isNull(workspaceInvite.acceptedAt),
            isNull(workspaceInvite.rejectedAt),
            isNull(workspaceInvite.revokedAt),
            isNull(workspaceInvite.expiredAt),
            gt(workspaceInvite.expiresAt, now),
          ),
        )
        .returning({ id: workspaceInvite.id });
      if (!rejected) return unavailableInvite();
    }

    await supersedeWorkspaceInvitationDeliveries(tx, invite.id, now);
    await tx.insert(workspaceInviteAuditEvent).values({
      action: decision === "accept" ? "accepted" : "rejected",
      actorUserId: userId,
      id: randomUUID(),
      inviteId: invite.id,
      workspaceId: invite.workspaceId,
    });
    return { status: decision === "accept" ? "accepted" : "rejected" };
  });
}

function unavailableInvite() {
  return {
    error: "This invitation is unavailable.",
    status: 404,
  } as const;
}

export function hashWorkspaceInviteToken(token: string) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function encryptWorkspaceInviteToken(token: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv(
    "aes-256-gcm",
    workspaceInvitationEncryptionKey(),
    iv,
  );
  const ciphertext = Buffer.concat([
    cipher.update(token, "utf8"),
    cipher.final(),
  ]);
  return {
    ciphertext: ciphertext.toString("base64url"),
    iv: iv.toString("base64url"),
    keyVersion: 1,
    tag: cipher.getAuthTag().toString("base64url"),
  };
}

function decryptWorkspaceInviteToken(input: {
  ciphertext: string;
  iv: string;
  keyVersion: number;
  tag: string;
}) {
  if (input.keyVersion !== 1) {
    throw new Error("Unsupported workspace invitation encryption key version.");
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    workspaceInvitationEncryptionKey(),
    Buffer.from(input.iv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(input.tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(input.ciphertext, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

function workspaceInvitationEncryptionKey() {
  const secret = process.env.WORKSPACE_INVITATION_ENCRYPTION_KEY?.trim();
  if (!secret) {
    throw new Error("WORKSPACE_INVITATION_ENCRYPTION_KEY is required.");
  }
  return createHash("sha256").update(secret, "utf8").digest();
}

export function normalizeEmail(
  input: unknown,
): { value: string } | { error: string } {
  if (typeof input !== "string") {
    return { error: "email must be a string." };
  }

  const value = input.trim().toLowerCase();

  // Deliberately conservative: one @, non-empty local + domain with a dot.
  if (
    value.length < 3 ||
    value.length > 320 ||
    !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)
  ) {
    return { error: "email must be a valid email address." };
  }

  return { value };
}

export function normalizeInviteRole(
  input: unknown,
): { value: WorkspaceRole } | { error: string } {
  if (input === undefined || input === null || input === "") {
    return { value: "member" };
  }

  if (
    typeof input === "string" &&
    ASSIGNABLE_INVITE_ROLES.has(input as WorkspaceRole)
  ) {
    return { value: input as WorkspaceRole };
  }

  return { error: "role must be admin, member, or viewer." };
}

export function normalizeWorkspaceInput(
  input: WorkspaceWriteInput,
  options: { requireNameAndSlug: boolean },
):
  | {
      value: NormalizedWorkspaceWrite;
    }
  | { error: string } {
  const value: Partial<typeof workspace.$inferInsert> = {};

  if (input.name !== undefined || options.requireNameAndSlug) {
    const name = normalizeBoundedString(input.name, 1, 100, "Workspace name");
    if ("error" in name) return name;
    value.name = name.value;
  }

  if (input.slug !== undefined || options.requireNameAndSlug) {
    const slug = normalizeBoundedString(input.slug, 1, 50, "Workspace slug");
    if ("error" in slug) return slug;
    if (!WORKSPACE_SLUG_PATTERN.test(slug.value)) {
      return {
        error:
          "Workspace slug must use lowercase letters, numbers, and hyphens.",
      };
    }
    value.slug = slug.value;
  }

  if (input.description !== undefined) {
    const description = normalizeNullableString(
      input.description,
      500,
      "Description",
    );
    if ("error" in description) return description;
    value.description = description.value;
  }

  if (input.default_text_model !== undefined) {
    const model = normalizeNullableString(
      input.default_text_model,
      200,
      "Default text model",
    );
    if ("error" in model) return model;
    value.defaultTextModel = model.value;
  }

  if (input.default_image_model !== undefined) {
    const model = normalizeNullableString(
      input.default_image_model,
      200,
      "Default image model",
    );
    if ("error" in model) return model;
    value.defaultImageModel = model.value;
  }

  if (input.default_provider_sort !== undefined) {
    const sort = normalizeNullableString(
      input.default_provider_sort,
      40,
      "Default provider sort",
    );
    if ("error" in sort) return sort;
    if (sort.value !== null && !PROVIDER_SORTS.has(sort.value)) {
      return {
        error:
          "Default provider sort must be price, throughput, latency, or exacto.",
      };
    }
    value.defaultProviderSort = sort.value;
  }

  if (
    input.daily_budget_micro_usd !== undefined ||
    input.weekly_budget_micro_usd !== undefined ||
    input.monthly_budget_usd !== undefined ||
    input.monthly_budget_micro_usd !== undefined ||
    input.lifetime_budget_micro_usd !== undefined
  ) {
    if (input.daily_budget_micro_usd !== undefined) {
      value.dailyBudgetMicroUsd = readNullableMicroUsdAmount(
        input.daily_budget_micro_usd,
        1_000_000,
      );
    }
    if (input.weekly_budget_micro_usd !== undefined) {
      value.weeklyBudgetMicroUsd = readNullableMicroUsdAmount(
        input.weekly_budget_micro_usd,
        1_000_000,
      );
    }
    if (input.monthly_budget_micro_usd !== undefined) {
      value.monthlyBudgetMicroUsd = readNullableMicroUsdAmount(
        input.monthly_budget_micro_usd,
        1_000_000,
      );
    } else if (input.monthly_budget_usd !== undefined) {
      value.monthlyBudgetMicroUsd = readNullableUsdMicroAmount(
        input.monthly_budget_usd,
        1_000_000,
      );
    }
    if (input.lifetime_budget_micro_usd !== undefined) {
      value.lifetimeBudgetMicroUsd = readNullableMicroUsdAmount(
        input.lifetime_budget_micro_usd,
        10_000_000,
      );
    }
  }

  if (input.is_observability_io_logging_enabled !== undefined) {
    if (typeof input.is_observability_io_logging_enabled !== "boolean") {
      return {
        error: "is_observability_io_logging_enabled must be a boolean.",
      };
    }
    value.isObservabilityIoLoggingEnabled =
      input.is_observability_io_logging_enabled;
  }

  if (input.is_observability_broadcast_enabled !== undefined) {
    if (typeof input.is_observability_broadcast_enabled !== "boolean") {
      return { error: "is_observability_broadcast_enabled must be a boolean." };
    }
    value.isObservabilityBroadcastEnabled =
      input.is_observability_broadcast_enabled;
  }

  if (input.is_data_discount_logging_enabled !== undefined) {
    if (typeof input.is_data_discount_logging_enabled !== "boolean") {
      return { error: "is_data_discount_logging_enabled must be a boolean." };
    }
    value.isDataDiscountLoggingEnabled = input.is_data_discount_logging_enabled;
  }

  if (input.io_logging_sampling_rate !== undefined) {
    const rate = input.io_logging_sampling_rate;
    if (
      typeof rate !== "number" ||
      !Number.isFinite(rate) ||
      rate < 0.0001 ||
      rate > 1
    ) {
      return {
        error: "io_logging_sampling_rate must be between 0.0001 and 1.",
      };
    }
    value.ioLoggingSamplingRatePpm = Math.round(rate * 1_000_000);
  }

  if (input.io_logging_api_key_ids !== undefined) {
    if (input.io_logging_api_key_ids === null) {
      value.ioLoggingApiKeyIds = null;
    } else if (
      Array.isArray(input.io_logging_api_key_ids) &&
      input.io_logging_api_key_ids.every((item) => Number.isSafeInteger(item))
    ) {
      value.ioLoggingApiKeyIds = JSON.stringify(input.io_logging_api_key_ids);
    } else {
      return {
        error: "io_logging_api_key_ids must be an array of integers or null.",
      };
    }
  }

  return { value: value as NormalizedWorkspaceWrite };
}

export function normalizeMemberUserIds(
  input: Array<string>,
): { value: Array<string> } | { error: string } {
  if (!Array.isArray(input) || input.length < 1 || input.length > 100) {
    return { error: "user_ids must contain between 1 and 100 user ids." };
  }

  const values = [...new Set(input.map((item) => item.trim()))];

  if (values.some((item) => item.length < 1 || item.length > 160)) {
    return {
      error: "Each user id must be a non-empty string up to 160 characters.",
    };
  }

  return { value: values };
}

// Admin-gated workspace fetch for mutations. Resolves the caller's role first
// (owner is implicitly admin), then returns the full row only for owner/admin.
// member-tier callers get { error: 'forbidden' } (-> 403); unknown / non-member
// workspaces get null (-> 404). Keeps every member/budget/settings mutation on
// a single server-side enforcement path.
async function getMutableWorkspaceForUser(
  userId: string,
  idOrSlug: string,
): Promise<WorkspaceRow | { error: "forbidden" } | null> {
  const gate = await requireWorkspaceAdminForUser(userId, idOrSlug);

  if ("error" in gate) {
    return gate.error === "forbidden" ? { error: "forbidden" } : null;
  }

  const [row] = await db
    .select()
    .from(workspace)
    .where(eq(workspace.id, gate.workspaceId))
    .limit(1);

  return row ?? null;
}

export function normalizeStoredRole(role: unknown): WorkspaceRole | null {
  return typeof role === "string" &&
    (WORKSPACE_ROLES as ReadonlyArray<string>).includes(role)
    ? (role as WorkspaceRole)
    : null;
}

function normalizeStoredAssignableRole(
  role: unknown,
): Exclude<WorkspaceRole, "owner"> | null {
  const normalized = normalizeStoredRole(role);
  return normalized && normalized !== "owner" ? normalized : null;
}

async function getWorkspaceRowForUser(userId: string, idOrSlug: string) {
  const [row] = await db
    .select()
    .from(workspace)
    .where(
      and(
        eq(workspace.userId, userId),
        or(eq(workspace.id, idOrSlug), eq(workspace.slug, idOrSlug)),
      ),
    )
    .limit(1);

  return row ?? null;
}

async function getAccessibleWorkspaceRowForUser(
  userId: string,
  idOrSlug: string,
) {
  const owned = await getWorkspaceRowForUser(userId, idOrSlug);

  if (owned) {
    return owned;
  }

  const rows = await db
    .select({ row: workspace })
    .from(workspace)
    .innerJoin(
      workspaceMember,
      and(
        eq(workspaceMember.workspaceId, workspace.id),
        eq(workspaceMember.userId, userId),
        inArray(workspaceMember.role, WORKSPACE_ROLES),
      ),
    )
    .where(or(eq(workspace.id, idOrSlug), eq(workspace.slug, idOrSlug)))
    .limit(2);

  // Slugs are currently unique per owner, not globally. Refuse an ambiguous
  // member lookup instead of selecting another owner's workspace arbitrarily.
  return rows.length === 1 ? rows[0].row : null;
}

function toOpenRouterWorkspace(row: WorkspaceRow): OpenRouterWorkspace {
  return {
    created_at: row.createdAt.toISOString(),
    created_by: row.createdBy,
    daily_budget:
      row.dailyBudgetMicroUsd === null
        ? null
        : microUsdToUsd(row.dailyBudgetMicroUsd),
    daily_budget_micro_usd: row.dailyBudgetMicroUsd,
    default_image_model: row.defaultImageModel,
    default_provider_sort: row.defaultProviderSort,
    default_text_model: row.defaultTextModel,
    description: row.description,
    id: row.id,
    io_logging_api_key_ids: parseJsonIntegerArray(row.ioLoggingApiKeyIds),
    io_logging_sampling_rate: row.ioLoggingSamplingRatePpm / 1_000_000,
    is_data_discount_logging_enabled: row.isDataDiscountLoggingEnabled,
    is_observability_broadcast_enabled: row.isObservabilityBroadcastEnabled,
    is_observability_io_logging_enabled: row.isObservabilityIoLoggingEnabled,
    lifetime_budget:
      row.lifetimeBudgetMicroUsd === null
        ? null
        : microUsdToUsd(row.lifetimeBudgetMicroUsd),
    lifetime_budget_micro_usd: row.lifetimeBudgetMicroUsd,
    monthly_budget:
      row.monthlyBudgetMicroUsd === null
        ? null
        : microUsdToUsd(row.monthlyBudgetMicroUsd),
    monthly_budget_micro_usd: row.monthlyBudgetMicroUsd,
    name: row.name,
    slug: row.slug,
    updated_at: row.updatedAt?.toISOString() ?? null,
    weekly_budget:
      row.weeklyBudgetMicroUsd === null
        ? null
        : microUsdToUsd(row.weeklyBudgetMicroUsd),
    weekly_budget_micro_usd: row.weeklyBudgetMicroUsd,
  };
}

function toOpenRouterWorkspaceProfile(
  row: Pick<
    WorkspaceRow,
    "createdAt" | "createdBy" | "description" | "id" | "name" | "slug" | "updatedAt"
  >,
): OpenRouterWorkspaceProfile {
  return {
    created_at: row.createdAt.toISOString(),
    created_by: row.createdBy,
    description: row.description,
    id: row.id,
    name: row.name,
    slug: row.slug,
    updated_at: row.updatedAt?.toISOString() ?? null,
  };
}

function toOpenRouterWorkspaceBudget(
  row: WorkspaceRow,
  interval: WorkspaceBudgetInterval,
): OpenRouterWorkspaceBudget {
  const limitMicroUsd = readWorkspaceBudgetMicroUsd(row, interval);

  return {
    created_at: row.createdAt.toISOString(),
    id: `${row.id}:${interval}`,
    limit_usd: limitMicroUsd === null ? null : microUsdToUsd(limitMicroUsd),
    reset_interval: interval,
    updated_at: (row.updatedAt ?? row.createdAt).toISOString(),
    workspace_id: row.id,
  };
}

function buildWorkspaceBudgetCapability() {
  return {
    dashboard_entrypoint: "/dashboard#workspace-budget",
    object: "workspace_budget_capability",
    openrouter_reference: {
      facts: [
        "OpenRouter Workspaces expose budget controls alongside keys and members.",
        "This gateway persists daily, weekly, monthly, and lifetime workspace budget limits.",
        "Daily, weekly, monthly, and lifetime budgets are enforced before provider dispatch; resetting intervals use UTC calendar boundaries.",
      ],
      surface: "OpenRouter Workspaces/Billing",
      url: "https://openrouter.ai/settings/credits",
    },
    enforced_intervals: WORKSPACE_BUDGET_INTERVALS,
    supported_intervals: WORKSPACE_BUDGET_INTERVALS,
  };
}

function readWorkspaceBudgetMicroUsd(
  row: WorkspaceRow,
  interval: WorkspaceBudgetInterval,
) {
  if (interval === "daily") return row.dailyBudgetMicroUsd;
  if (interval === "weekly") return row.weeklyBudgetMicroUsd;
  if (interval === "lifetime") return row.lifetimeBudgetMicroUsd;
  return row.monthlyBudgetMicroUsd;
}

function workspaceBudgetUpdateForInterval(
  interval: WorkspaceBudgetInterval,
  limitMicroUsd: number | null,
) {
  if (interval === "daily") return { dailyBudgetMicroUsd: limitMicroUsd };
  if (interval === "weekly") return { weeklyBudgetMicroUsd: limitMicroUsd };
  if (interval === "lifetime") return { lifetimeBudgetMicroUsd: limitMicroUsd };
  return { monthlyBudgetMicroUsd: limitMicroUsd };
}

function workspaceBudgetLimitsWithCandidate(
  row: WorkspaceRow,
  interval: WorkspaceBudgetInterval,
  limitMicroUsd: number | null,
) {
  return {
    daily: interval === "daily" ? limitMicroUsd : row.dailyBudgetMicroUsd,
    weekly: interval === "weekly" ? limitMicroUsd : row.weeklyBudgetMicroUsd,
    monthly: interval === "monthly" ? limitMicroUsd : row.monthlyBudgetMicroUsd,
    lifetime:
      interval === "lifetime" ? limitMicroUsd : row.lifetimeBudgetMicroUsd,
  } satisfies Record<WorkspaceBudgetInterval, number | null>;
}

function validateWorkspaceBudgetOrdering(
  limits: Record<WorkspaceBudgetInterval, number | null>,
): { ok: true } | { error: string } {
  const orderedPairs: Array<
    [narrower: WorkspaceBudgetInterval, broader: WorkspaceBudgetInterval]
  > = [
    ["daily", "weekly"],
    ["weekly", "monthly"],
    ["monthly", "lifetime"],
  ];

  for (const [narrower, broader] of orderedPairs) {
    const narrowerLimit = limits[narrower];
    const broaderLimit = limits[broader];

    if (
      narrowerLimit !== null &&
      broaderLimit !== null &&
      broaderLimit <= narrowerLimit
    ) {
      return {
        error:
          "Workspace budget limits must strictly increase as the reset interval broadens: lifetime > monthly > weekly > daily.",
      };
    }
  }

  return { ok: true };
}

function toOpenRouterWorkspaceMember(
  row: WorkspaceMemberRow,
): OpenRouterWorkspaceMember | null {
  const role = normalizeStoredRole(row.role);
  if (!role) return null;

  return {
    created_at: row.createdAt.toISOString(),
    id: row.id,
    role,
    user_id: row.userId,
    workspace_id: row.workspaceId,
  };
}

function toOpenRouterWorkspaceInvite(
  row: typeof workspaceInvite.$inferSelect,
): OpenRouterWorkspaceInvite | null {
  const role = normalizeStoredAssignableRole(row.role);
  if (!role) return null;

  return {
    created_at: row.createdAt.toISOString(),
    email: row.email,
    expires_at: row.expiresAt.toISOString(),
    id: row.id,
    invited_by: row.invitedBy,
    role,
    workspace_id: row.workspaceId,
  };
}

function normalizeBoundedString(
  input: unknown,
  minLength: number,
  maxLength: number,
  label: string,
): { value: string } | { error: string } {
  if (typeof input !== "string") {
    return { error: `${label} must be a string.` };
  }

  const value = input.trim();

  if (value.length < minLength || value.length > maxLength) {
    return { error: `${label} must be ${minLength}-${maxLength} characters.` };
  }

  return { value };
}

function normalizeNullableString(
  input: unknown,
  maxLength: number,
  label: string,
): { value: string | null } | { error: string } {
  if (input === null) {
    return { value: null };
  }

  if (typeof input !== "string") {
    return { error: `${label} must be a string or null.` };
  }

  const value = input.trim();
  return value.length <= maxLength
    ? { value: value || null }
    : { error: `${label} must be at most ${maxLength} characters.` };
}

function parseJsonIntegerArray(value: string | null) {
  if (!value) {
    return null;
  }

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) &&
      parsed.every((item) => Number.isSafeInteger(item))
      ? parsed
      : null;
  } catch {
    return null;
  }
}

function clampInteger(value: number, min: number, max: number) {
  return Number.isSafeInteger(value)
    ? Math.min(max, Math.max(min, value))
    : min;
}

function readNullableUsdMicroAmount(input: unknown, maxUsd: number) {
  if (input === "" || input === null || input === undefined) {
    return null;
  }

  const value = typeof input === "number" ? input : Number(input);

  if (!Number.isFinite(value) || value <= 0) {
    return null;
  }

  return Math.min(maxUsd * 1_000_000, Math.round(value * 1_000_000));
}

function readNullableMicroUsdAmount(input: unknown, maxUsd: number) {
  if (input === "" || input === null || input === undefined) {
    return null;
  }

  const value = typeof input === "number" ? input : Number(input);

  if (!Number.isSafeInteger(value) || value <= 0) {
    return null;
  }

  return Math.min(maxUsd * 1_000_000, value);
}

function microUsdToUsd(input: number) {
  return Number((input / 1_000_000).toFixed(6));
}

function normalizeWorkspaceBudgetInterval(
  interval: string,
): { value: WorkspaceBudgetInterval } | { error: string } {
  const normalized = interval.trim().toLowerCase();

  if (
    !WORKSPACE_BUDGET_INTERVALS.includes(normalized as WorkspaceBudgetInterval)
  ) {
    return {
      error:
        "Workspace budget interval must be daily, weekly, monthly, or lifetime.",
    };
  }

  return { value: normalized as WorkspaceBudgetInterval };
}

function isUniqueViolation(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}

import { createHash, createHmac, randomUUID } from "node:crypto";

import { and, eq, isNull, ne } from "drizzle-orm";

import { db } from "#/db";
import {
  apiKey,
  apiKeyAuditEvent,
  workspace,
  workspaceMember,
} from "#/db/schema";
import { readCurrentSession } from "#/lib/session.server";
import {
  evaluateWorkspaceCapability,
  parseWorkspaceDeveloperBillingRolesEnabled,
} from "#/lib/workspace-capabilities";
import {
  ensureDefaultWorkspaceForUser,
  resolveWorkspaceCapabilityRoleForUser,
  resolveWorkspaceRoleForUser,
} from "#/lib/workspaces.server";

export const RETIRED_CHAT_PLATFORM_KEY_NAME = "__chat_platform__";
export const FIRST_PARTY_CHAT_KEY_NAME = "__first_party_chat__";

export function isRetiredChatPlatformKeyName(name: string): boolean {
  return name === RETIRED_CHAT_PLATFORM_KEY_NAME;
}

export function deriveFirstPartyChatKey(
  userId: string,
  workspaceId: string,
  secret: string,
) {
  return `sk-agw_internal_${createHmac("sha256", secret)
    .update(JSON.stringify(["first-party-chat", userId, workspaceId]))
    .digest("base64url")}`;
}

export function deriveFirstPartyChatKeyHashForUser(
  userId: string,
  workspaceId: string,
) {
  const secret = process.env.BETTER_AUTH_SECRET?.trim();
  if (!secret) {
    throw new Error("BETTER_AUTH_SECRET is required for first-party Chat.");
  }

  return createHash("sha256")
    .update(deriveFirstPartyChatKey(userId, workspaceId, secret))
    .digest("hex");
}

async function resolveFirstPartyChatWorkspaceContext(
  requestedWorkspaceId?: string,
) {
  const session = await readCurrentSession();
  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  const userId = session.user.id;
  const developerBillingRolesEnabled =
    parseWorkspaceDeveloperBillingRolesEnabled(
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
    );
  const workspaceId = requestedWorkspaceId
    ? (
        await (developerBillingRolesEnabled
          ? resolveWorkspaceCapabilityRoleForUser(
              userId,
              requestedWorkspaceId,
            )
          : resolveWorkspaceRoleForUser(userId, requestedWorkspaceId))
      )?.workspaceId
    : (await ensureDefaultWorkspaceForUser(userId)).id;
  if (!workspaceId) {
    throw new Response("Workspace not found", { status: 404 });
  }
  return { userId, workspaceId };
}

export async function resolveFirstPartyChatWorkspaceForCurrentUser(
  requestedWorkspaceId?: string,
) {
  return (await resolveFirstPartyChatWorkspaceContext(requestedWorkspaceId))
    .workspaceId;
}

type ChatKeyTransaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0];

async function requireFirstPartyChatInferenceWithTransaction(
  tx: ChatKeyTransaction,
  userId: string,
  workspaceId: string,
): Promise<void> {
  const [lockedWorkspace] = await tx
    .select({ id: workspace.id, userId: workspace.userId })
    .from(workspace)
    .where(eq(workspace.id, workspaceId))
    .for("update")
    .limit(1);
  if (!lockedWorkspace) {
    throw new Response("Workspace not found", { status: 404 });
  }

  const persistedRole =
    lockedWorkspace.userId === userId
      ? "owner"
      : (
          await tx
            .select({ role: workspaceMember.role })
            .from(workspaceMember)
            .where(
              and(
                eq(workspaceMember.workspaceId, workspaceId),
                eq(workspaceMember.userId, userId),
              ),
            )
            .for("update")
            .limit(1)
        )[0]?.role;
  const inferenceCapability = evaluateWorkspaceCapability(
    persistedRole,
    "inference_execute",
    {
      developerBillingRolesEnabled:
        parseWorkspaceDeveloperBillingRolesEnabled(
          process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
        ),
    },
  );
  if (inferenceCapability.decision !== "allow") {
    throw new Response("Workspace not found", { status: 404 });
  }
}

export async function requireFirstPartyChatInferenceForCurrentUser(
  workspaceId: string,
): Promise<void> {
  const session = await readCurrentSession();
  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  await db.transaction((tx) =>
    requireFirstPartyChatInferenceWithTransaction(
      tx,
      session.user.id,
      workspaceId,
    ),
  );
}

export async function ensureFirstPartyChatKeyForCurrentUser(
  requestedWorkspaceId?: string,
): Promise<{
  id: string;
  key: string;
  name: string;
  workspaceId: string;
}> {
  const { userId, workspaceId } =
    await resolveFirstPartyChatWorkspaceContext(requestedWorkspaceId);

  return db.transaction(async (tx) => {
    await requireFirstPartyChatInferenceWithTransaction(
      tx,
      userId,
      workspaceId,
    );

    const secret = process.env.BETTER_AUTH_SECRET?.trim();
    if (!secret) {
      throw new Error("BETTER_AUTH_SECRET is required for first-party Chat.");
    }
    const key = deriveFirstPartyChatKey(userId, workspaceId, secret);
    const keyHash = createHash("sha256").update(key).digest("hex");

    const activeKeys = await tx
      .select({ id: apiKey.id, keyHash: apiKey.keyHash })
      .from(apiKey)
      .where(
        and(
          eq(apiKey.userId, userId),
          eq(apiKey.name, FIRST_PARTY_CHAT_KEY_NAME),
          eq(apiKey.workspaceId, workspaceId),
          isNull(apiKey.revokedAt),
        ),
      )
      .orderBy(apiKey.id)
      .for("update");
    const existing = activeKeys.find(
      (candidate) => candidate.keyHash === keyHash,
    );
    const hasStaleKeys = activeKeys.some(
      (candidate) => candidate.keyHash !== keyHash,
    );
    if (existing && !hasStaleKeys) {
      return {
        id: existing.id,
        key,
        name: FIRST_PARTY_CHAT_KEY_NAME,
        workspaceId,
      };
    }

    const revokedAt = new Date();
    const revokedKeys = await tx
      .update(apiKey)
      .set({ revokedAt })
      .where(
        and(
          eq(apiKey.userId, userId),
          eq(apiKey.name, FIRST_PARTY_CHAT_KEY_NAME),
          eq(apiKey.workspaceId, workspaceId),
          ne(apiKey.keyHash, keyHash),
          isNull(apiKey.revokedAt),
        ),
      )
      .returning({ id: apiKey.id });

    const [inserted] = existing
      ? []
      : await tx
          .insert(apiKey)
          .values({
            id: randomUUID(),
            name: FIRST_PARTY_CHAT_KEY_NAME,
            keyHash,
            keyPrefix: key.slice(0, 12),
            keyLast4: key.slice(-4),
            requestsPerMinute: 240,
            userId,
            workspaceId,
          })
          .onConflictDoNothing({ target: apiKey.keyHash })
          .returning({ id: apiKey.id });

    let id = existing?.id ?? inserted?.id;
    if (!id) {
      const [conflictWinner] = await tx
        .select({ id: apiKey.id })
        .from(apiKey)
        .where(
          and(
            eq(apiKey.userId, userId),
            eq(apiKey.name, FIRST_PARTY_CHAT_KEY_NAME),
            eq(apiKey.workspaceId, workspaceId),
            eq(apiKey.keyHash, keyHash),
            isNull(apiKey.revokedAt),
          ),
        )
        .limit(1);
      id = conflictWinner?.id;
    }
    if (!id) {
      throw new Error("First-party Chat key could not be resolved.");
    }

    const auditMetadata = JSON.stringify({
      reason: "first_party_chat_key_rotation",
      workspaceId,
    });
    if (revokedKeys.length > 0) {
      await tx.insert(apiKeyAuditEvent).values(
        revokedKeys.map((revokedKey) => ({
          id: randomUUID(),
          action: "revoke",
          actorApiKeyId: null,
          metadata: auditMetadata,
          targetApiKeyId: revokedKey.id,
          userId,
        })),
      );
    }
    if (inserted) {
      await tx.insert(apiKeyAuditEvent).values({
        id: randomUUID(),
        action: "create",
        actorApiKeyId: null,
        metadata: auditMetadata,
        targetApiKeyId: inserted.id,
        userId,
      });
    }

    return { id, key, name: FIRST_PARTY_CHAT_KEY_NAME, workspaceId };
  });
}

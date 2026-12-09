import "./load-env.ts";

import { randomUUID } from "node:crypto";

import { eq, inArray } from "drizzle-orm";

import { db } from "../../src/db/index.ts";
import {
  providerCredential,
  workspace,
  workspaceMember,
} from "../../src/db/schema.ts";
import {
  createProviderCredentialForUser,
  findByokCredentialForRoute,
  findByokCredentialsForRoute,
} from "../../src/lib/byok.server.ts";
import {
  createOpenRouterWorkspaceForUser,
  ensureDefaultWorkspaceForUser,
} from "../../src/lib/workspaces.server.ts";
import { getAuthCookie } from "./auth.ts";
import { baseUrl, configureFetchProxy } from "./http.ts";

configureFetchProxy();

type Assertion = { name: string; passed: boolean; value?: unknown };

const assertions: Array<Assertion> = [];
const credentialIds: Array<string> = [];
const suffix = randomUUID();
let workspaceBId = "";

try {
  const cookie = await getAuthCookie({});
  const userId = await readSessionUserId(cookie);
  const workspaceA = await ensureDefaultWorkspaceForUser(userId);
  const workspaceB = await createOpenRouterWorkspaceForUser(userId, {
    name: `BYOK routing smoke ${suffix}`,
    slug: `byok-routing-${suffix.slice(0, 12)}`,
  });

  if ("error" in workspaceB) {
    throw new Error(workspaceB.error);
  }

  workspaceBId = workspaceB.data.id;
  const credentialA = await createCredential(
    userId,
    workspaceA.id,
    `sk-provider-a-${suffix}`,
  );
  const credentialASecond = await createCredential(
    userId,
    workspaceA.id,
    `sk-provider-a-second-${suffix}`,
  );
  const credentialAFallback = await createCredential(
    userId,
    workspaceA.id,
    `sk-provider-a-fallback-${suffix}`,
    true,
  );
  await db
    .update(providerCredential)
    .set({ sortOrder: 0 })
    .where(eq(providerCredential.id, credentialA.id));
  await db
    .update(providerCredential)
    .set({ sortOrder: 1 })
    .where(eq(providerCredential.id, credentialASecond.id));
  const credentialB = await createCredential(
    userId,
    workspaceBId,
    `sk-provider-b-${suffix}`,
  );
  const personalCredential = await createCredential(
    userId,
    null,
    `sk-provider-personal-${suffix}`,
  );

  const selectedA = await selectCredential(userId, workspaceA.id);
  const selectedB = await selectCredential(userId, workspaceBId);
  const selectedPersonal = await selectCredential(userId, null);
  const selectedForWorkspaceMember = await selectCredential(
    `workspace-member-${suffix}`,
    workspaceA.id,
  );
  const orderedWorkspaceCredentials = await findByokCredentialsForRoute({
    modelId: "openai/gpt-4.1-mini",
    provider: "openai",
    userId,
    workspaceId: workspaceA.id,
  });

  assert(
    selectedA?.id === credentialA.id,
    "default_workspace_selects_its_credential",
    selectedA?.id,
  );
  assert(
    selectedB?.id === credentialB.id,
    "secondary_workspace_selects_its_credential",
    selectedB?.id,
  );
  assert(
    selectedPersonal?.id === personalCredential.id,
    "personal_scope_selects_only_null_workspace_credential",
    selectedPersonal?.id,
  );
  assert(
    selectedForWorkspaceMember?.id === credentialA.id,
    "workspace_credential_is_shared_independent_of_creator",
    selectedForWorkspaceMember?.id,
  );
  assert(
    new Set([selectedA?.id, selectedB?.id, selectedPersonal?.id]).size === 3,
    "workspace_scopes_never_share_a_selected_credential",
  );
  assert(
    JSON.stringify(orderedWorkspaceCredentials.map(({ id }) => id)) ===
      JSON.stringify([
        credentialA.id,
        credentialASecond.id,
        credentialAFallback.id,
      ]),
    "workspace_credentials_are_ordered_prioritized_then_fallback",
    orderedWorkspaceCredentials.map(({ id, isFallback, sortOrder }) => ({
      id,
      isFallback,
      sortOrder,
    })),
  );
} catch (error) {
  assert(false, "runtime_completed", readError(error));
} finally {
  if (credentialIds.length > 0) {
    await db
      .delete(providerCredential)
      .where(inArray(providerCredential.id, credentialIds));
  }

  if (workspaceBId) {
    await db
      .delete(workspaceMember)
      .where(eq(workspaceMember.workspaceId, workspaceBId));
    await db.delete(workspace).where(eq(workspace.id, workspaceBId));
  }
}

const passed = assertions.every((assertion) => assertion.passed);
const output = JSON.stringify(
    {
      assertions,
      checked_at: new Date().toISOString(),
      object: "byok.workspace_routing_smoke",
      passed,
    },
    null,
    2,
  );
process.stdout.write(`${output}\n`, () => process.exit(passed ? 0 : 1));

async function createCredential(
  userId: string,
  workspaceId: string | null,
  providerKey: string,
  isFallback = false,
) {
  const result = await createProviderCredentialForUser(userId, {
    isFallback,
    name: `BYOK routing ${workspaceId ?? "personal"}`,
    provider: "openai",
    providerKey,
    workspaceId,
  });

  if ("error" in result) {
    throw new Error(result.error);
  }

  credentialIds.push(result.id);
  return result;
}

function selectCredential(userId: string, workspaceId: string | null) {
  return findByokCredentialForRoute({
    modelId: "openai/gpt-4.1-mini",
    provider: "openai",
    userId,
    workspaceId,
  });
}

async function readSessionUserId(cookie: string) {
  const response = await fetch(`${baseUrl}/api/auth/get-session`, {
    headers: { cookie },
  });
  const body = (await response.json()) as { user?: { id?: unknown } };
  const userId = body.user?.id;

  if (!response.ok || typeof userId !== "string" || !userId) {
    throw new Error("session user unavailable");
  }

  return userId;
}

function assert(passed: boolean, name: string, value?: unknown) {
  assertions.push({ name, passed, ...(value === undefined ? {} : { value }) });
}

function readError(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

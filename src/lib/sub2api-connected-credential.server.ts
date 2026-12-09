import { eq } from "drizzle-orm";

import { db, schema } from "#/db";
import { readCurrentSession } from "#/lib/session.server";
import {
  resolveSub2ApiUserApiSession,
  type Sub2ApiSessionUser,
} from "#/lib/sub2api-user-auth.server";

type LocalUser = { id: string; email: string; name: string };
type UserLink = { coreUserId: number; coreEmailSnapshot: string };

type CoreGroup = {
  id: number;
  name: string;
  platform: string;
  status: string;
};

type CoreKey = {
  id: number;
  userId: number;
  key: string;
  name: string;
  groupId: number | null;
  status: string;
};

type CredentialSession = {
  user: Sub2ApiSessionUser;
  listAvailableGroups(): Promise<CoreGroup[]>;
  listKeys(filters: {
    groupId: number;
    name: string;
    status: "active";
  }): Promise<CoreKey[]>;
  createKey(input: { groupId: number; name: string }): Promise<CoreKey>;
};

type Dependencies = {
  readLocalSession?: () => Promise<{ user: LocalUser } | null>;
  findLink?: (localUserId: string) => Promise<UserLink | null>;
  resolveCoreSession?: (
    request: Request,
  ) => Promise<
    { ok: true; session: CredentialSession } | { ok: false; response: Response }
  >;
};

export type ConnectedSub2ApiCredential = {
  apiKey: string;
  coreUserId: number;
  groupId: number;
  id: string;
  label: string;
  provider: string;
};

type CoreEnvelopePage<T> = {
  items: T[];
  page: number;
  page_size: number;
  pages: number;
  total: number;
};

function credentialError(code: string, message: string, status: number) {
  return Response.json(
    { code, error: message },
    {
      status,
      headers: { "cache-control": "private, no-store", vary: "Cookie" },
    },
  );
}

async function findDatabaseLink(localUserId: string): Promise<UserLink | null> {
  const [link] = await db
    .select({
      coreUserId: schema.sub2apiUserLink.coreUserId,
      coreEmailSnapshot: schema.sub2apiUserLink.coreEmailSnapshot,
    })
    .from(schema.sub2apiUserLink)
    .where(eq(schema.sub2apiUserLink.localUserId, localUserId))
    .limit(1);
  return link ?? null;
}

function readGroup(value: unknown): CoreGroup | null {
  if (!value || typeof value !== "object") return null;
  const group = value as Record<string, unknown>;
  if (
    typeof group.id !== "number" ||
    typeof group.name !== "string" ||
    typeof group.platform !== "string" ||
    typeof group.status !== "string"
  )
    return null;
  return {
    id: group.id,
    name: group.name,
    platform: group.platform,
    status: group.status,
  };
}

function readKey(value: unknown): CoreKey | null {
  if (!value || typeof value !== "object") return null;
  const key = value as Record<string, unknown>;
  if (
    typeof key.id !== "number" ||
    typeof key.user_id !== "number" ||
    typeof key.key !== "string" ||
    typeof key.name !== "string" ||
    (typeof key.group_id !== "number" && key.group_id !== null) ||
    typeof key.status !== "string"
  )
    return null;
  return {
    id: key.id,
    userId: key.user_id,
    key: key.key,
    name: key.name,
    groupId: key.group_id,
    status: key.status,
  };
}

async function resolveCredentialSession(request: Request) {
  const resolved = await resolveSub2ApiUserApiSession(request);
  if (!resolved.ok) return resolved;
  const userApi = resolved.session;
  const session: CredentialSession = {
    user: userApi.user,
    async listAvailableGroups() {
      const result = await userApi.request<unknown[]>("/groups/available");
      if (!result.ok) throw result.response;
      if (!Array.isArray(result.data))
        throw credentialError(
          "core_invalid_response",
          "Gateway core returned invalid groups.",
          502,
        );
      const groups = result.data.map(readGroup);
      if (groups.some((group) => !group))
        throw credentialError(
          "core_invalid_response",
          "Gateway core returned invalid groups.",
          502,
        );
      return groups as CoreGroup[];
    },
    async listKeys(filters) {
      const query = new URLSearchParams({
        group_id: String(filters.groupId),
        page: "1",
        page_size: "100",
        search: filters.name,
        status: filters.status,
      });
      const result = await userApi.request<CoreEnvelopePage<unknown>>(
        `/keys?${query}`,
      );
      if (!result.ok) throw result.response;
      if (!result.data || !Array.isArray(result.data.items)) {
        throw credentialError(
          "core_invalid_response",
          "Gateway core returned invalid keys.",
          502,
        );
      }
      const keys = result.data.items.map(readKey);
      if (keys.some((key) => !key))
        throw credentialError(
          "core_invalid_response",
          "Gateway core returned invalid keys.",
          502,
        );
      return keys as CoreKey[];
    },
    async createKey(input) {
      const result = await userApi.request<unknown>("/keys", {
        method: "POST",
        headers: {
          "idempotency-key": `wheelrouter-core-key:${userApi.user.id}:${input.groupId}`,
        },
        body: JSON.stringify({ group_id: input.groupId, name: input.name }),
      });
      if (!result.ok) throw result.response;
      const key = readKey(result.data);
      if (!key)
        throw credentialError(
          "core_invalid_response",
          "Gateway core returned an invalid key.",
          502,
        );
      return key;
    },
  };
  return { ok: true as const, session };
}

function normalizeProvider(provider: string) {
  return provider.trim().toLowerCase();
}

function keyName(provider: string) {
  return `__wheelrouter_${provider}__`;
}

export async function resolveConnectedSub2ApiCredential(
  request: Request,
  provider: string,
  dependencies: Dependencies = {},
): Promise<
  | { ok: true; credential: ConnectedSub2ApiCredential }
  | { ok: false; response: Response }
> {
  const localSession = await (
    dependencies.readLocalSession ?? readCurrentSession
  )();
  if (!localSession) {
    return {
      ok: false,
      response: credentialError("unauthorized", "Unauthorized", 401),
    };
  }
  const link = await (dependencies.findLink ?? findDatabaseLink)(
    localSession.user.id,
  );
  if (!link) {
    return {
      ok: false,
      response: credentialError(
        "core_account_not_connected",
        "Gateway core account is not connected.",
        409,
      ),
    };
  }
  const core = await (
    dependencies.resolveCoreSession ?? resolveCredentialSession
  )(request);
  if (!core.ok) return core;
  if (core.session.user.id !== link.coreUserId) {
    return {
      ok: false,
      response: credentialError(
        "core_identity_mismatch",
        "The active gateway core session does not match the linked account.",
        409,
      ),
    };
  }
  if (core.session.user.status !== "active") {
    return {
      ok: false,
      response: credentialError(
        "core_account_disabled",
        "Gateway core account is disabled.",
        403,
      ),
    };
  }

  const normalizedProvider = normalizeProvider(provider);
  try {
    const groups = await core.session.listAvailableGroups();
    const group = groups
      .filter(
        (candidate) =>
          candidate.status === "active" &&
          normalizeProvider(candidate.platform) === normalizedProvider,
      )
      .sort((left, right) => left.id - right.id)[0];
    if (!group) {
      return {
        ok: false,
        response: credentialError(
          "core_group_unavailable",
          `No active ${normalizedProvider} group is available for this account.`,
          409,
        ),
      };
    }
    const expectedName = keyName(normalizedProvider);
    const keys = await core.session.listKeys({
      groupId: group.id,
      name: expectedName,
      status: "active",
    });
    let key = keys.find(
      (candidate) =>
        candidate.userId === core.session.user.id &&
        candidate.groupId === group.id &&
        candidate.status === "active" &&
        candidate.name === expectedName &&
        candidate.key.length > 0,
    );
    if (!key) {
      key = await core.session.createKey({
        groupId: group.id,
        name: expectedName,
      });
    }
    if (
      key.userId !== core.session.user.id ||
      key.groupId !== group.id ||
      key.status !== "active" ||
      key.name !== expectedName ||
      !key.key
    ) {
      return {
        ok: false,
        response: credentialError(
          "core_key_ownership_mismatch",
          "Gateway core returned a key outside the linked account scope.",
          502,
        ),
      };
    }
    return {
      ok: true,
      credential: {
        apiKey: key.key,
        coreUserId: core.session.user.id,
        groupId: group.id,
        id: `sub2api:${key.id}`,
        label: `WheelRouter · ${group.name}`,
        provider: normalizedProvider,
      },
    };
  } catch (error) {
    return {
      ok: false,
      response:
        error instanceof Response
          ? error
          : credentialError(
              "core_unavailable",
              "Gateway core credential service is unavailable.",
              502,
            ),
    };
  }
}

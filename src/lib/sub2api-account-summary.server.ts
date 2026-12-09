import { eq } from "drizzle-orm";

import { db, schema } from "#/db";
import { API_ERROR_CODES, apiErrorResponse } from "#/lib/http-json";
import { readCurrentSession } from "#/lib/session.server";
import {
  resolveSub2ApiUserApiSession,
  type Sub2ApiSessionUser,
} from "#/lib/sub2api-user-auth.server";

type LocalUser = { id: string; email: string; name: string };
type UserLink = { coreUserId: number; coreEmailSnapshot: string };
type CoreSession = {
  user: Sub2ApiSessionUser;
  request?(
    path: string,
  ): Promise<{ ok: true; data: unknown } | { ok: false; response: Response }>;
};

type Dependencies = {
  env?: Readonly<Record<string, string | undefined>>;
  readLocalSession?: () => Promise<{ user: LocalUser } | null>;
  resolveCoreSession?: (
    request: Request,
  ) => Promise<
    ({ ok: true } & CoreSession) | { ok: false; response: Response }
  >;
  findLink?: (localUserId: string) => Promise<UserLink | null>;
  now?: () => Date;
};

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

function privateResponse(response: Response) {
  response.headers.set("cache-control", "private, no-store");
  response.headers.set("vary", "Cookie");
  return response;
}

function readProviderGroups(value: unknown) {
  if (!Array.isArray(value)) return null;
  const providers = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const group = item as Record<string, unknown>;
    if (typeof group.platform !== "string" || typeof group.status !== "string")
      return null;
    if (group.status === "active" && group.platform.trim()) {
      providers.add(group.platform.trim().toLowerCase());
    }
  }
  return [...providers].sort();
}

async function resolveCoreSession(request: Request) {
  const resolved = await resolveSub2ApiUserApiSession(request);
  return resolved.ok ? { ok: true as const, ...resolved.session } : resolved;
}

export async function handleSub2ApiAccountSummaryRequest(
  request: Request,
  dependencies: Dependencies = {},
) {
  const localSession = await (
    dependencies.readLocalSession ?? readCurrentSession
  )();
  if (!localSession) {
    return privateResponse(
      apiErrorResponse(API_ERROR_CODES.unauthorized, "Unauthorized", 401),
    );
  }

  const link = await (dependencies.findLink ?? findDatabaseLink)(
    localSession.user.id,
  );
  if (!link) {
    return Response.json(
      { connected: false },
      { headers: { "cache-control": "private, no-store", vary: "Cookie" } },
    );
  }

  const coreSession = await (
    dependencies.resolveCoreSession ?? resolveCoreSession
  )(request);
  if (!coreSession.ok) return privateResponse(coreSession.response);

  if (coreSession.user.id !== link.coreUserId) {
    return Response.json(
      {
        code: "core_identity_mismatch",
        error:
          "The active gateway core session does not match the linked account.",
      },
      {
        status: 409,
        headers: { "cache-control": "private, no-store", vary: "Cookie" },
      },
    );
  }

  const enabled =
    (
      dependencies.env ?? process.env
    ).SUB2API_CONNECTED_CHAT_ENABLED?.trim().toLowerCase() === "true";
  let providers: string[] = [];
  let routingStatus:
    | "disabled"
    | "account_disabled"
    | "no_provider_groups"
    | "readiness_unavailable"
    | "ready_for_controlled_test" = "readiness_unavailable";
  if (coreSession.user.status !== "active") {
    routingStatus = "account_disabled";
  } else if (coreSession.request) {
    const groups = await coreSession.request("/groups/available");
    if (!groups.ok && groups.response.status === 401) {
      return privateResponse(groups.response);
    }
    const parsed = groups.ok ? readProviderGroups(groups.data) : null;
    if (parsed) {
      providers = parsed;
      routingStatus = !enabled
        ? "disabled"
        : providers.length === 0
          ? "no_provider_groups"
          : "ready_for_controlled_test";
    }
  }

  return Response.json(
    {
      connected: true,
      source: "sub2api",
      capturedAt: (dependencies.now ?? (() => new Date()))().toISOString(),
      account: {
        id: coreSession.user.id,
        email: coreSession.user.email,
        status: coreSession.user.status,
        balance: coreSession.user.balance,
        concurrency: coreSession.user.concurrency,
        allowedGroups: coreSession.user.allowedGroups,
      },
      routing: {
        enabled,
        providers,
        status: routingStatus,
        supplierStatus: "requires_admin_verification",
      },
    },
    { headers: { "cache-control": "private, no-store", vary: "Cookie" } },
  );
}

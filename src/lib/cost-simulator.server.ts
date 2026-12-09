import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "#/db";
import { usageEvent } from "#/db/schema";
import { readCurrentSession } from "#/lib/session.server";
import { currentUsageLedgerScope } from "#/lib/usage-ledger-scope.server";
import {
  listOpenRouterWorkspacesForUser,
  resolveWorkspaceRoleForUser,
} from "#/lib/workspaces.server";

const headers = { "cache-control": "private, no-store" };
export async function handleCostHistoryRequest(
  request: Request,
): Promise<Response> {
  const session = await readCurrentSession();
  if (!session)
    return Response.json({ error: "unauthorized" }, { status: 401, headers });
  const query = new URL(request.url).searchParams;
  const requestedWorkspace = query.get("workspace");
  if (!requestedWorkspace) {
    const workspaces = await listOpenRouterWorkspacesForUser(session.user.id, {
      limit: 100,
    });
    return Response.json(
      { workspaces: workspaces.data.map(({ id, name }) => ({ id, name })) },
      { headers },
    );
  }
  if (requestedWorkspace.length > 120)
    return Response.json(
      { error: "invalid_workspace" },
      { status: 400, headers },
    );
  const scope = await resolveWorkspaceRoleForUser(
    session.user.id,
    requestedWorkspace,
  );
  if (!scope)
    return Response.json(
      { error: "workspace_not_found" },
      { status: 404, headers },
    );
  const filters = [
    eq(usageEvent.userId, session.user.id),
    eq(usageEvent.workspaceId, scope.workspaceId),
    currentUsageLedgerScope(),
    sql`${usageEvent.statusCode}::int >= 200`,
    sql`${usageEvent.statusCode}::int < 300`,
  ];
  const model = query.get("model");
  if (model === null) {
    const models = await db
      .select({ model: usageEvent.model })
      .from(usageEvent)
      .where(and(...filters))
      .groupBy(usageEvent.model)
      .orderBy(desc(sql`max(${usageEvent.createdAt})`))
      .limit(100);
    return Response.json(
      {
        workspaceId: scope.workspaceId,
        models: models.map((row) => row.model),
      },
      { headers },
    );
  }
  if (!model || model.length > 240)
    return Response.json({ error: "invalid_model" }, { status: 400, headers });
  filters.push(eq(usageEvent.model, model));
  const rows = await db
    .select({
      apiType: usageEvent.apiType,
      promptTokens: usageEvent.promptTokens,
      completionTokens: usageEvent.completionTokens,
      cachedTokens: usageEvent.cachedTokens,
      cacheWriteTokens: usageEvent.cacheWriteTokens,
      responseCached: sql<boolean>`${usageEvent.responseCacheSourceId} is not null`,
      costMicroUsd: usageEvent.costMicroUsd,
    })
    .from(usageEvent)
    .where(and(...filters))
    .orderBy(desc(usageEvent.createdAt), desc(usageEvent.id))
    .limit(100);
  return Response.json(
    { workspaceId: scope.workspaceId, model, rows },
    { headers },
  );
}

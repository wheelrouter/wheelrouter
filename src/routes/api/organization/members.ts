import { createFileRoute } from "@tanstack/react-router";

import { readJsonObjectBody, unauthorizedResponse } from "#/lib/http-json";

// Session-authenticated façade for listing the organization's members so the
// dashboard can render a member picker (e.g. guardrail member assignment). The
// underlying *ForUser server fn is delegated to; no business logic here.
export const Route = createFileRoute("/api/organization/members")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const [
            { readCurrentSession },
            { listOpenRouterOrganizationMembersForUser },
          ] = await Promise.all([
            import("#/lib/session.server"),
            import("#/lib/organization-members.server"),
          ]);

          const session = await readCurrentSession();
          if (!session) return unauthorizedResponse();

          const url = new URL(request.url);
          const limitParam = url.searchParams.get("limit");
          const offsetParam = url.searchParams.get("offset");
          const limit = limitParam ? Number(limitParam) : undefined;
          const offset = offsetParam ? Number(offsetParam) : undefined;

          const result = await listOpenRouterOrganizationMembersForUser(
            session.user.id,
            {
              limit: Number.isSafeInteger(limit) ? limit : undefined,
              offset: Number.isSafeInteger(offset) ? offset : undefined,
            },
          );

          return Response.json(result);
        } catch {
          return Response.json(
            { error: "Internal server error" },
            { status: 500 },
          );
        }
      },
      // Session-authenticated façade for inviting a member by email into the
      // current user's default workspace. Mirrors the DELETE façade: read the
      // session, resolve the owner's workspace, then delegate to the existing
      // *ForUser server fn (which enforces admin-only invites). If the email
      // already belongs to a local user they are added directly; otherwise a
      // pending invite is recorded.
      POST: async ({ request }) => {
        try {
          const [
            { readCurrentSession },
            { ensureDefaultWorkspaceForUser, inviteWorkspaceMemberByEmailForUser },
          ] = await Promise.all([
            import("#/lib/session.server"),
            import("#/lib/workspaces.server"),
          ]);

          const session = await readCurrentSession();
          if (!session) return unauthorizedResponse();

          const parsed = await readJsonObjectBody<{
            email?: unknown;
            role?: unknown;
          }>(request);
          if (!parsed.ok) return parsed.response;

          const workspace = await ensureDefaultWorkspaceForUser(session.user.id);
          const result = await inviteWorkspaceMemberByEmailForUser(
            session.user.id,
            workspace.id,
            parsed.body.email,
            parsed.body.role ?? "member",
          );

          if (!result) {
            return Response.json({ error: "Workspace not found" }, { status: 404 });
          }
          if ("error" in result) {
            return Response.json(
              { error: result.error },
              { status: result.status ?? 400 },
            );
          }

          return Response.json(result);
        } catch {
          return Response.json(
            { error: "Internal server error" },
            { status: 500 },
          );
        }
      },
      // Session-authenticated façade for removing a member from the current
      // user's default workspace. Mirrors the guardrails delete façade: read the
      // session, resolve the owner's workspace, then delegate to the existing
      // *ForUser server fn (which refuses to remove the workspace owner).
      DELETE: async ({ request }) => {
        try {
          const [
            { readCurrentSession },
            { ensureDefaultWorkspaceForUser, removeOpenRouterWorkspaceMembersForUser },
          ] = await Promise.all([
            import("#/lib/session.server"),
            import("#/lib/workspaces.server"),
          ]);

          const session = await readCurrentSession();
          if (!session) return unauthorizedResponse();

          const parsed = await readJsonObjectBody<{ userId?: unknown }>(request);
          if (!parsed.ok) return parsed.response;

          const memberUserId =
            typeof parsed.body.userId === "string" ? parsed.body.userId.trim() : "";
          if (!memberUserId) {
            return Response.json(
              { error: "A member userId is required." },
              { status: 400 },
            );
          }

          const workspace = await ensureDefaultWorkspaceForUser(session.user.id);
          const result = await removeOpenRouterWorkspaceMembersForUser(
            session.user.id,
            workspace.id,
            [memberUserId],
          );

          if (!result) {
            return Response.json({ error: "Workspace not found" }, { status: 404 });
          }
          if ("error" in result) {
            return Response.json(
              { error: result.error },
              { status: result.status ?? 400 },
            );
          }

          return Response.json(result);
        } catch {
          return Response.json(
            { error: "Internal server error" },
            { status: 500 },
          );
        }
      },
      // Session-authenticated façade for changing an existing member's role in
      // the current user's default workspace. Mirrors the DELETE façade: read the
      // session, resolve the owner's workspace, then delegate to the existing
      // *ForUser server fn (which enforces admin-only edits and refuses to
      // change the workspace owner's role).
      PATCH: async ({ request }) => {
        try {
          const [
            { readCurrentSession },
            { ensureDefaultWorkspaceForUser, updateOpenRouterWorkspaceMemberRoleForUser },
          ] = await Promise.all([
            import("#/lib/session.server"),
            import("#/lib/workspaces.server"),
          ]);

          const session = await readCurrentSession();
          if (!session) return unauthorizedResponse();

          const parsed = await readJsonObjectBody<{
            userId?: unknown;
            role?: unknown;
          }>(request);
          if (!parsed.ok) return parsed.response;

          const memberUserId =
            typeof parsed.body.userId === "string" ? parsed.body.userId.trim() : "";
          if (!memberUserId) {
            return Response.json(
              { error: "A member userId is required." },
              { status: 400 },
            );
          }

          const workspace = await ensureDefaultWorkspaceForUser(session.user.id);
          const result = await updateOpenRouterWorkspaceMemberRoleForUser(
            session.user.id,
            workspace.id,
            memberUserId,
            parsed.body.role,
          );

          if (!result) {
            return Response.json({ error: "Workspace not found" }, { status: 404 });
          }
          if ("error" in result) {
            return Response.json(
              { error: result.error },
              { status: result.status ?? 400 },
            );
          }

          return Response.json(result);
        } catch {
          return Response.json(
            { error: "Internal server error" },
            { status: 500 },
          );
        }
      },
    },
  },
});

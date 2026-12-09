import { createFileRoute } from "@tanstack/react-router";

import { readJsonObjectBody, requireSameOriginMutation, unauthorizedResponse } from "#/lib/http-json";

// Session-authenticated façade for pending workspace invites so the dashboard
// Members section can list unaccepted invites and let an admin revoke one. All
// business logic (owner/admin gating) lives in the *ForUser server fns; this
// route only resolves the session + default workspace and delegates.
export const Route = createFileRoute("/api/organization/invites")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const [
            { readCurrentSession },
            { ensureDefaultWorkspaceForUser, listOpenRouterWorkspaceInvitesForUser },
          ] = await Promise.all([
            import("#/lib/session.server"),
            import("#/lib/workspaces.server"),
          ]);

          const session = await readCurrentSession();
          if (!session) return unauthorizedResponse();

          const workspace = await ensureDefaultWorkspaceForUser(session.user.id);
          const result = await listOpenRouterWorkspaceInvitesForUser(
            session.user.id,
            workspace.id,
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
      DELETE: async ({ request }) => {
        const originError = requireSameOriginMutation(request);
        if (originError) return originError;
        try {
          const [
            { readCurrentSession },
            { ensureDefaultWorkspaceForUser, cancelWorkspaceInviteForUser },
          ] = await Promise.all([
            import("#/lib/session.server"),
            import("#/lib/workspaces.server"),
          ]);

          const session = await readCurrentSession();
          if (!session) return unauthorizedResponse();

          const parsed = await readJsonObjectBody<{ inviteId?: unknown }>(request);
          if (!parsed.ok) return parsed.response;

          const workspace = await ensureDefaultWorkspaceForUser(session.user.id);
          if (typeof parsed.body.inviteId !== "string") {
            return Response.json({ error: "inviteId must be a string" }, { status: 400 });
          }
          const result = await cancelWorkspaceInviteForUser(
            session.user.id,
            workspace.id,
            parsed.body.inviteId,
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

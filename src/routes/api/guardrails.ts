import { createFileRoute } from "@tanstack/react-router";

import { readJsonObjectBody, unauthorizedResponse } from "#/lib/http-json";

// Session-authenticated façade for the dashboard. The public `/guardrails`
// route is Bearer/management-key authed; the dashboard is a session page, so it
// needs a cookie-authed surface. These handlers stay thin and delegate to the
// existing OpenRouter-compatible server functions.
export const Route = createFileRoute("/api/guardrails")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const [{ readCurrentSession }, { listOpenRouterGuardrailsForUser }] =
            await Promise.all([
              import("#/lib/session.server"),
              import("#/lib/guardrails.server"),
            ]);

          const session = await readCurrentSession();
          if (!session) return unauthorizedResponse();

          const url = new URL(request.url);
          const limitParam = url.searchParams.get("limit");
          const offsetParam = url.searchParams.get("offset");
          const limit = limitParam ? Number(limitParam) : undefined;
          const offset = offsetParam ? Number(offsetParam) : undefined;

          const result = await listOpenRouterGuardrailsForUser(session.user.id, {
            limit: Number.isSafeInteger(limit) ? limit : undefined,
            offset: Number.isSafeInteger(offset) ? offset : undefined,
            workspaceId: url.searchParams.get("workspace_id"),
          });

          return Response.json(result);
        } catch (e) {
          return Response.json({ error: "Internal server error" }, { status: 500 });
        }
      },
      POST: async ({ request }) => {
        try {
          const [{ readCurrentSession }, { createOpenRouterGuardrailForUser }] =
            await Promise.all([
              import("#/lib/session.server"),
              import("#/lib/guardrails.server"),
            ]);

          const session = await readCurrentSession();
          if (!session) return unauthorizedResponse();

          const parsed = await readJsonObjectBody<Record<string, unknown>>(request);
          if (!parsed.ok) return parsed.response;

          const result = await createOpenRouterGuardrailForUser(
            session.user.id,
            parsed.body,
          );

          if ("error" in result) {
            return Response.json({ error: result.error }, { status: 400 });
          }

          return Response.json(result, { status: 201 });
        } catch (e) {
          return Response.json({ error: "Internal server error" }, { status: 500 });
        }
      },
    },
  },
});

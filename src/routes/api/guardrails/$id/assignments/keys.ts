import { createFileRoute } from "@tanstack/react-router";

import { readJsonObjectBody, unauthorizedResponse } from "#/lib/http-json";

// Session-authenticated façade for guardrail API-key assignments (see
// api/guardrails.ts). The public `/guardrails/$id/assignments/keys` route is
// Bearer/management-key authed; the dashboard is a session page, so it needs a
// cookie-authed surface. Thin delegation to the *ForUser server functions.
export const Route = createFileRoute(
  "/api/guardrails/$id/assignments/keys",
)({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        try {
          const [
            { readCurrentSession },
            { listOpenRouterGuardrailKeyAssignmentsForUser },
          ] = await Promise.all([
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

          const result = await listOpenRouterGuardrailKeyAssignmentsForUser(
            session.user.id,
            {
              guardrailId: params.id,
              limit: Number.isSafeInteger(limit) ? limit : undefined,
              offset: Number.isSafeInteger(offset) ? offset : undefined,
            },
          );

          if (!result) {
            return Response.json(
              { error: "Guardrail not found" },
              { status: 404 },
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
      POST: async ({ request, params }) => {
        try {
          const [
            { readCurrentSession },
            { assignOpenRouterGuardrailKeysForUser },
          ] = await Promise.all([
            import("#/lib/session.server"),
            import("#/lib/guardrails.server"),
          ]);

          const session = await readCurrentSession();
          if (!session) return unauthorizedResponse();

          const parsed = await readJsonObjectBody<{ key_hashes?: unknown }>(
            request,
          );
          if (!parsed.ok) return parsed.response;

          const result = await assignOpenRouterGuardrailKeysForUser(
            session.user.id,
            params.id,
            parsed.body.key_hashes as Array<string>,
          );

          if (!result) {
            return Response.json(
              { error: "Guardrail not found" },
              { status: 404 },
            );
          }
          if ("error" in result) {
            return Response.json({ error: result.error }, { status: 400 });
          }

          return Response.json(result);
        } catch {
          return Response.json(
            { error: "Internal server error" },
            { status: 500 },
          );
        }
      },
      DELETE: async ({ request, params }) => {
        try {
          const [
            { readCurrentSession },
            { removeOpenRouterGuardrailKeysForUser },
          ] = await Promise.all([
            import("#/lib/session.server"),
            import("#/lib/guardrails.server"),
          ]);

          const session = await readCurrentSession();
          if (!session) return unauthorizedResponse();

          const parsed = await readJsonObjectBody<{ key_hashes?: unknown }>(
            request,
          );
          if (!parsed.ok) return parsed.response;

          const result = await removeOpenRouterGuardrailKeysForUser(
            session.user.id,
            params.id,
            parsed.body.key_hashes as Array<string>,
          );

          if (!result) {
            return Response.json(
              { error: "Guardrail not found" },
              { status: 404 },
            );
          }
          if ("error" in result) {
            return Response.json({ error: result.error }, { status: 400 });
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

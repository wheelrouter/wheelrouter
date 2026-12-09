import { createFileRoute } from "@tanstack/react-router";

import { readJsonObjectBody, unauthorizedResponse } from "#/lib/http-json";

// Session-authenticated façade for guardrail member assignments (see
// api/guardrails.ts). Thin delegation to the *ForUser server functions.
export const Route = createFileRoute(
  "/api/guardrails/$id/assignments/members",
)({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        try {
          const [
            { readCurrentSession },
            { listOpenRouterGuardrailMemberAssignmentsForUser },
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

          const result = await listOpenRouterGuardrailMemberAssignmentsForUser(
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
            { assignOpenRouterGuardrailMembersForUser },
          ] = await Promise.all([
            import("#/lib/session.server"),
            import("#/lib/guardrails.server"),
          ]);

          const session = await readCurrentSession();
          if (!session) return unauthorizedResponse();

          const parsed = await readJsonObjectBody<{
            member_user_ids?: unknown;
          }>(request);
          if (!parsed.ok) return parsed.response;

          const result = await assignOpenRouterGuardrailMembersForUser(
            session.user.id,
            params.id,
            parsed.body.member_user_ids as Array<string>,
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
            { removeOpenRouterGuardrailMembersForUser },
          ] = await Promise.all([
            import("#/lib/session.server"),
            import("#/lib/guardrails.server"),
          ]);

          const session = await readCurrentSession();
          if (!session) return unauthorizedResponse();

          const parsed = await readJsonObjectBody<{
            member_user_ids?: unknown;
          }>(request);
          if (!parsed.ok) return parsed.response;

          const result = await removeOpenRouterGuardrailMembersForUser(
            session.user.id,
            params.id,
            parsed.body.member_user_ids as Array<string>,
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

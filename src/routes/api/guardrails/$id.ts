import { createFileRoute } from "@tanstack/react-router";

import { readJsonObjectBody, unauthorizedResponse } from "#/lib/http-json";

// Session-authenticated delete + update façade for the dashboard (see
// api/guardrails.ts).
export const Route = createFileRoute("/api/guardrails/$id")({
  server: {
    handlers: {
      PATCH: async ({ request, params }) => {
        try {
          const [{ readCurrentSession }, { updateOpenRouterGuardrailForUser }] =
            await Promise.all([
              import("#/lib/session.server"),
              import("#/lib/guardrails.server"),
            ]);

          const session = await readCurrentSession();
          if (!session) return unauthorizedResponse();

          const parsed = await readJsonObjectBody<Record<string, unknown>>(request);
          if (!parsed.ok) return parsed.response;

          const result = await updateOpenRouterGuardrailForUser(
            session.user.id,
            params.id,
            parsed.body,
          );

          if (!result) {
            return Response.json({ error: "Guardrail not found" }, { status: 404 });
          }
          if ("error" in result) {
            return Response.json({ error: result.error }, { status: 400 });
          }

          return Response.json(result);
        } catch {
          return Response.json({ error: "Internal server error" }, { status: 500 });
        }
      },
      DELETE: async ({ params }) => {
        try {
          const [{ readCurrentSession }, { deleteOpenRouterGuardrailForUser }] =
            await Promise.all([
              import("#/lib/session.server"),
              import("#/lib/guardrails.server"),
            ]);

          const session = await readCurrentSession();
          if (!session) return unauthorizedResponse();

          const result = await deleteOpenRouterGuardrailForUser(
            session.user.id,
            params.id,
          );

          if (!result) {
            return Response.json({ error: "Guardrail not found" }, { status: 404 });
          }

          return Response.json(result);
        } catch (e) {
          return Response.json({ error: "Internal server error" }, { status: 500 });
        }
      },
    },
  },
});

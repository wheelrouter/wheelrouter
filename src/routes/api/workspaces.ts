import { createFileRoute } from "@tanstack/react-router";

import { readJsonObjectBody, unauthorizedResponse } from "#/lib/http-json";

export const Route = createFileRoute("/api/workspaces")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const [{ readCurrentSession }, { createOpenRouterWorkspaceForUser }] =
            await Promise.all([
              import("#/lib/session.server"),
              import("#/lib/workspaces.server"),
            ]);

          const session = await readCurrentSession();
          if (!session) return unauthorizedResponse();

          const parsed = await readJsonObjectBody<{
            name?: unknown;
            slug?: unknown;
            description?: unknown;
          }>(request);

          if (!parsed.ok) return parsed.response;

          const { name, slug, description } = parsed.body;
          const result = await createOpenRouterWorkspaceForUser(
            session.user.id,
            { name, slug, description } as any,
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

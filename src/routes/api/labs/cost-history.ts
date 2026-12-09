import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/labs/cost-history")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const { handleCostHistoryRequest } =
            await import("#/lib/cost-simulator.server");
          return await handleCostHistoryRequest(request);
        } catch {
          return Response.json(
            { error: "history_unavailable" },
            { status: 503, headers: { "cache-control": "private, no-store" } },
          );
        }
      },
    },
  },
});

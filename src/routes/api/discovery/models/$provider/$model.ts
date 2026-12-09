import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/discovery/models/$provider/$model")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const { handleOpenRouterModelDetailRequest } =
          await import("#/lib/openrouter-model-detail.server");
        return handleOpenRouterModelDetailRequest(
          params.provider,
          params.model,
        );
      },
    },
  },
});

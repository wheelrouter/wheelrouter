import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/discovery/models")({
  server: {
    handlers: {
      GET: async () => {
        // Keep the large discovery-only snapshot out of unrelated SSR and auth
        // requests; it is needed only when this endpoint is actually called.
        const { handleOpenRouterDiscoveryCatalogRequest } =
          await import("#/lib/openrouter-discovery-catalog-api.server");
        return handleOpenRouterDiscoveryCatalogRequest();
      },
    },
  },
});

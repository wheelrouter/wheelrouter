import { createFileRoute } from "@tanstack/react-router";

import { handleResponseCacheEvictionRequest } from "#/lib/response-cache-eviction-api.server";

export const Route = createFileRoute("/api/internal/response-cache-eviction")({
  server: {
    handlers: {
      GET: ({ request }) => handleResponseCacheEvictionRequest(request),
      POST: ({ request }) => handleResponseCacheEvictionRequest(request),
    },
  },
});

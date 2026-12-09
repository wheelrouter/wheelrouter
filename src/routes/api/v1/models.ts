import { createFileRoute } from "@tanstack/react-router";

import { handleOpenRouterModelListRequest } from "#/lib/ai/model-list.server";

export const Route = createFileRoute("/api/v1/models")({
  server: {
    handlers: {
      GET: ({ request }) => handleOpenRouterModelListRequest(request),
    },
  },
});

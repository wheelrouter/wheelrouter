import { createFileRoute } from "@tanstack/react-router";

import { handleEmptyOpenRouterDataListRequest } from "#/lib/openrouter-compat-api.server";

export const Route = createFileRoute("/videos/models")({
  server: {
    handlers: {
      GET: () => handleEmptyOpenRouterDataListRequest(),
    },
  },
});

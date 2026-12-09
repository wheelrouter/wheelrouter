import { createFileRoute } from "@tanstack/react-router";

import { handleAppRankingsRequest } from "#/lib/datasets-api.server";

export const Route = createFileRoute("/datasets/app-rankings")({
  server: {
    handlers: {
      GET: ({ request }) => handleAppRankingsRequest(request),
    },
  },
});

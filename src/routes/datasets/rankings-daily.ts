import { createFileRoute } from "@tanstack/react-router";

import { handleRankingsDailyRequest } from "#/lib/datasets-api.server";

export const Route = createFileRoute("/datasets/rankings-daily")({
  server: {
    handlers: {
      GET: ({ request }) => handleRankingsDailyRequest(request),
    },
  },
});

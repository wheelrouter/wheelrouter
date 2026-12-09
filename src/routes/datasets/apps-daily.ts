import { createFileRoute } from "@tanstack/react-router";

import { handleAppsDailyRequest } from "#/lib/datasets-api.server";

export const Route = createFileRoute("/datasets/apps-daily")({
  server: {
    handlers: {
      GET: ({ request }) => handleAppsDailyRequest(request),
    },
  },
});

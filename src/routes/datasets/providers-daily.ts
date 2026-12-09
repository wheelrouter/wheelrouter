import { createFileRoute } from "@tanstack/react-router";

import { handleProvidersDailyRequest } from "#/lib/datasets-api.server";

export const Route = createFileRoute("/datasets/providers-daily")({
  server: {
    handlers: {
      GET: ({ request }) => handleProvidersDailyRequest(request),
    },
  },
});

import { createFileRoute } from "@tanstack/react-router";

import { handleVideoContentGetRequest } from "#/lib/ai/video-api.server";

export const Route = createFileRoute("/videos/$jobId/content")({
  server: {
    handlers: {
      GET: ({ params, request }) =>
        handleVideoContentGetRequest(request, params.jobId),
    },
  },
});

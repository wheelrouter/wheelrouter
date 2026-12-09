import { createFileRoute } from "@tanstack/react-router";

import { handleVideoJobGetRequest } from "#/lib/ai/video-api.server";

export const Route = createFileRoute("/videos/$jobId")({
  server: {
    handlers: {
      GET: ({ params, request }) =>
        handleVideoJobGetRequest(request, params.jobId),
    },
  },
});

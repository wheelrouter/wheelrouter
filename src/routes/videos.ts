import { createFileRoute } from "@tanstack/react-router";

import { handleVideoGenerationApiPost } from "#/lib/ai/video-api.server";

export const Route = createFileRoute("/videos")({
  server: {
    handlers: {
      POST: ({ request }) => handleVideoGenerationApiPost(request),
    },
  },
});

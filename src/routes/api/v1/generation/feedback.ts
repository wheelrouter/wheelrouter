import { createFileRoute } from "@tanstack/react-router";

import { handleGenerationFeedbackRequest } from "#/lib/ai/generation-feedback-api.server";

export const Route = createFileRoute("/api/v1/generation/feedback")({
  server: {
    handlers: {
      POST: ({ request }) => handleGenerationFeedbackRequest(request),
    },
  },
});

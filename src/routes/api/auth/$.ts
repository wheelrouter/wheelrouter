import { createFileRoute } from "@tanstack/react-router";

import { getRequestAuth } from "#/lib/auth";

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: ({ request }) => getRequestAuth(request).handler(request),
      POST: ({ request }) => getRequestAuth(request).handler(request),
    },
  },
});

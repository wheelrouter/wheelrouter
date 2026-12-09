import { createFileRoute } from "@tanstack/react-router";

import { listChatServerToolCapabilities } from "#/lib/ai/server-tools";

export const Route = createFileRoute("/api/chat/server-tools")({
  server: {
    handlers: {
      GET: () =>
        Response.json(listChatServerToolCapabilities(), {
          headers: { "cache-control": "private, max-age=60" },
        }),
    },
  },
});

import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/chat/capabilities")({
  server: {
    handlers: {
      GET: async () => {
        const { getChatCreationCapabilitiesForCurrentUser } = await import(
          "#/lib/chat-creation-capabilities.server"
        );

        return Response.json(await getChatCreationCapabilitiesForCurrentUser(), {
          headers: { "cache-control": "private, no-store" },
        });
      },
    },
  },
});

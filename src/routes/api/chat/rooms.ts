import { createFileRoute } from "@tanstack/react-router";

import {
  API_ERROR_CODES,
  apiErrorResponse,
  readJsonObjectBody,
  requireSameOriginMutation,
} from "#/lib/http-json";

const privateResponseHeaders = {
  "cache-control": "private, no-store",
  vary: "Cookie",
};

export const Route = createFileRoute("/api/chat/rooms")({
  server: {
    handlers: {
      DELETE: async ({ request }) => {
        const originError = requireSameOriginMutation(request);

        if (originError) {
          return withPrivateResponseHeaders(originError);
        }

        const parsed = await readJsonObjectBody(request);

        if (!parsed.ok) {
          return withPrivateResponseHeaders(parsed.response);
        }

        try {
          const { deleteChatRoomForRequest } =
            await import("#/lib/chat-rooms.server");
          const receipt = await deleteChatRoomForRequest(
            parsed.body,
            readWorkspaceScope(request),
          );

          if (receipt instanceof Response) {
            return withPrivateResponseHeaders(receipt);
          }

          return Response.json(receipt, { headers: privateResponseHeaders });
        } catch (error) {
          console.error("Could not delete Chat room", error);
          return chatRoomsUnavailableResponse();
        }
      },
      GET: async ({ request }) => {
        try {
          const { listChatRoomsForRequest } =
            await import("#/lib/chat-rooms.server");
          const list = await listChatRoomsForRequest(
            readWorkspaceScope(request),
          );

          if (list instanceof Response) {
            return withPrivateResponseHeaders(list);
          }

          return Response.json(list, { headers: privateResponseHeaders });
        } catch (error) {
          console.error("Could not list Chat rooms", error);
          return chatRoomsUnavailableResponse();
        }
      },
      POST: async ({ request }) => {
        const originError = requireSameOriginMutation(request);

        if (originError) {
          return withPrivateResponseHeaders(originError);
        }

        const parsed = await readJsonObjectBody(request);

        if (!parsed.ok) {
          return withPrivateResponseHeaders(parsed.response);
        }

        try {
          const { syncChatRoomsForRequest } =
            await import("#/lib/chat-rooms.server");
          const receipt = await syncChatRoomsForRequest(
            parsed.body,
            readWorkspaceScope(request),
          );

          if (receipt instanceof Response) {
            return withPrivateResponseHeaders(receipt);
          }

          return Response.json(receipt, { headers: privateResponseHeaders });
        } catch (error) {
          console.error("Could not sync Chat rooms", error);
          return chatRoomsUnavailableResponse();
        }
      },
    },
  },
});

function readWorkspaceScope(request: Request) {
  const url = new URL(request.url);
  return {
    workspaceId: url.searchParams.has("workspace_id")
      ? url.searchParams.get("workspace_id")
      : undefined,
  };
}

function chatRoomsUnavailableResponse() {
  return withPrivateResponseHeaders(
    apiErrorResponse(
      API_ERROR_CODES.apiKeyOperationFailed,
      "Could not sync Chat rooms. Retry after account storage is available.",
      503,
    ),
  );
}

function withPrivateResponseHeaders(response: Response) {
  response.headers.set(
    "cache-control",
    privateResponseHeaders["cache-control"],
  );
  response.headers.set("vary", privateResponseHeaders.vary);
  return response;
}

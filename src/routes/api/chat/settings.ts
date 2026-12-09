import { createFileRoute } from "@tanstack/react-router";

import {
  API_ERROR_CODES,
  apiErrorResponse,
  readJsonObjectBody,
  requireSameOriginMutation,
  unauthorizedResponse,
} from "#/lib/http-json";

export const Route = createFileRoute("/api/chat/settings")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await readSession();
        if (!session) return unauthorizedResponse();
        const scope = readWorkspaceScope(request);
        if (!scope.ok) return scope.response;
        const { readChatRuntimeSettingsForUser } = await import(
          "#/lib/chat-runtime-settings.server"
        );
        const settings = await readChatRuntimeSettingsForUser(
          session.user.id,
          scope.workspaceId,
        );
        if (!settings) {
          return apiErrorResponse(
            API_ERROR_CODES.invalidRequest,
            "Workspace not found.",
            404,
          );
        }
        return Response.json(settings, {
          headers: { "cache-control": "no-store" },
        });
      },
      PUT: async ({ request }) => {
        const originError = requireSameOriginMutation(request);
        if (originError) return originError;
        const session = await readSession();
        if (!session) return unauthorizedResponse();
        const scope = readWorkspaceScope(request);
        if (!scope.ok) return scope.response;
        const parsed = await readJsonObjectBody(request);
        if (!parsed.ok) return parsed.response;
        const {
          parseChatRuntimeSettingsPatch,
          updateChatRuntimeSettingsForUser,
        } = await import("#/lib/chat-runtime-settings.server");
        const patch = parseChatRuntimeSettingsPatch(parsed.body);
        if (!patch.ok) {
          return apiErrorResponse(
            API_ERROR_CODES.invalidRequest,
            patch.message,
            400,
          );
        }
        const updated = await updateChatRuntimeSettingsForUser(
          session.user.id,
          scope.workspaceId,
          patch.patch,
        );
        if ("error" in updated) {
          return apiErrorResponse(
            API_ERROR_CODES.invalidRequest,
            updated.error === "forbidden"
              ? "Only workspace admins can update Chat settings."
              : "Workspace not found.",
            updated.error === "forbidden" ? 403 : 404,
          );
        }
        return Response.json(updated, {
          headers: { "cache-control": "no-store" },
        });
      },
    },
  },
});

async function readSession() {
  const { readCurrentSession } = await import("#/lib/session.server");
  return readCurrentSession();
}

function readWorkspaceScope(request: Request) {
  const params = new URL(request.url).searchParams;
  if (!params.has("workspace_id")) {
    return { ok: true as const, workspaceId: undefined };
  }
  const workspaceId = params.get("workspace_id")?.trim();
  if (!workspaceId) {
    return {
      ok: false as const,
      response: apiErrorResponse(
        API_ERROR_CODES.invalidQuery,
        "workspace_id must not be blank.",
        400,
      ),
    };
  }
  return { ok: true as const, workspaceId };
}

import { checkManagedTextRequest } from '#/lib/sub2api-managed-text-policy.server';
import { checkPlatformInferenceRequest } from '#/lib/platform-model-policy.server';
import { createFileRoute } from "@tanstack/react-router";

import { handleChatCompletionsApiPost } from "#/lib/ai/chat-completions-api.server";
import {
  ensureFirstPartyChatKeyForCurrentUser,
  requireFirstPartyChatInferenceForCurrentUser,
  resolveFirstPartyChatWorkspaceForCurrentUser,
} from "#/lib/chat-key.server";
import { tryHandleConnectedSub2ApiChatRequest } from "#/lib/sub2api-connected-chat.server";
import { applyChatRuntimeSettingsToRequestForCurrentUser } from "#/lib/chat-runtime-settings.server";
import {
  materializeWorkspaceChatAttachmentsForCurrentUser,
  WorkspaceChatAttachmentError,
} from "#/lib/chat/chat-workspace-attachments.server";
import {
  AccountedServerToolPreparationError,
  applyAccountedServerToolHeaders,
  prepareAccountedServerTools,
} from "#/lib/ai/accounted-server-tools-preparation.server";

export const Route = createFileRoute("/api/chat/completions")({
  server: {
    handlers: {
      POST: handlePost,
    },
  },
});

async function handlePost({ request }: { request: Request }) {
  try {
    const searchParams = new URL(request.url).searchParams;
    const hasRequestedWorkspace = searchParams.has("workspace_id");
    const workspaceId = searchParams.get("workspace_id")?.trim();
    if (hasRequestedWorkspace && !workspaceId) {
      throw new Response("Workspace not found", { status: 404 });
    }
    const resolvedWorkspaceId =
      await resolveFirstPartyChatWorkspaceForCurrentUser(workspaceId);
    const textPolicyError = await checkManagedTextRequest(request);
    if (textPolicyError) return textPolicyError;
    const attachmentRequest = await materializeWorkspaceAttachments(
      request,
      resolvedWorkspaceId,
    );
    const configuredRequest =
      await applyChatRuntimeSettingsToRequestForCurrentUser(
        attachmentRequest,
        workspaceId,
      );

    const configuredTextPolicyError = await checkManagedTextRequest(configuredRequest);
    if (configuredTextPolicyError) return configuredTextPolicyError;
    const modelPolicyError = await checkPlatformInferenceRequest(configuredRequest);
    if (modelPolicyError) return modelPolicyError;

    const connectedResponse =
      process.env.SUB2API_MANAGED_ENABLED === "true"
        ? null
        : await tryHandleConnectedSub2ApiChatRequest(configuredRequest, {
            authorizeBeforeConnectedWork: () =>
              requireFirstPartyChatInferenceForCurrentUser(
                resolvedWorkspaceId,
              ),
          });
    if (connectedResponse) return connectedResponse;

    const { key } =
      await ensureFirstPartyChatKeyForCurrentUser(resolvedWorkspaceId);
    const authorization = `Bearer ${key}`;
    const headers = new Headers(configuredRequest.headers);
    headers.set("authorization", authorization);
    const authorizedRequest = new Request(configuredRequest.url, {
      body: configuredRequest.body,
      duplex: "half",
      headers,
      method: configuredRequest.method,
      signal: configuredRequest.signal,
    } as RequestInit & { duplex: "half" });

    const prepared = await prepareAccountedTools(
      authorizedRequest,
      authorization,
    );
    const response = await handleChatCompletionsApiPost(prepared.request);
    return applyAccountedServerToolHeaders(response, prepared.execution);
  } catch (error) {
    if (error instanceof Error && error.message === 'managed_core_insufficient_balance') {
      return Response.json(
        { error: { code: 'insufficient_credits', message: 'Insufficient credits.', type: 'insufficient_quota' } },
        { headers: { 'cache-control': 'no-store' }, status: 402 },
      );
    }
    if (error instanceof WorkspaceChatAttachmentError) {
      return Response.json(
        {
          error: {
            code: error.code,
            message: "The selected workspace file could not be attached.",
            type: "invalid_request_error",
          },
        },
        { headers: { "cache-control": "no-store" }, status: error.status },
      );
    }
    if (error instanceof AccountedServerToolPreparationError) {
      return Response.json(
        {
          error: {
            code: error.code,
            message: error.message,
            type: "invalid_request_error",
          },
        },
        { headers: { "cache-control": "no-store" }, status: error.status },
      );
    }
    if (error instanceof Response) {
      if (error.status === 401) {
        return Response.json(
          {
            error: {
              code: "invalid_session",
              message: "Sign in to use first-party Chat.",
              type: "authentication_error",
            },
          },
          {
            headers: { "cache-control": "no-store" },
            status: 401,
          },
        );
      }

      const headers = new Headers(error.headers);
      headers.set("cache-control", "no-store");
      return new Response(error.body, {
        headers,
        status: error.status,
        statusText: error.statusText,
      });
    }

    console.error("Could not authorize first-party Chat request", error);
    return Response.json(
      {
        error: {
          code: "chat_session_unavailable",
          message: "Could not authorize Chat with the current session.",
          type: "authentication_error",
        },
      },
      {
        headers: { "cache-control": "no-store" },
        status: 503,
      },
    );
  }
}

async function prepareAccountedTools(request: Request, authorization: string) {
  const body = (await request.clone().json()) as Record<string, unknown>;
  const prepared = await prepareAccountedServerTools({
    authorization,
    body,
    request,
  });
  if (!prepared.execution) return { execution: null, request };
  const headers = new Headers(request.headers);
  headers.set("content-type", "application/json");
  return {
    execution: prepared.execution,
    request: new Request(request.url, {
      body: JSON.stringify(prepared.body),
      headers,
      method: request.method,
      signal: request.signal,
    }),
  };
}

async function materializeWorkspaceAttachments(
  request: Request,
  workspaceId: string,
) {
  let body: unknown;
  try {
    body = await request.clone().json();
  } catch {
    return request;
  }
  if (!containsWorkspaceAttachment(body)) return request;
  const materialized = await materializeWorkspaceChatAttachmentsForCurrentUser({
    body,
    workspaceId,
  });
  const headers = new Headers(request.headers);
  headers.set("content-type", "application/json");
  return new Request(request.url, {
    body: JSON.stringify(materialized),
    headers,
    method: request.method,
    signal: request.signal,
  });
}

function containsWorkspaceAttachment(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsWorkspaceAttachment);
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  if (record.wheelrouter_source === "workspace") return true;
  return Object.values(record).some(containsWorkspaceAttachment);
}

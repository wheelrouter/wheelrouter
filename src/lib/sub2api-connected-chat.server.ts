import { checkPlatformInferenceRequest } from '#/lib/platform-model-policy.server';
import { findGatewayModel } from "#/lib/ai/models";
import { validateChatCompletionRequest } from "#/lib/ai/chat-request-validation";
import {
  applyChatServerToolResponseHeaders,
  ChatServerToolExecutionError,
  prepareChatServerTools,
} from "#/lib/ai/server-tools";
import { openAIError } from "#/lib/gateway-core/openai-compatible";
import {
  resolveConnectedSub2ApiCredential,
  type ConnectedSub2ApiCredential,
} from "#/lib/sub2api-connected-credential.server";

type CredentialResult =
  | { ok: true; credential: ConnectedSub2ApiCredential }
  | { ok: false; response: Response };

type Dependencies = {
  env?: Readonly<Record<string, string | undefined>>;
  fetch?: typeof fetch;
  authorizeBeforeConnectedWork?: () => Promise<void>;
  resolveCredential?: (
    request: Request,
    provider: string,
  ) => Promise<CredentialResult>;
};

function resolveCoreGatewayUrl(
  env: Readonly<Record<string, string | undefined>>,
) {
  const raw = env.SUB2API_BASE_URL?.trim() || "http://127.0.0.1:8088/v1";
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const loopback =
    url.hostname === "localhost" ||
    url.hostname === "[::1]" ||
    /^127(?:\.\d{1,3}){3}$/.test(url.hostname);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !["/v1", "/v1/"].includes(url.pathname) ||
    !(url.protocol === "https:" || (url.protocol === "http:" && loopback))
  )
    return null;
  return `${url.origin}/v1`;
}

async function readErrorCode(response: Response) {
  try {
    const body = (await response.clone().json()) as { code?: unknown };
    return typeof body.code === "string" ? body.code : null;
  } catch {
    return null;
  }
}

function markConnectedResponse(response: Response) {
  const headers = new Headers(response.headers);
  headers.set("x-gateway-core", "sub2api-user");
  return new Response(response.body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  });
}

/**
 * Returns null only when the local user has no Sub2API link, allowing the
 * existing WheelRouter path to remain the fallback. A linked account fails
 * closed instead of silently switching payer or ledger.
 */
export async function tryHandleConnectedSub2ApiChatRequest(
  request: Request,
  dependencies: Dependencies = {},
): Promise<Response | null> {
  const env = dependencies.env ?? process.env;
  if (env.SUB2API_CONNECTED_CHAT_ENABLED?.trim().toLowerCase() !== "true") {
    return null;
  }

  let body: unknown;
  try {
    body = await request.clone().json();
  } catch {
    return null;
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const input = body as Record<string, unknown>;
  const model = findGatewayModel(input.model);
  if (!model) return null;

  const validation = validateChatCompletionRequest(input);
  if (!validation.ok) return null;

  if (!dependencies.authorizeBeforeConnectedWork) {
    return markConnectedResponse(
      openAIError(
        "Connected gateway authorization is not configured.",
        503,
        "connected_authorization_not_configured",
      ),
    );
  }
  await dependencies.authorizeBeforeConnectedWork();
  const modelPolicyError = await checkPlatformInferenceRequest(request, env);
  if (modelPolicyError) return markConnectedResponse(modelPolicyError);

  let serverTools;
  try {
    serverTools = await prepareChatServerTools(input);
  } catch (error) {
    if (error instanceof ChatServerToolExecutionError) {
      return markConnectedResponse(
        openAIError(
          error.message,
          error.status,
          error.code,
          "invalid_request_error",
        ),
      );
    }
    throw error;
  }

  const credentialResult = await (
    dependencies.resolveCredential ?? resolveConnectedSub2ApiCredential
  )(request, model.provider);
  if (!credentialResult.ok) {
    return (await readErrorCode(credentialResult.response)) ===
      "core_account_not_connected"
      ? null
      : markConnectedResponse(credentialResult.response);
  }

  const baseUrl = resolveCoreGatewayUrl(env);
  if (!baseUrl) {
    return markConnectedResponse(
      openAIError(
        "Gateway core inference URL is not configured.",
        503,
        "core_not_configured",
      ),
    );
  }
  if (request.signal.aborted) {
    return markConnectedResponse(
      openAIError("Request cancelled.", 499, "request_cancelled", "api_error"),
    );
  }

  let upstream: Response;
  try {
    upstream = await (dependencies.fetch ?? fetch)(
      `${baseUrl}/chat/completions`,
      {
        method: "POST",
        redirect: "error",
        signal: request.signal,
        headers: {
          authorization: `Bearer ${credentialResult.credential.apiKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          ...serverTools.body,
          model: model.upstreamModel,
        }),
      },
    );
  } catch {
    if (request.signal.aborted) {
      return markConnectedResponse(
        openAIError(
          "Request cancelled.",
          499,
          "request_cancelled",
          "api_error",
        ),
      );
    }
    return markConnectedResponse(
      openAIError("Gateway core request failed.", 502, "core_unavailable"),
    );
  }

  if (upstream.status >= 300 && upstream.status < 400) {
    await upstream.body?.cancel().catch(() => undefined);
    return markConnectedResponse(
      openAIError(
        "Gateway core redirects are not allowed.",
        502,
        "core_redirect_rejected",
      ),
    );
  }

  const { normalizeOpenAICompatibleUpstreamResponse } =
    await import("#/lib/ai/providers/openai.server");
  const response = await normalizeOpenAICompatibleUpstreamResponse({
    attempts: 1,
    providerName: "Sub2API",
    upstream,
  });
  response.headers.set("x-gateway-core", "sub2api-user");
  response.headers.set("x-gateway-byok", "true");
  response.headers.set(
    "x-gateway-byok-credential-id",
    credentialResult.credential.id,
  );
  return applyChatServerToolResponseHeaders(response, serverTools.executions);
}

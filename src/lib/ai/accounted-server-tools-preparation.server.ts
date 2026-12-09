import { randomUUID } from "node:crypto";

import { createAccountedModelDispatcher } from "#/lib/ai/accounted-model-dispatcher.server";
import {
  buildMultiModelToolContext,
  executeMultiModelServerTool,
  isMultiModelServerToolReady,
  MULTI_MODEL_SERVER_TOOL_IDS,
  readMultiModelServerToolConfiguration,
  type AccountedModelDispatcher,
  type MultiModelServerToolExecution,
  type MultiModelServerToolId,
} from "#/lib/ai/multi-model-server-tools.server";

export class AccountedServerToolPreparationError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "AccountedServerToolPreparationError";
  }
}

export async function prepareAccountedServerTools(input: {
  authorization: string;
  body: Record<string, unknown>;
  dispatch?: AccountedModelDispatcher;
  env?: Readonly<Record<string, string | undefined>>;
  operationId?: string;
  request: Request;
}): Promise<{
  body: Record<string, unknown>;
  execution: MultiModelServerToolExecution | null;
}> {
  const tools = Array.isArray(input.body.tools) ? input.body.tools : [];
  const requested = [...new Set(tools
    .map(readToolType)
    .filter((id): id is MultiModelServerToolId =>
      MULTI_MODEL_SERVER_TOOL_IDS.includes(id as MultiModelServerToolId),
    ))];
  if (requested.length === 0) return { body: input.body, execution: null };
  if (requested.length > 1) {
    throw new AccountedServerToolPreparationError(
      "multiple_multi_model_tools_not_supported",
      400,
      "Select only one of Advisor, Subagent, or Fusion per request.",
    );
  }

  const body = removeRequestedTools(input.body, tools, requested);
  if (input.body.max_tool_calls === 0 || input.body.tool_choice === "none") {
    return { body, execution: null };
  }

  const configuration = readMultiModelServerToolConfiguration(input.env);
  const id = requested[0]!;
  if (!isMultiModelServerToolReady(id, configuration)) {
    throw new AccountedServerToolPreparationError(
      "multi_model_tool_not_configured",
      503,
      `${id} has no accounted model configuration.`,
    );
  }
  const result = await executeMultiModelServerTool({
    configuration,
    dispatch: input.dispatch ?? createAccountedModelDispatcher({
      authorization: input.authorization,
      parentRequest: input.request,
    }),
    id,
    messages: input.body.messages,
    operationId: input.operationId ?? randomUUID(),
    signal: input.request.signal,
  });
  if (!result.ok) {
    throw new AccountedServerToolPreparationError(
      result.code,
      result.status,
      result.message,
    );
  }
  body.messages = insertTrustedContext(
    Array.isArray(body.messages) ? body.messages : [],
    buildMultiModelToolContext(result.execution),
  );
  return { body, execution: result.execution };
}

export function applyAccountedServerToolHeaders(
  response: Response,
  execution: MultiModelServerToolExecution | null,
) {
  if (!execution) return response;
  const existing = response.headers.get("x-gateway-server-tools");
  response.headers.set(
    "x-gateway-server-tools",
    existing ? `${existing},${execution.id}` : execution.id,
  );
  response.headers.set(
    "x-gateway-nested-generation-count",
    String(execution.generationIds.length),
  );
  return response;
}

function removeRequestedTools(
  body: Record<string, unknown>,
  tools: unknown[],
  requested: MultiModelServerToolId[],
) {
  const remaining = tools.filter((tool) => {
    const id = readToolType(tool);
    return !requested.includes(id as MultiModelServerToolId);
  });
  const next: Record<string, unknown> = { ...body };
  if (remaining.length > 0) next.tools = remaining;
  else {
    delete next.tools;
    if (next.tool_choice === "auto" || next.tool_choice === "required") {
      delete next.tool_choice;
    }
  }
  return next;
}

function insertTrustedContext(messages: unknown[], context: unknown) {
  const index = messages.findIndex((message) => {
    const role = readRole(message);
    return role !== "system" && role !== "developer";
  });
  return index < 0
    ? [...messages, context]
    : [...messages.slice(0, index), context, ...messages.slice(index)];
}

function readToolType(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const type = (value as Record<string, unknown>).type;
  return typeof type === "string" ? type : null;
}

function readRole(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const role = (value as Record<string, unknown>).role;
  return typeof role === "string" ? role : null;
}

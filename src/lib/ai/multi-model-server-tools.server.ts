import { runFusionOrchestration } from "#/lib/fusion/run-fusion";

export const MULTI_MODEL_SERVER_TOOL_IDS = [
  "openrouter:advisor",
  "openrouter:subagent",
  "openrouter:fusion",
] as const;

export type MultiModelServerToolId =
  (typeof MULTI_MODEL_SERVER_TOOL_IDS)[number];

export type AccountedModelCall =
  | {
      ok: true;
      content: string;
      generationId: string;
      model: string;
    }
  | {
      ok: false;
      code: string;
      message: string;
      status: number;
    };

/**
 * This is the only seam through which a multi-model tool may call a model.
 * An adapter must route the call through an authenticated gateway endpoint and
 * return the resulting generation id. Provider fetches are deliberately not
 * part of the interface, so an implementation cannot silently skip metering.
 */
export type AccountedModelDispatcher = (input: {
  idempotencyKey: string;
  maxCompletionTokens: number;
  messages: Array<{ content: string; role: "system" | "user" }>;
  model: string;
  purpose: "advisor" | "fusion_candidate" | "fusion_judge" | "subagent";
  signal?: AbortSignal;
}) => Promise<AccountedModelCall>;

export type MultiModelServerToolConfiguration = {
  advisor?: { model: string };
  fusion?: { candidateModels: string[]; judgeModel: string };
  subagent?: { model: string };
};

export function readMultiModelServerToolConfiguration(
  env: Readonly<Record<string, string | undefined>> = process.env,
): MultiModelServerToolConfiguration {
  const advisorModel = env.WHEELROUTER_ADVISOR_MODEL?.trim();
  const subagentModel = env.WHEELROUTER_SUBAGENT_MODEL?.trim();
  const judgeModel = env.WHEELROUTER_FUSION_JUDGE_MODEL?.trim();
  const candidateModels = (env.WHEELROUTER_FUSION_CANDIDATE_MODELS ?? "")
    .split(",")
    .map((model) => model.trim())
    .filter(Boolean);
  return {
    ...(advisorModel ? { advisor: { model: advisorModel } } : {}),
    ...(subagentModel ? { subagent: { model: subagentModel } } : {}),
    ...(judgeModel && candidateModels.length >= 2
      ? { fusion: { candidateModels, judgeModel } }
      : {}),
  };
}

export type MultiModelServerToolExecution = {
  content: string;
  generationIds: string[];
  id: MultiModelServerToolId;
  models: string[];
};

export type MultiModelServerToolResult =
  | { ok: true; execution: MultiModelServerToolExecution }
  | {
      ok: false;
      code:
        | "multi_model_tool_cancelled"
        | "multi_model_tool_dispatch_failed"
        | "multi_model_tool_invalid_configuration"
        | "multi_model_tool_unsupported_input";
      message: string;
      status: 400 | 499 | 502 | 503;
    };

const MAX_COMPLETION_TOKENS = 768;
const MAX_CANDIDATES = 3;
const MAX_PROMPT_CHARACTERS = 32_000;

const ADVISOR_PROMPT = [
  "Act as an expert advisor to another model.",
  "Analyze the user's request, identify risks or missing considerations, and propose a concise answer plan.",
  "Do not claim to have executed external actions.",
].join(" ");

const SUBAGENT_PROMPT = [
  "Act as a bounded worker model.",
  "Solve the user's request directly and return concise findings that a parent model can use.",
  "Do not claim to have executed external actions.",
].join(" ");

export function isMultiModelServerToolReady(
  id: MultiModelServerToolId,
  configuration: MultiModelServerToolConfiguration,
) {
  if (id === "openrouter:advisor") {
    return isModelId(configuration.advisor?.model);
  }
  if (id === "openrouter:subagent") {
    return isModelId(configuration.subagent?.model);
  }
  return (
    isModelId(configuration.fusion?.judgeModel) &&
    normalizeCandidateModels(configuration.fusion?.candidateModels).length >= 2
  );
}

/**
 * Executes one explicitly selected multi-model tool. Every nested generation
 * crosses AccountedModelDispatcher. The orchestration fails closed when a
 * dispatcher cannot return durable generation evidence.
 */
export async function executeMultiModelServerTool(input: {
  configuration: MultiModelServerToolConfiguration;
  dispatch: AccountedModelDispatcher;
  id: MultiModelServerToolId;
  messages: unknown;
  operationId: string;
  signal?: AbortSignal;
}): Promise<MultiModelServerToolResult> {
  if (input.signal?.aborted) return cancelled();
  const prompt = readLatestUserText(input.messages);
  if (!prompt) {
    return {
      code: "multi_model_tool_unsupported_input",
      message: "Multi-model tools currently require a non-empty text user message.",
      ok: false,
      status: 400,
    };
  }
  if (prompt.length > MAX_PROMPT_CHARACTERS) {
    return {
      code: "multi_model_tool_unsupported_input",
      message: `Multi-model tool input exceeds ${MAX_PROMPT_CHARACTERS} characters.`,
      ok: false,
      status: 400,
    };
  }

  if (input.id === "openrouter:advisor") {
    const model = input.configuration.advisor?.model;
    if (!isModelId(model)) return notConfigured("Advisor");
    const call = await dispatchSafely(input, {
      idempotencyKey: `${input.operationId}:advisor:0`,
      messages: [
        { content: ADVISOR_PROMPT, role: "system" },
        { content: prompt, role: "user" },
      ],
      model,
      purpose: "advisor",
    });
    return singleCallResult("openrouter:advisor", call);
  }

  if (input.id === "openrouter:subagent") {
    const model = input.configuration.subagent?.model;
    if (!isModelId(model)) return notConfigured("Subagent");
    const call = await dispatchSafely(input, {
      idempotencyKey: `${input.operationId}:subagent:0`,
      messages: [
        { content: SUBAGENT_PROMPT, role: "system" },
        { content: prompt, role: "user" },
      ],
      model,
      purpose: "subagent",
    });
    return singleCallResult("openrouter:subagent", call);
  }

  const candidateModels = normalizeCandidateModels(
    input.configuration.fusion?.candidateModels,
  );
  const judgeModel = input.configuration.fusion?.judgeModel;
  if (candidateModels.length < 2 || !isModelId(judgeModel)) {
    return notConfigured("Fusion");
  }
  const calls: Array<AccountedModelCall & { purpose: string }> = [];
  let callIndex = 0;
  const orchestration = await runFusionOrchestration({
    callModel: async (model, messages) => {
      const purpose = model === judgeModel ? "fusion_judge" : "fusion_candidate";
      const call = await dispatchSafely(input, {
        idempotencyKey: `${input.operationId}:fusion:${callIndex++}`,
        messages: messages.map((message) => ({
          content: message.content,
          role: message.role === "system" ? "system" : "user",
        })),
        model,
        purpose,
      });
      calls.push({ ...call, purpose });
      return call.ok
        ? { content: call.content, error: null, evidence: null, recovery: null }
        : {
            content: "",
            error: call.message,
            evidence: null,
            recovery: { code: call.code },
          };
    },
    fuser: judgeModel,
    models: candidateModels,
    prompt,
  });
  if (!orchestration.fused?.content.trim()) {
    const failed = calls.find((call) => !call.ok);
    return dispatchFailure(
      failed && !failed.ok ? failed.message : "Fusion did not produce a final answer.",
    );
  }
  const successful = calls.filter(
    (call): call is Extract<AccountedModelCall, { ok: true }> & { purpose: string } =>
      call.ok,
  );
  return {
    execution: {
      content: orchestration.fused.content,
      generationIds: successful.map((call) => call.generationId),
      id: "openrouter:fusion",
      models: successful.map((call) => call.model),
    },
    ok: true,
  };
}

export function buildMultiModelToolContext(
  execution: MultiModelServerToolExecution,
) {
  return {
    content: [
      `WheelRouter executed ${execution.id} through metered gateway calls.`,
      `Nested generation ids: ${execution.generationIds.join(", ")}.`,
      "Use the following result as supporting context. Do not claim the nested model performed external actions.",
      execution.content,
    ].join("\n"),
    role: "system" as const,
  };
}

async function dispatchSafely(
  input: Pick<
    Parameters<typeof executeMultiModelServerTool>[0],
    "dispatch" | "signal"
  >,
  call: Omit<Parameters<AccountedModelDispatcher>[0], "maxCompletionTokens" | "signal">,
) {
  if (input.signal?.aborted) return failedCall("request_cancelled", "Request cancelled.", 499);
  try {
    const result = await input.dispatch({
      ...call,
      maxCompletionTokens: MAX_COMPLETION_TOKENS,
      signal: input.signal,
    });
    if (result.ok && (!result.generationId.trim() || !result.content.trim())) {
      return failedCall(
        "missing_generation_evidence",
        "The metered model call returned no generation evidence or content.",
        502,
      );
    }
    return result;
  } catch (error) {
    return failedCall(
      "nested_dispatch_failed",
      error instanceof Error ? error.message : "Nested model dispatch failed.",
      502,
    );
  }
}

function singleCallResult(
  id: "openrouter:advisor" | "openrouter:subagent",
  call: AccountedModelCall,
): MultiModelServerToolResult {
  if (!call.ok) return dispatchFailure(call.message);
  return {
    execution: {
      content: call.content,
      generationIds: [call.generationId],
      id,
      models: [call.model],
    },
    ok: true,
  };
}

function normalizeCandidateModels(value: unknown) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(isModelId))].slice(0, MAX_CANDIDATES);
}

function readLatestUserText(messages: unknown) {
  if (!Array.isArray(messages)) return null;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = readRecord(messages[index]);
    if (message?.role !== "user") continue;
    if (typeof message.content === "string") {
      const text = message.content.trim();
      return text || null;
    }
    if (!Array.isArray(message.content)) return null;
    const text = message.content
      .map((part) => {
        const record = readRecord(part);
        return record?.type === "text" && typeof record.text === "string"
          ? record.text
          : "";
      })
      .filter(Boolean)
      .join("\n")
      .trim();
    return text || null;
  }
  return null;
}

function readRecord(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function isModelId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function notConfigured(name: string): MultiModelServerToolResult {
  return {
    code: "multi_model_tool_invalid_configuration",
    message: `${name} requires an accounted model configuration.`,
    ok: false,
    status: 503,
  };
}

function dispatchFailure(message: string): MultiModelServerToolResult {
  return {
    code: "multi_model_tool_dispatch_failed",
    message,
    ok: false,
    status: 502,
  };
}

function cancelled(): MultiModelServerToolResult {
  return {
    code: "multi_model_tool_cancelled",
    message: "Request cancelled.",
    ok: false,
    status: 499,
  };
}

function failedCall(code: string, message: string, status: number): AccountedModelCall {
  return { code, message, ok: false, status };
}

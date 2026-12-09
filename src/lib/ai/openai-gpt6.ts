import type { GatewayModel } from "./models";
import { openAIError } from "#/lib/gateway-core/openai-compatible";

// Verified against the official model pages on 2026-10-31. These are standard
// text-token tariffs, not supplier invoices or a proof of a global spend cap.
const definitions = [
  { id: "gpt-6.1-sol", name: "GPT-6.1 Sol", input: 2, output: 10, none: false },
  {
    id: "gpt-6.1-terra",
    name: "GPT-6.1 Terra",
    input: 1,
    output: 5,
    none: true,
  },
  {
    id: "gpt-6-astra",
    name: "GPT-6 Astra",
    input: 10,
    output: 50,
    none: false,
  },
  { id: "gpt-6-sol", name: "GPT-6 Sol", input: 2, output: 10, none: true },
  { id: "gpt-6-luna", name: "GPT-6 Luna", input: 0.1, output: 0.5, none: true },
] as const;

export const openaiGpt6Models: Array<GatewayModel & { provider: "openai" }> =
  definitions.map(
    (model) =>
      ({
        id: `openai/${model.id}`,
        name: model.name,
        ownedBy: "openai",
        provider: "openai",
        upstreamModel: model.id,
        categories: [
          "coding",
          "multimodal",
          "reasoning",
          "text",
          ...(model.none ? ["fast" as const] : []),
        ],
        capabilities: {
          contextWindow: 1_050_000,
          input: ["text", "image"],
          output: ["text"],
          quantization: "unknown",
        },
        // Tool support depends on endpoint and effort. Do not advertise unconditional
        // Chat tool support before the Responses migration is certified.
        supportedParameters: [
          "max_completion_tokens",
          "reasoning",
          "response_format",
          "stream",
          "stream_options",
          "structured_outputs",
        ],
        pricing: {
          inputPerMillionUsd: model.input,
          outputPerMillionUsd: model.output,
          longContext: {
            promptTokenThreshold: 272_000,
            inputMultiplier: 2,
            outputMultiplier: 1.5,
          },
        },
      }) satisfies GatewayModel,
  );

function definition(modelId: string) {
  return definitions.find(
    (model) => model.id === modelId.replace(/^openai\//, ""),
  );
}

export function readGpt6ReasoningEffort(body: Record<string, unknown>) {
  const reasoning = body.reasoning;
  const controls =
    reasoning && typeof reasoning === "object" && !Array.isArray(reasoning)
      ? (reasoning as Record<string, unknown>)
      : null;
  const effort = body.reasoning_effort ?? controls?.effort;
  if (effort != null) return effort;
  // Chat's reasoning switch must not be silently ignored. Models without a
  // none mode reject disabling it before billing rather than pretending it is off.
  return typeof controls?.enabled === "boolean"
    ? controls.enabled
      ? "medium"
      : "none"
    : effort;
}

export function getGpt6ChatRequestError(
  body: Record<string, unknown>,
  modelId: string,
): Response | null {
  const model = definition(modelId);
  if (!model) return null;
  const effort = readGpt6ReasoningEffort(body);
  const supported = [
    "low",
    "medium",
    "high",
    "xhigh",
    "max",
    ...(model.none ? ["none"] : []),
  ];
  if (
    effort != null &&
    (typeof effort !== "string" || !supported.includes(effort))
  ) {
    return openAIError(
      `Unsupported reasoning effort for ${model.id}. Supported: ${supported.join(", ")}.`,
      400,
      "unsupported_reasoning_effort",
      "invalid_request_error",
      "reasoning_effort",
    );
  }
  const hasTools =
    (Array.isArray(body.tools) && body.tools.length > 0) ||
    (Array.isArray(body.functions) && body.functions.length > 0) ||
    body.tool_choice != null ||
    body.function_call != null;
  if (
    hasTools &&
    !(["gpt-6-sol", "gpt-6-luna"].includes(model.id) && effort === "none")
  ) {
    return openAIError(
      `Tool calling for ${model.id} with this effort is not enabled on this gateway's Chat endpoint; a native Responses adapter is required.`,
      400,
      "responses_api_required",
      "invalid_request_error",
      "tools",
    );
  }
  return null;
}

export function normalizeGpt6ChatBody(
  body: Record<string, unknown>,
  original: Record<string, unknown>,
  modelId: string,
): Record<string, unknown> {
  if (!definition(modelId)) return body;
  const { max_tokens: maxTokens, ...normalized } = body;
  const effort = readGpt6ReasoningEffort(original);
  if (effort != null) normalized.reasoning_effort = effort;
  if (
    normalized.max_completion_tokens === undefined &&
    typeof maxTokens === "number"
  ) {
    normalized.max_completion_tokens = maxTokens;
  }
  if (effort !== "none") {
    for (const parameter of [
      "temperature",
      "top_p",
      "logprobs",
      "top_logprobs",
    ])
      delete normalized[parameter];
  }
  return normalized;
}

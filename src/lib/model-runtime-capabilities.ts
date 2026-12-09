export type ModelRuntimeEndpointKind =
  | "chat-completions"
  | "embeddings"
  | "image-generation"
  | "rerank"
  | "speech"
  | "transcription"
  | "video-generation";

export type ModelRuntimeCapability =
  | {
      kind: "chat-completions" | "embeddings";
      method: "POST";
      path: "/v1/chat/completions" | "/v1/embeddings";
      status: "executable";
    }
  | {
      kind: Exclude<
        ModelRuntimeEndpointKind,
        "chat-completions" | "embeddings"
      >;
      path:
        | "/audio/speech"
        | "/audio/transcriptions"
        | "/images"
        | "/rerank"
        | "/videos";
      reason: string;
      status: "planned";
    }
  | {
      reason: string;
      status: "unavailable";
    };

export type ModelRuntimeCapabilityInput = {
  callable: boolean;
  inputModalities?: readonly string[] | null;
  outputModalities?: readonly string[] | null;
};

const CHAT_INPUT_MODALITIES = new Set([
  "audio",
  "file",
  "image",
  "text",
  "video",
]);

const PLANNED_OUTPUTS = [
  {
    kind: "image-generation",
    modality: "image",
    path: "/images",
    reason:
      "Image generation is not executable yet; the current route validates requests but has no certified production adapter.",
  },
  {
    kind: "speech",
    modality: "speech",
    path: "/audio/speech",
    reason:
      "Speech generation is not executable yet; the current route validates requests but has no certified production adapter.",
  },
  {
    kind: "transcription",
    modality: "transcription",
    path: "/audio/transcriptions",
    reason:
      "Transcription is not executable yet; the current route validates requests but has no certified production adapter.",
  },
  {
    kind: "rerank",
    modality: "rerank",
    path: "/rerank",
    reason:
      "Reranking is not executable yet; the current route validates requests but has no certified production adapter.",
  },
  {
    kind: "video-generation",
    modality: "video",
    path: "/videos",
    reason:
      "Video generation is not executable yet; the current route validates requests but has no certified production adapter or job store.",
  },
] as const;

export function resolveModelRuntimeCapability({
  callable,
  inputModalities,
  outputModalities,
}: ModelRuntimeCapabilityInput): ModelRuntimeCapability {
  const inputs = normalizeModalities(inputModalities);
  const outputs = normalizeModalities(outputModalities);

  if (inputs.length === 0 || outputs.length === 0) {
    return {
      reason: "Runtime modality metadata is missing.",
      status: "unavailable",
    };
  }

  const unknownInputs = inputs.filter(
    (modality) => !CHAT_INPUT_MODALITIES.has(modality),
  );
  const knownOutputs = new Set([
    "audio",
    "embeddings",
    "image",
    "rerank",
    "speech",
    "text",
    "transcription",
    "video",
  ]);
  const unknownOutputs = outputs.filter(
    (modality) => !knownOutputs.has(modality),
  );

  if (unknownInputs.length > 0 || unknownOutputs.length > 0) {
    return {
      reason: "This model uses runtime modalities that are not supported.",
      status: "unavailable",
    };
  }

  const planned = PLANNED_OUTPUTS.find(({ modality }) =>
    outputs.includes(modality),
  );

  if (planned) {
    return {
      kind: planned.kind,
      path: planned.path,
      reason: planned.reason,
      status: "planned",
    };
  }

  if (outputs.includes("audio")) {
    return {
      reason:
        "Audio output is not executable yet; no certified production audio adapter is available.",
      status: "unavailable",
    };
  }

  if (!callable) {
    return {
      reason: "This model is not configured for runtime requests.",
      status: "unavailable",
    };
  }

  if (outputs.includes("embeddings")) {
    return {
      kind: "embeddings",
      method: "POST",
      path: "/v1/embeddings",
      status: "executable",
    };
  }

  if (outputs.includes("text")) {
    return {
      kind: "chat-completions",
      method: "POST",
      path: "/v1/chat/completions",
      status: "executable",
    };
  }

  return {
    reason: "No executable runtime endpoint matches this model.",
    status: "unavailable",
  };
}

function normalizeModalities(value: readonly string[] | null | undefined) {
  if (!value) {
    return [];
  }

  return [
    ...new Set(
      value.map((modality) => modality.trim().toLowerCase()).filter(Boolean),
    ),
  ];
}

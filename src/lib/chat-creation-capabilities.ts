export type ChatCreationCapability = {
  available: false;
  endpoint: string | null;
  reason: string;
  reasonCode: "artifact_runtime_unconfigured" | "image_adapter_unconfigured";
  requirements: readonly string[];
  status: "planned" | "unavailable";
};

export type ChatCreationCapabilities = {
  artifactCreation: ChatCreationCapability;
  imageGeneration: ChatCreationCapability;
  object: "chat_creation_capabilities";
};

export const CHAT_CREATION_CAPABILITIES: ChatCreationCapabilities = {
  object: "chat_creation_capabilities",
  imageGeneration: {
    available: false,
    endpoint: "/images",
    reasonCode: "image_adapter_unconfigured",
    reason:
      "Image generation is part of the OpenRouter-compatible API surface, but this gateway has not certified a production image adapter, pricing, and usage ledger yet.",
    requirements: [
      "production_image_adapter",
      "image_pricing",
      "image_usage_ledger",
    ],
    status: "planned",
  },
  artifactCreation: {
    available: false,
    endpoint: null,
    reasonCode: "artifact_runtime_unconfigured",
    reason:
      "Artifact creation is not available because this gateway has no artifact runtime, persistence model, or trusted download path.",
    requirements: [
      "artifact_runtime",
      "artifact_persistence",
      "trusted_artifact_download",
    ],
    status: "unavailable",
  },
};

export function getChatCreationCapabilities(): ChatCreationCapabilities {
  return CHAT_CREATION_CAPABILITIES;
}

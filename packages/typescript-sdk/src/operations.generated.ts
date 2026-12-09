// This file is generated from src/lib/openapi-contract.server.ts.
// Run `pnpm sdk:typescript:generate` to update it.

export const sdkOperationManifest = [
  {
    auth: "optional",
    method: "GET",
    operationId: "countModelsOpenAiAlias",
    path: "/v1/models/count",
  },
  {
    auth: "required",
    method: "POST",
    operationId: "createChatCompletionOpenAiAlias",
    path: "/v1/chat/completions",
  },
  {
    auth: "required",
    method: "POST",
    operationId: "createEmbeddingsOpenAiAlias",
    path: "/v1/embeddings",
  },
  {
    auth: "required",
    method: "POST",
    operationId: "createManagedKeyOpenAiAlias",
    path: "/v1/keys",
  },
  {
    auth: "required",
    method: "POST",
    operationId: "createResponsesOpenAiAlias",
    path: "/v1/responses",
  },
  {
    auth: "required",
    method: "POST",
    operationId: "createTextCompletionOpenAiAlias",
    path: "/v1/completions",
  },
  {
    auth: "required",
    method: "GET",
    operationId: "getCreditsOpenAiAlias",
    path: "/v1/credits",
  },
  {
    auth: "required",
    method: "GET",
    operationId: "getCurrentKeyOpenAiAlias",
    path: "/v1/key",
  },
  {
    auth: "required",
    method: "GET",
    operationId: "getGenerationOpenAiAlias",
    path: "/v1/generation",
  },
  {
    auth: "required",
    method: "GET",
    operationId: "getManagedKeyOpenAiAlias",
    path: "/v1/keys/{id}",
  },
  {
    auth: "required",
    method: "GET",
    operationId: "getResponseCacheAnalyticsOpenAiAlias",
    path: "/v1/cache/analytics",
  },
  {
    auth: "required",
    method: "GET",
    operationId: "listKeyActivityOpenAiAlias",
    path: "/v1/activity",
  },
  {
    auth: "required",
    method: "GET",
    operationId: "listManagedKeysOpenAiAlias",
    path: "/v1/keys",
  },
  {
    auth: "optional",
    method: "GET",
    operationId: "listModelEndpointsOpenAiAlias",
    path: "/v1/models/{author}/{slug}/endpoints",
  },
  {
    auth: "optional",
    method: "GET",
    operationId: "listModelsOpenAiAlias",
    path: "/v1/models",
  },
  {
    auth: "optional",
    method: "GET",
    operationId: "listProvidersOpenAiAlias",
    path: "/v1/providers",
  },
  {
    auth: "required",
    method: "GET",
    operationId: "listZdrEndpointsOpenAiAlias",
    path: "/v1/endpoints/zdr",
  },
  {
    auth: "required",
    method: "DELETE",
    operationId: "revokeManagedKeyOpenAiAlias",
    path: "/v1/keys/{id}",
  },
  {
    auth: "required",
    method: "PATCH",
    operationId: "updateManagedKeyByPathOpenAiAlias",
    path: "/v1/keys/{id}",
  },
] as const;

export type SdkOperation = (typeof sdkOperationManifest)[number];

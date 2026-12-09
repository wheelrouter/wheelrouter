import { existsSync, readFileSync } from "node:fs";

const paths = {
  rootPackage: "package.json",
  package: "packages/typescript-sdk/package.json",
  packageReadme: "packages/typescript-sdk/README.md",
  buildTsconfig: "packages/typescript-sdk/tsconfig.build.json",
  index: "packages/typescript-sdk/src/index.ts",
  client: "packages/typescript-sdk/src/client.ts",
  error: "packages/typescript-sdk/src/error.ts",
  operationManifest: "packages/typescript-sdk/src/operations.generated.ts",
  openApiTypes: "packages/typescript-sdk/src/openapi.generated.ts",
  operationGenerator: "scripts/generate-typescript-sdk-operation-manifest.ts",
  openApiTypeGenerator: "scripts/generate-typescript-sdk-openapi-types.ts",
  operationManifestSource:
    "src/lib/typescript-sdk-openapi-operation-manifest.ts",
  openApiTypePlan: "src/lib/typescript-sdk-openapi-type-plan.ts",
  openApiSchemaRenderer: "src/lib/typescript-sdk-openapi-schema-renderer.ts",
  openApiTypeSource: "src/lib/typescript-sdk-openapi-type-source.ts",
  sse: "packages/typescript-sdk/src/sse.ts",
  types: "packages/typescript-sdk/src/types.ts",
  validation: "packages/typescript-sdk/src/validation.ts",
  docs: "docs/sdk/typescript-preview.md",
} as const;

const failures: string[] = [];
const contents = Object.fromEntries(
  Object.entries(paths).map(([name, path]) => [name, read(path)]),
) as Record<keyof typeof paths, string>;

checkPackageMetadata(contents.package);
checkBuildTsconfig(contents.buildTsconfig);
checkRootScripts(contents.rootPackage);

requireAll(paths.index, contents.index, [
  'export { WheelRouter } from "./client.js"',
  'export { WheelRouterError } from "./error.js"',
  'export { sdkOperationManifest } from "./operations.generated.js"',
  'export type { SdkOperation } from "./operations.generated.js"',
  "OpenApiOperationId",
  "OpenApiOperations",
  "OpenApiSchemas",
  "ChatCompletionRequest",
  "ChatCompletionResponse",
  "ChatCompletionStreamRequest",
  "ChatCompletionEvent",
  "TextCompletionEvent",
  "TextCompletionRequest",
  "TextCompletionResponse",
  "TextCompletionStreamRequest",
  "Embedding",
  "EmbeddingInput",
  "EmbeddingRequest",
  "EmbeddingResponse",
  "ModelListResponse",
  "ModelCountRequest",
  "ModelCountResponse",
  "ModelEndpoint",
  "ModelEndpointsRequest",
  "ModelEndpointsResponse",
  "ZdrEndpoint",
  "ZdrEndpointListResponse",
  "ZdrEndpointQuantization",
  "Provider",
  "ProviderListResponse",
  "CurrentKeyData",
  "CurrentKeyRateLimit",
  "CurrentKeyResponse",
  "CreditsData",
  "CreditsResponse",
  "ActivityItem",
  "ActivityListRequest",
  "ActivityListResponse",
  "GenerationApiType",
  "GenerationData",
  "GenerationResponse",
  "RequestOptions",
  "ResponseEvent",
  "ResponseInput",
  "ResponseObject",
  "ResponseRequest",
  "ResponseRequestBase",
  "ResponseStreamRequest",
  "WheelRouterOptions",
  "isModelListResponse",
  "isModelCountResponse",
  "isModelEndpointsResponse",
  "isZdrEndpointListResponse",
  "isProviderListResponse",
  "isCurrentKeyResponse",
  "isCreditsResponse",
  "isActivityListResponse",
  "isGenerationResponse",
  "isEmbeddingResponse",
  "isChatCompletionResponse",
  "isChatCompletionEvent",
  "isTextCompletionResponse",
  "isTextCompletionEvent",
  "isResponseObject",
  "isResponseEvent",
]);

requireAll(paths.operationManifest, contents.operationManifest, [
  "This file is generated from src/lib/openapi-contract.server.ts",
  "pnpm sdk:typescript:generate",
  "export const sdkOperationManifest",
  'method: "GET"',
  'operationId: "listModelsOpenAiAlias"',
  'path: "/v1/models"',
  'operationId: "countModelsOpenAiAlias"',
  'path: "/v1/models/count"',
  'operationId: "listModelEndpointsOpenAiAlias"',
  'path: "/v1/models/{author}/{slug}/endpoints"',
  'operationId: "listProvidersOpenAiAlias"',
  'path: "/v1/providers"',
  'operationId: "listZdrEndpointsOpenAiAlias"',
  'path: "/v1/endpoints/zdr"',
  'operationId: "getCurrentKeyOpenAiAlias"',
  'path: "/v1/key"',
  'operationId: "createManagedKeyOpenAiAlias"',
  'operationId: "getManagedKeyOpenAiAlias"',
  'operationId: "updateManagedKeyByPathOpenAiAlias"',
  'operationId: "revokeManagedKeyOpenAiAlias"',
  'path: "/v1/keys/{id}"',
  'operationId: "getCreditsOpenAiAlias"',
  'path: "/v1/credits"',
  'operationId: "listKeyActivityOpenAiAlias"',
  'path: "/v1/activity"',
  'operationId: "getGenerationOpenAiAlias"',
  'path: "/v1/generation"',
  'operationId: "getResponseCacheAnalyticsOpenAiAlias"',
  'path: "/v1/cache/analytics"',
  'operationId: "createChatCompletionOpenAiAlias"',
  'path: "/v1/chat/completions"',
  'operationId: "createTextCompletionOpenAiAlias"',
  'path: "/v1/completions"',
  'operationId: "createEmbeddingsOpenAiAlias"',
  'path: "/v1/embeddings"',
  'operationId: "createResponsesOpenAiAlias"',
  'path: "/v1/responses"',
  "export type SdkOperation",
]);

requireAll(paths.openApiTypes, contents.openApiTypes, [
  "This file is generated from src/lib/openapi-contract.server.ts",
  "export type OpenApiSchemas",
  "export type OpenApiOperations",
  "export type OpenApiOperationId = keyof OpenApiOperations",
  "createChatCompletionOpenAiAlias",
  "updateManagedKeyByPathOpenAiAlias",
]);

requireAll(paths.openApiTypeGenerator, contents.openApiTypeGenerator, [
  "renderTypescriptSdkOpenApiTypes",
  "extractTypescriptSdkOperationManifest",
  "--check",
  "OpenAPI types are stale",
]);

requireAll(paths.openApiTypePlan, contents.openApiTypePlan, [
  "extractTypescriptSdkOpenApiTypePlan",
  "componentSchemaNames",
  "successResponse",
]);

requireAll(paths.openApiSchemaRenderer, contents.openApiSchemaRenderer, [
  "renderTypescriptSdkOpenApiSchema",
  "OpenApiSchemas",
  "unsupported keyword",
]);

requireAll(paths.openApiTypeSource, contents.openApiTypeSource, [
  "renderTypescriptSdkOpenApiTypes",
  "OpenApiOperations",
  "OpenApiOperationId",
]);
checkOccurrenceCount(
  paths.operationManifest,
  contents.operationManifest,
  "operationId:",
  19,
);

requireAll(paths.operationGenerator, contents.operationGenerator, [
  'createOpenApiDocument("http://localhost:3000")',
  "extractTypescriptSdkOperationManifest",
  "renderTypescriptSdkOperationManifest",
  'process.argv.includes("--check")',
  "TypeScript SDK operation manifest is stale",
]);

requireAll(paths.operationManifestSource, contents.operationManifestSource, [
  'path: "/v1/models"',
  'path: "/v1/models/count"',
  'path: "/v1/models/{author}/{slug}/endpoints"',
  'path: "/v1/providers"',
  'path: "/v1/endpoints/zdr"',
  'path: "/v1/key"',
  'path: "/v1/keys"',
  'path: "/v1/keys/{id}"',
  'path: "/v1/credits"',
  'path: "/v1/activity"',
  'path: "/v1/generation"',
  'path: "/v1/cache/analytics"',
  'path: "/v1/chat/completions"',
  'path: "/v1/completions"',
  'path: "/v1/embeddings"',
  'path: "/v1/responses"',
  "export function extractTypescriptSdkOperationManifest",
  "export function renderTypescriptSdkOperationManifest",
]);
checkOccurrenceCount(
  paths.operationManifestSource,
  contents.operationManifestSource,
  'path: "/v1/',
  19,
);

requireAll(paths.client, contents.client, [
  "export class WheelRouter",
  "readonly models:",
  "list:",
  "readonly chat:",
  "completions:",
  "create:",
  'this.#request("/models"',
  "count:",
  "query: ModelCountRequest",
  "this.#request(`/models/count${suffix}`",
  "endpoints:",
  "query?: ModelEndpointsRequest",
  "this.#listModelEndpoints(author, slug, query, requestOptions)",
  "#listModelEndpoints(",
  "query: ModelEndpointsRequest = {}",
  "Invalid model endpoints query",
  "`/models/${encodedAuthor}/${encodedSlug}/endpoints${suffix}`",
  "readonly providers:",
  "this.providers = {",
  "#listProviders(",
  'this.#request("/providers"',
  "readonly endpoints:",
  "zdr:",
  "this.endpoints = {",
  "#listZdrEndpoints(",
  'this.#request("/endpoints/zdr"',
  "parseJsonResponse(response, isZdrEndpointListResponse)",
  "readonly key:",
  "this.key = {",
  "#getCurrentKey(",
  'this.#request("/key"',
  "readonly credits:",
  "this.credits = {",
  "#getCredits(",
  'this.#request("/credits"',
  "readonly activity:",
  "this.activity = {",
  "#listActivity(",
  "this.#request(`/activity${suffix}`",
  "readonly generations:",
  "this.generations = {",
  "#getGeneration(",
  "`/generation?${parameters.toString()}`",
  'throw new TypeError("Invalid generation id")',
  "readonly cache:",
  "analytics:",
  "this.cache = {",
  "#getResponseCacheAnalytics(",
  'this.#request("/cache/analytics"',
  'method: "GET"',
  'this.#request("/chat/completions"',
  'method: "POST"',
  "JSON.stringify(body)",
  "response.json()",
  "body.stream === true",
  "Promise<AsyncIterable<ChatCompletionEvent>>",
  "readonly embeddings:",
  "this.embeddings = {",
  "#createEmbedding(",
  "body: EmbeddingRequest",
  "Promise<EmbeddingResponse>",
  'this.#request("/embeddings"',
  "readonly responses:",
  "this.responses = {",
  "#createResponse(",
  "body: ResponseRequest",
  "ResponseStreamRequest",
  "Promise<AsyncIterable<ResponseEvent>>",
  "Promise<ResponseObject>",
  'this.#request("/responses"',
  "signal: options.signal",
  "throw await toWheelRouterError(response)",
  'from "./validation.js"',
  "parseJsonResponse(response, isModelListResponse)",
  "parseJsonResponse(response, isModelCountResponse)",
  "parseJsonResponse(response, isModelEndpointsResponse)",
  "parseJsonResponse(response, isProviderListResponse)",
  "parseJsonResponse(response, isCurrentKeyResponse)",
  "parseJsonResponse(response, isCreditsResponse)",
  "parseJsonResponse(response, isActivityListResponse)",
  "parseJsonResponse(response, isGenerationResponse)",
  "parseJsonResponse(response, isEmbeddingResponse)",
  "parseJsonResponse(response, isChatCompletionResponse)",
  "this.completions = {",
  "#createTextCompletion(",
  "body: TextCompletionRequest",
  "TextCompletionStreamRequest",
  "Promise<AsyncIterable<TextCompletionEvent>>",
  "Promise<TextCompletionResponse>",
  'this.#request("/completions"',
  "parseJsonResponse(response, isTextCompletionResponse)",
  "parseJsonResponse(response, isResponseObject)",
  "parseServerSentEvents(response.body, isChatCompletionEvent)",
  "parseServerSentEvents(response.body, isTextCompletionEvent)",
  "parseServerSentEvents(response.body, isResponseEvent)",
]);

requireAll(paths.validation, contents.validation, [
  "export function isModelListResponse",
  "export function isModelCountResponse",
  "export function isModelEndpointsResponse",
  "export function isProviderListResponse",
  "export function isZdrEndpointListResponse",
  "export function isCurrentKeyResponse",
  "export function isCreditsResponse",
  "export function isActivityListResponse",
  "export function isGenerationResponse",
  "export function isEmbeddingResponse",
  "export function isChatCompletionResponse",
  "export function isChatCompletionEvent",
  "export function isTextCompletionResponse",
  "export function isTextCompletionEvent",
  "export function isResponseObject",
  "export function isResponseEvent",
]);

requireAll(paths.types, contents.types, [
  'import type { OpenApiOperations } from "./openapi.generated.js"',
  "apiKey: string",
  "baseURL?: string",
  "signal?: AbortSignal",
  "export type EmbeddingInput",
  "export type ModelListResponse =",
  'OpenApiOperations["listModelsOpenAiAlias"]["response"]',
  "export type ModelCountRequest =",
  'OpenApiOperations["countModelsOpenAiAlias"]["queryParameters"]',
  "export type ModelCountResponse =",
  'OpenApiOperations["countModelsOpenAiAlias"]["response"]',
  "export type ModelEndpointsRequest =",
  'OpenApiOperations["listModelEndpointsOpenAiAlias"]["queryParameters"]',
  "export interface ModelEndpoint",
  "export type ModelEndpointsResponse =",
  'OpenApiOperations["listModelEndpointsOpenAiAlias"]["response"]',
  "export interface Provider",
  "export type ProviderListResponse =",
  'OpenApiOperations["listProvidersOpenAiAlias"]["response"]',
  "export type ZdrEndpointQuantization",
  "export interface ZdrEndpoint",
  "export type ZdrEndpointListResponse =",
  'OpenApiOperations["listZdrEndpointsOpenAiAlias"]["response"]',
  "export interface CurrentKeyData",
  "export type CurrentKeyResponse =",
  'OpenApiOperations["getCurrentKeyOpenAiAlias"]["response"]',
  "export interface CreditsData",
  "export type CreditsResponse =",
  'OpenApiOperations["getCreditsOpenAiAlias"]["response"]',
  "export type ActivityListRequest =",
  'OpenApiOperations["listKeyActivityOpenAiAlias"]["queryParameters"]',
  "export interface ActivityItem",
  "export type ActivityListResponse =",
  'OpenApiOperations["listKeyActivityOpenAiAlias"]["response"]',
  "export type ManagedKeyCreateRequest =",
  'OpenApiOperations["createManagedKeyOpenAiAlias"]["requestBody"]',
  "export type ManagedKeyCreateResponse =",
  'OpenApiOperations["createManagedKeyOpenAiAlias"]["response"]',
  "export type ManagedKeyResponse =",
  'OpenApiOperations["getManagedKeyOpenAiAlias"]["response"]',
  "export type ManagedKeyUpdateRequest =",
  'OpenApiOperations["updateManagedKeyByPathOpenAiAlias"]["requestBody"]',
  "export type ManagedKeyListRequest =",
  'OpenApiOperations["listManagedKeysOpenAiAlias"]["queryParameters"]',
  "export type ManagedKeyListResponse =",
  'OpenApiOperations["listManagedKeysOpenAiAlias"]["response"]',
  "export type ManagedKeyRevokeResponse =",
  'OpenApiOperations["revokeManagedKeyOpenAiAlias"]["response"]',
  "export type GenerationApiType",
  "export interface GenerationData",
  "export type GenerationResponse =",
  'OpenApiOperations["getGenerationOpenAiAlias"]["response"]',
  "export type ResponseCacheAnalyticsResponse =",
  'OpenApiOperations["getResponseCacheAnalyticsOpenAiAlias"]["response"]',
  "export type EmbeddingRequest =",
  'OpenApiOperations["createEmbeddingsOpenAiAlias"]["requestBody"]',
  "export type EmbeddingResponse =",
  'OpenApiOperations["createEmbeddingsOpenAiAlias"]["response"]',
  `export type ChatCompletionRequestBase = Omit<
  OpenApiOperations["createChatCompletionOpenAiAlias"]["requestBody"],
  "stream"
>;`,
  `export type TextCompletionRequestBase = Omit<
  OpenApiOperations["createTextCompletionOpenAiAlias"]["requestBody"],
  "stream"
>;`,
  "export type TextCompletionRequest =",
  "export type TextCompletionStreamRequest =",
  "export type TextCompletionResponse =",
  'OpenApiOperations["createTextCompletionOpenAiAlias"]["response"]',
  "export type TextCompletionEvent",
  "export type ChatCompletionResponse =",
  'OpenApiOperations["createChatCompletionOpenAiAlias"]["response"]',
  "export interface ChatCompletionEvent",
  "export type ResponseInput",
  `export type ResponseRequestBase = Omit<
  OpenApiOperations["createResponsesOpenAiAlias"]["requestBody"],
  "stream"
>;`,
  "export type ResponseRequest =",
  "export type ResponseStreamRequest =",
  "export type ResponseObject =",
  'OpenApiOperations["createResponsesOpenAiAlias"]["response"]',
  "export interface ResponseEvent",
  "stream?: false",
  "stream: true",
]);

requireAll(paths.sse, contents.sse, [
  "ReadableStream<Uint8Array>",
  'if (data === "[DONE]")',
  'throw new Error("Invalid SSE event data")',
  "await reader.cancel()",
]);

requireAll(paths.error, contents.error, [
  "export class WheelRouterError extends Error",
  "readonly status: number",
  "readonly code: string",
  "readonly requestId: string | undefined",
]);

requireAll(paths.packageReadme, contents.packageReadme, [
  "keys.create(body)",
  "keys.update(id, body)",
  "keys.revoke(id)",
  "destructive operation is irreversible",
  "never execute a real revocation request",
  "one-time secret key material",
  "never returns secret key material",
  "logs, analytics, error reports, or source control",
  "redacted and do not expose",
  "runtime-validates the request body against",
  "an exact allowlist",
  "Invalid values, unknown properties, and accessor-backed",
  "Invalid managed key create body",
  "Invalid managed key update body",
  "and no request is sent",
]);

requireAll(paths.docs, contents.docs, [
  "unpublished, private preview",
  "deterministic ESM",
  "declaration files",
  "pnpm --filter @wheelrouter/sdk build",
  "pnpm sdk:typescript:pack:check",
  "temporary package archive",
  "packages/typescript-sdk/README.md",
  "No registry is contacted",
  "must not run `publish`",
  "package-artifact readiness evidence only",
  "packages/typescript-sdk/dist",
  "not publication evidence",
  "from this repository checkout",
  "load `.ts` source directly",
  "packages/typescript-sdk/src/index.ts",
  "./packages/typescript-sdk/src/index.ts",
  "AI_GATEWAY_API_KEY",
  "AI_GATEWAY_BASE_URL",
  "client.models.list()",
  "client.models.count(filters?)",
  "client.models.endpoints.list(author, slug, filters?)",
  "client.providers.list()",
  "client.endpoints.zdr.list()",
  "client.key.get()",
  "client.keys.list(filters?)",
  "client.keys.get(id)",
  "client.keys.create(body)",
  "client.keys.update(id, body)",
  "client.keys.revoke(id)",
  "one-time secret key material",
  "logs, analytics, error reports, or source control",
  "redacted and do not expose",
  "runtime-validates the body against an exact allowlist",
  "Invalid values, unknown properties, and accessor-backed properties",
  "Invalid managed key create body",
  "Invalid managed key update body",
  "request is sent",
  "client.credits.get()",
  "client.activity.list(filters?)",
  "client.generations.get(id)",
  "client.cache.analytics.get()",
  "client.chat.completions.create(...)",
  "client.completions.create(...)",
  "client.embeddings.create(...)",
  "client.responses.create(...)",
  "POST /v1/embeddings",
  "POST /v1/responses",
  "returns JSON",
  "server-sent event (SSE)",
  "async iterable of SSE events",
  "AbortSignal",
  "optional second argument",
  "WheelRouterError",
  "Malformed JSON",
  "malformed SSE",
  "streaming response without a body",
  "Cancellation and transport failures remain native errors",
  "shallow runtime",
  "additive provider fields pass through unchanged",
  "invalid_response_shape",
  "SSE event does not match the expected schema",
  "narrow runtime safety boundary",
  "do not validate data by themselves",
  "server-side environment or secret store",
  "not yet a fully generated SDK",
  "deterministic OpenAPI-derived operation manifest",
  "packages/typescript-sdk/src/operations.generated.ts",
  "packages/typescript-sdk/src/openapi.generated.ts",
  "pnpm sdk:typescript:generate",
  "pnpm sdk:typescript:generate:check",
  "nineteen operations currently exposed",
  "GET /v1/models",
  "GET /v1/models/count",
  "GET /v1/models/{author}/{slug}/endpoints",
  "GET /v1/providers",
  "GET /v1/endpoints/zdr",
  "GET /v1/key",
  "GET /v1/keys",
  "POST /v1/keys",
  "GET /v1/keys/{id}",
  "PATCH /v1/keys/{id}",
  "DELETE /v1/keys/{id}",
  "GET /v1/credits",
  "GET /v1/activity",
  "GET /v1/generation",
  "GET /v1/cache/analytics",
  "POST /v1/chat/completions",
  "POST /v1/completions",
  "POST /v1/embeddings",
  "POST /v1/responses",
  "OpenApiOperations",
  "OpenApiSchemas",
  "Unsupported or ambiguous schema",
  "silently becoming `any`",
  "public request/response aliases are still handwritten",
  "not full client generation",
  "not send requests",
  "certify providers",
  "no production-readiness",
  "catalog discovery metadata",
  "not proof that its provider credentials are",
  "currently callable",
  "privacy preflight",
  "sends no",
  "API-key metadata only",
  "never includes secret key material",
  "does not create, rotate, disable, delete, or otherwise mutate keys",
  "traffic to providers",
]);

rejectDocumentationClaims(contents.docs);

if (failures.length > 0) {
  console.error("TypeScript SDK preview contract failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(
    "TypeScript SDK preview contract passed (static, offline, unpublished).",
  );
}

function read(path: string): string {
  if (!existsSync(path)) {
    failures.push(`${path} is missing`);
    return "";
  }
  return readFileSync(path, "utf8");
}

function checkPackageMetadata(source: string): void {
  if (source === "") return;

  let metadata: unknown;
  try {
    metadata = JSON.parse(source);
  } catch {
    failures.push(`${paths.package} is not valid JSON`);
    return;
  }

  if (!isRecord(metadata)) {
    failures.push(`${paths.package} must contain a JSON object`);
    return;
  }

  checkEqual(metadata.name, "@wheelrouter/sdk", `${paths.package} name`);
  checkEqual(metadata.version, "0.0.0", `${paths.package} preview version`);
  checkEqual(metadata.private, true, `${paths.package} private flag`);
  checkEqual(metadata.main, "./dist/index.js", `${paths.package} main entry`);
  checkEqual(
    metadata.types,
    "./dist/index.d.ts",
    `${paths.package} types entry`,
  );
  checkEqual(metadata.sideEffects, false, `${paths.package} sideEffects flag`);

  if ("publishConfig" in metadata) {
    failures.push(
      `${paths.package} must not define publishConfig while unpublished`,
    );
  }

  const exportsField = metadata.exports;
  if (!isRecord(exportsField) || !isRecord(exportsField["."])) {
    failures.push(
      `${paths.package} must export only a source-backed root entry`,
    );
    return;
  }

  const rootExport = exportsField["."];
  checkEqual(
    rootExport.types,
    "./dist/index.d.ts",
    `${paths.package} root types export`,
  );
  checkEqual(
    rootExport.import,
    "./dist/index.js",
    `${paths.package} root import export`,
  );

  if (
    !Array.isArray(metadata.files) ||
    metadata.files.length !== 2 ||
    metadata.files[0] !== "dist" ||
    metadata.files[1] !== "README.md"
  ) {
    failures.push(
      `${paths.package} files must contain only "dist" and "README.md"`,
    );
  }

  if (!isRecord(metadata.scripts)) {
    failures.push(`${paths.package} must define scripts`);
  } else {
    checkEqual(
      metadata.scripts.build,
      "tsc -p tsconfig.build.json",
      `${paths.package} build script`,
    );
  }
}

function checkBuildTsconfig(source: string): void {
  if (source === "") return;

  let config: unknown;
  try {
    config = JSON.parse(source);
  } catch {
    failures.push(`${paths.buildTsconfig} is not valid JSON`);
    return;
  }

  if (!isRecord(config) || !isRecord(config.compilerOptions)) {
    failures.push(`${paths.buildTsconfig} must define compilerOptions`);
    return;
  }

  const compilerOptions = config.compilerOptions;
  checkEqual(
    compilerOptions.rootDir,
    "./src",
    `${paths.buildTsconfig} rootDir`,
  );
  checkEqual(compilerOptions.outDir, "./dist", `${paths.buildTsconfig} outDir`);
  checkEqual(
    compilerOptions.declaration,
    true,
    `${paths.buildTsconfig} declaration`,
  );
  checkEqual(
    compilerOptions.declarationMap,
    true,
    `${paths.buildTsconfig} declarationMap`,
  );
  checkEqual(
    compilerOptions.sourceMap,
    true,
    `${paths.buildTsconfig} sourceMap`,
  );

  if (
    !Array.isArray(config.include) ||
    config.include.length !== 1 ||
    config.include[0] !== "src/**/*.ts"
  ) {
    failures.push(
      `${paths.buildTsconfig} include must contain only "src/**/*.ts"`,
    );
  }
}

function checkRootScripts(source: string): void {
  if (source === "") return;

  let metadata: unknown;
  try {
    metadata = JSON.parse(source);
  } catch {
    failures.push(`${paths.rootPackage} is not valid JSON`);
    return;
  }

  if (!isRecord(metadata) || !isRecord(metadata.scripts)) {
    failures.push(`${paths.rootPackage} must define scripts`);
    return;
  }

  checkEqual(
    metadata.scripts["sdk:typescript:generate"],
    "tsx scripts/generate-typescript-sdk-operation-manifest.ts && tsx scripts/generate-typescript-sdk-openapi-types.ts",
    `${paths.rootPackage} sdk:typescript:generate script`,
  );
  checkEqual(
    metadata.scripts["sdk:typescript:generate:check"],
    "tsx scripts/generate-typescript-sdk-operation-manifest.ts --check && tsx scripts/generate-typescript-sdk-openapi-types.ts --check",
    `${paths.rootPackage} sdk:typescript:generate:check script`,
  );
  checkEqual(
    metadata.scripts["sdk:typescript:build"],
    "pnpm --dir packages/typescript-sdk build",
    `${paths.rootPackage} sdk:typescript:build script`,
  );
  checkEqual(
    metadata.scripts["sdk:typescript:build:check"],
    "tsx scripts/check-typescript-sdk-build.ts",
    `${paths.rootPackage} sdk:typescript:build:check script`,
  );
  checkEqual(
    metadata.scripts["sdk:typescript:pack:check"],
    "tsx scripts/check-typescript-sdk-package.ts",
    `${paths.rootPackage} sdk:typescript:pack:check script`,
  );
  if (
    typeof metadata.scripts["sdk:typescript:check"] !== "string" ||
    !metadata.scripts["sdk:typescript:check"].includes(
      "pnpm sdk:typescript:build:check",
    )
  ) {
    failures.push(
      `${paths.rootPackage} sdk:typescript:check must include the isolated build check`,
    );
  }
  if (
    typeof metadata.scripts["sdk:typescript:check"] !== "string" ||
    !metadata.scripts["sdk:typescript:check"].includes(
      "pnpm sdk:typescript:pack:check",
    )
  ) {
    failures.push(
      `${paths.rootPackage} sdk:typescript:check must include the offline package archive check`,
    );
  }
}

function rejectDocumentationClaims(docs: string): void {
  const forbidden: Array<[RegExp, string]> = [
    [
      /npm\s+(?:i|install|add)\s+@wheelrouter\/sdk/iu,
      "npm installation instruction",
    ],
    [/pnpm\s+add\s+@wheelrouter\/sdk/iu, "pnpm installation instruction"],
    [/yarn\s+add\s+@wheelrouter\/sdk/iu, "Yarn installation instruction"],
    [/(?:is|now)\s+published(?:\s+to|\s+on)?\s+npm/iu, "npm publication claim"],
    [/(?:is|now)\s+production[- ]ready/iu, "production-readiness claim"],
    [
      /(?:is|was)\s+(?:openapi[- ]|automatically\s+)?generated/iu,
      "generated SDK claim",
    ],
    [
      /(?:all|every)\s+providers?\s+(?:are|is|have been)\s+(?:accepted|certified|verified)/iu,
      "provider acceptance claim",
    ],
    [
      /(?:interfaces|types)\s+(?:alone\s+)?(?:perform|provide|guarantee)\s+(?:runtime\s+)?validation/iu,
      "interface-only runtime validation claim",
    ],
  ];

  for (const [pattern, label] of forbidden) {
    if (pattern.test(docs))
      failures.push(`${paths.docs} contains a forbidden ${label}`);
  }
}

function requireAll(path: string, source: string, needles: string[]): void {
  for (const needle of needles) {
    if (!source.includes(needle)) {
      failures.push(`${path} is missing ${JSON.stringify(needle)}`);
    }
  }
}

function checkOccurrenceCount(
  path: string,
  source: string,
  needle: string,
  expected: number,
): void {
  const actual = source.split(needle).length - 1;
  if (actual !== expected) {
    failures.push(
      `${path} must contain ${JSON.stringify(needle)} exactly ${expected} times (found ${actual})`,
    );
  }
}

function checkEqual(actual: unknown, expected: unknown, label: string): void {
  if (actual !== expected) {
    failures.push(`${label} must be ${JSON.stringify(expected)}`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

import { describe, expect, it } from "vitest";

import {
  extractTypescriptSdkOperationManifest,
  renderTypescriptSdkOperationManifest,
} from "#/lib/typescript-sdk-openapi-operation-manifest";

type TestOperation = {
  operationId?: string;
  security?: unknown;
};

type TestDocument = {
  paths: Record<string, Record<string, TestOperation>>;
};

function createDocument(): TestDocument {
  return {
    paths: {
      "/v1/activity": {
        get: {
          operationId: "listActivity",
          security: [{ bearerAuth: [] }],
        },
      },
      "/v1/cache/analytics": {
        get: {
          operationId: "getCacheAnalytics",
          security: [{ bearerAuth: [] }],
        },
      },
      "/v1/credits": {
        get: {
          operationId: "getCredits",
          security: [{ bearerAuth: [] }],
        },
      },
      "/v1/endpoints/zdr": {
        get: {
          operationId: "listZdrEndpoints",
          security: [{ bearerAuth: [] }],
        },
      },
      "/v1/generation": {
        get: {
          operationId: "getGeneration",
          security: [{ bearerAuth: [] }],
        },
      },
      "/v1/key": {
        get: {
          operationId: "getCurrentKey",
          security: [{ bearerAuth: [] }],
        },
      },
      "/v1/keys": {
        get: {
          operationId: "listManagedKeys",
          security: [{ bearerAuth: [] }],
        },
        post: {
          operationId: "createManagedKey",
          security: [{ bearerAuth: [] }],
        },
      },
      "/v1/keys/{id}": {
        delete: {
          operationId: "revokeManagedKey",
          security: [{ bearerAuth: [] }],
        },
        get: {
          operationId: "getManagedKey",
          security: [{ bearerAuth: [] }],
        },
        patch: {
          operationId: "updateManagedKey",
          security: [{ bearerAuth: [] }],
        },
      },
      "/v1/chat/completions": {
        post: {
          operationId: "createChatCompletion",
          security: [{ bearerAuth: [] }],
        },
      },
      "/v1/embeddings": {
        post: {
          operationId: "createEmbedding",
          security: [{ bearerAuth: [] }],
        },
      },
      "/v1/completions": {
        post: {
          operationId: "createTextCompletion",
          security: [{ bearerAuth: [] }],
        },
      },
      "/v1/models": {
        get: {
          operationId: "listModels",
          security: [{}, { bearerAuth: [] }],
        },
      },
      "/v1/models/count": {
        get: {
          operationId: "countModels",
          security: [{}, { bearerAuth: [] }],
        },
      },
      "/v1/models/{author}/{slug}/endpoints": {
        get: {
          operationId: "listModelEndpoints",
          security: [{}, { bearerAuth: [] }],
        },
      },
      "/v1/providers": {
        get: {
          operationId: "listProviders",
          security: [{}, { bearerAuth: [] }],
        },
      },
      "/v1/responses": {
        post: {
          operationId: "createResponse",
          security: [{ bearerAuth: [] }],
        },
      },
    },
  };
}

describe("TypeScript SDK OpenAPI operation manifest", () => {
  it("extracts supported operations in deterministic operationId order", () => {
    const entries = extractTypescriptSdkOperationManifest(createDocument());

    expect(entries).toEqual([
      {
        auth: "optional",
        method: "GET",
        operationId: "countModels",
        path: "/v1/models/count",
      },
      {
        auth: "required",
        method: "POST",
        operationId: "createChatCompletion",
        path: "/v1/chat/completions",
      },
      {
        auth: "required",
        method: "POST",
        operationId: "createEmbedding",
        path: "/v1/embeddings",
      },
      {
        auth: "required",
        method: "POST",
        operationId: "createManagedKey",
        path: "/v1/keys",
      },
      {
        auth: "required",
        method: "POST",
        operationId: "createResponse",
        path: "/v1/responses",
      },
      {
        auth: "required",
        method: "POST",
        operationId: "createTextCompletion",
        path: "/v1/completions",
      },
      {
        auth: "required",
        method: "GET",
        operationId: "getCacheAnalytics",
        path: "/v1/cache/analytics",
      },
      {
        auth: "required",
        method: "GET",
        operationId: "getCredits",
        path: "/v1/credits",
      },
      {
        auth: "required",
        method: "GET",
        operationId: "getCurrentKey",
        path: "/v1/key",
      },
      {
        auth: "required",
        method: "GET",
        operationId: "getGeneration",
        path: "/v1/generation",
      },
      {
        auth: "required",
        method: "GET",
        operationId: "getManagedKey",
        path: "/v1/keys/{id}",
      },
      {
        auth: "required",
        method: "GET",
        operationId: "listActivity",
        path: "/v1/activity",
      },
      {
        auth: "required",
        method: "GET",
        operationId: "listManagedKeys",
        path: "/v1/keys",
      },
      {
        auth: "optional",
        method: "GET",
        operationId: "listModelEndpoints",
        path: "/v1/models/{author}/{slug}/endpoints",
      },
      {
        auth: "optional",
        method: "GET",
        operationId: "listModels",
        path: "/v1/models",
      },
      {
        auth: "optional",
        method: "GET",
        operationId: "listProviders",
        path: "/v1/providers",
      },
      {
        auth: "required",
        method: "GET",
        operationId: "listZdrEndpoints",
        path: "/v1/endpoints/zdr",
      },
      {
        auth: "required",
        method: "DELETE",
        operationId: "revokeManagedKey",
        path: "/v1/keys/{id}",
      },
      {
        auth: "required",
        method: "PATCH",
        operationId: "updateManagedKey",
        path: "/v1/keys/{id}",
      },
    ]);
  });

  it("renders the extracted manifest reproducibly", () => {
    const entries = extractTypescriptSdkOperationManifest(createDocument());

    expect(renderTypescriptSdkOperationManifest(entries)).toBe(
      `// This file is generated from src/lib/openapi-contract.server.ts.
// Run \`pnpm sdk:typescript:generate\` to update it.

export const sdkOperationManifest = [
  {
    auth: "optional",
    method: "GET",
    operationId: "countModels",
    path: "/v1/models/count",
  },
  {
    auth: "required",
    method: "POST",
    operationId: "createChatCompletion",
    path: "/v1/chat/completions",
  },
  {
    auth: "required",
    method: "POST",
    operationId: "createEmbedding",
    path: "/v1/embeddings",
  },
  {
    auth: "required",
    method: "POST",
    operationId: "createManagedKey",
    path: "/v1/keys",
  },
  {
    auth: "required",
    method: "POST",
    operationId: "createResponse",
    path: "/v1/responses",
  },
  {
    auth: "required",
    method: "POST",
    operationId: "createTextCompletion",
    path: "/v1/completions",
  },
  {
    auth: "required",
    method: "GET",
    operationId: "getCacheAnalytics",
    path: "/v1/cache/analytics",
  },
  {
    auth: "required",
    method: "GET",
    operationId: "getCredits",
    path: "/v1/credits",
  },
  {
    auth: "required",
    method: "GET",
    operationId: "getCurrentKey",
    path: "/v1/key",
  },
  {
    auth: "required",
    method: "GET",
    operationId: "getGeneration",
    path: "/v1/generation",
  },
  {
    auth: "required",
    method: "GET",
    operationId: "getManagedKey",
    path: "/v1/keys/{id}",
  },
  {
    auth: "required",
    method: "GET",
    operationId: "listActivity",
    path: "/v1/activity",
  },
  {
    auth: "required",
    method: "GET",
    operationId: "listManagedKeys",
    path: "/v1/keys",
  },
  {
    auth: "optional",
    method: "GET",
    operationId: "listModelEndpoints",
    path: "/v1/models/{author}/{slug}/endpoints",
  },
  {
    auth: "optional",
    method: "GET",
    operationId: "listModels",
    path: "/v1/models",
  },
  {
    auth: "optional",
    method: "GET",
    operationId: "listProviders",
    path: "/v1/providers",
  },
  {
    auth: "required",
    method: "GET",
    operationId: "listZdrEndpoints",
    path: "/v1/endpoints/zdr",
  },
  {
    auth: "required",
    method: "DELETE",
    operationId: "revokeManagedKey",
    path: "/v1/keys/{id}",
  },
  {
    auth: "required",
    method: "PATCH",
    operationId: "updateManagedKey",
    path: "/v1/keys/{id}",
  },
] as const;

export type SdkOperation = (typeof sdkOperationManifest)[number];
`,
    );
  });

  it("fails clearly when a supported operation is missing", () => {
    const document = createDocument();
    delete document.paths["/v1/responses"].post;

    expect(() => extractTypescriptSdkOperationManifest(document)).toThrow(
      "POST /v1/responses is missing from the OpenAPI contract",
    );
  });

  it("fails clearly when a supported operation has no operationId", () => {
    const document = createDocument();
    delete document.paths["/v1/embeddings"].post.operationId;

    expect(() => extractTypescriptSdkOperationManifest(document)).toThrow(
      "POST /v1/embeddings must declare an operationId",
    );
  });

  it("fails clearly when security is missing or does not permit bearer auth", () => {
    const missingSecurity = createDocument();
    delete missingSecurity.paths["/v1/chat/completions"].post.security;

    expect(() =>
      extractTypescriptSdkOperationManifest(missingSecurity),
    ).toThrow("POST /v1/chat/completions must declare OpenAPI security");

    const wrongSecurity = createDocument();
    wrongSecurity.paths["/v1/chat/completions"].post.security = [
      { betterAuthSession: [] },
    ];

    expect(() => extractTypescriptSdkOperationManifest(wrongSecurity)).toThrow(
      "POST /v1/chat/completions must support bearerAuth",
    );
  });
});

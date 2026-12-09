import { describe, expect, it } from "vitest";

import { createOpenApiDocument } from "#/lib/openapi-contract.server";
import { extractTypescriptSdkOperationManifest } from "#/lib/typescript-sdk-openapi-operation-manifest";
import { renderTypescriptSdkOpenApiTypes } from "#/lib/typescript-sdk-openapi-type-source";

describe("TypeScript SDK OpenAPI type source", () => {
  it("renders all covered operations and their reachable schemas deterministically", () => {
    const document = createOpenApiDocument("http://localhost:3000");
    const manifest = extractTypescriptSdkOperationManifest(document);
    const first = renderTypescriptSdkOpenApiTypes(document, manifest);
    const second = renderTypescriptSdkOpenApiTypes(
      document,
      [...manifest].reverse(),
    );

    expect(first).toBe(second);
    for (const operation of manifest) {
      expect(first).toContain(`  ${JSON.stringify(operation.operationId)}: {`);
    }
    expect(first).toContain('"createChatCompletionOpenAiAlias"');
    expect(first).toContain('"ChatMessages":');
    expect(first).toContain(
      "export type OpenApiOperationId = keyof OpenApiOperations",
    );
    expect(first).not.toContain("any");
  });
});

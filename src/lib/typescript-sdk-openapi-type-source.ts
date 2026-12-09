import { renderTypescriptSdkOpenApiSchema } from "#/lib/typescript-sdk-openapi-schema-renderer";
import {
  extractTypescriptSdkOpenApiTypePlan,
  type OpenApiSchema,
  type SdkOpenApiParameterPlan,
} from "#/lib/typescript-sdk-openapi-type-plan";
import type { SdkOperationManifestEntry } from "#/lib/typescript-sdk-openapi-operation-manifest";

type OpenApiDocument = {
  components?: { schemas?: Record<string, OpenApiSchema> };
};

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function parameterObject(
  parameters: readonly SdkOpenApiParameterPlan[],
  location: SdkOpenApiParameterPlan["in"],
): OpenApiSchema {
  const selected = parameters.filter((parameter) => parameter.in === location);
  if (selected.length === 0) {
    return { additionalProperties: false, type: "object" };
  }
  return {
    additionalProperties: false,
    properties: Object.fromEntries(
      selected.map((parameter) => [parameter.name, parameter.schema]),
    ),
    required: selected
      .filter((parameter) => parameter.required)
      .map((parameter) => parameter.name),
    type: "object",
  };
}

function renderRequestBody(
  requestBody: ReturnType<
    typeof extractTypescriptSdkOpenApiTypePlan
  >[number]["requestBody"],
): string {
  if (requestBody.kind === "none") return "never";
  if (requestBody.kind === "non-json") return "unknown";
  const rendered = renderTypescriptSdkOpenApiSchema(requestBody.schema);
  return requestBody.required ? rendered : `${rendered} | undefined`;
}

function renderSuccessResponse(
  successResponse: ReturnType<
    typeof extractTypescriptSdkOpenApiTypePlan
  >[number]["successResponse"],
): string {
  return successResponse.kind === "json"
    ? renderTypescriptSdkOpenApiSchema(successResponse.schema)
    : "unknown";
}

export function renderTypescriptSdkOpenApiTypes(
  document: OpenApiDocument,
  manifest: readonly SdkOperationManifestEntry[],
): string {
  const plan = extractTypescriptSdkOpenApiTypePlan(document, manifest);
  const schemas = document.components?.schemas;
  if (!schemas) {
    throw new Error("OpenAPI component schemas must be an object");
  }
  const componentNames = [
    ...new Set(plan.flatMap((entry) => entry.componentSchemaNames)),
  ].sort(compareText);

  const renderedSchemas = componentNames
    .map((name) => {
      const schema = schemas[name];
      if (!schema) {
        throw new Error(`OpenAPI component schema ${name} is missing`);
      }
      return `  ${JSON.stringify(name)}: ${renderTypescriptSdkOpenApiSchema(schema)};`;
    })
    .join("\n");

  const renderedOperations = plan
    .map(
      (entry) => `  ${JSON.stringify(entry.operationId)}: {
    method: ${JSON.stringify(entry.method)};
    path: ${JSON.stringify(entry.path)};
    pathParameters: ${renderTypescriptSdkOpenApiSchema(parameterObject(entry.parameters, "path"))};
    queryParameters: ${renderTypescriptSdkOpenApiSchema(parameterObject(entry.parameters, "query"))};
    requestBody: ${renderRequestBody(entry.requestBody)};
    response: ${renderSuccessResponse(entry.successResponse)};
  };`,
    )
    .join("\n");

  return `// This file is generated from src/lib/openapi-contract.server.ts.\n// Run \`pnpm sdk:typescript:generate\` to update it.\n\nexport type OpenApiSchemas = {\n${renderedSchemas}\n};\n\nexport type OpenApiOperations = {\n${renderedOperations}\n};\n\nexport type OpenApiOperationId = keyof OpenApiOperations;\n`;
}

import type { SdkOperationManifestEntry } from "#/lib/typescript-sdk-openapi-operation-manifest";

export type OpenApiSchema = Readonly<Record<string, unknown>>;

export type SdkOpenApiParameterPlan = {
  in: "path" | "query";
  name: string;
  required: boolean;
  schema: OpenApiSchema;
};

export type SdkOpenApiRequestBodyPlan =
  | { kind: "none" }
  | { kind: "non-json"; mediaTypes: string[]; required: boolean }
  | { kind: "json"; required: boolean; schema: OpenApiSchema };

export type SdkOpenApiSuccessResponsePlan =
  | { kind: "non-json"; mediaTypes: string[]; statusCode: string }
  | { kind: "json"; schema: OpenApiSchema; statusCode: string };

export type TypescriptSdkOpenApiTypePlanEntry = {
  componentSchemaNames: string[];
  method: SdkOperationManifestEntry["method"];
  operationId: string;
  parameters: SdkOpenApiParameterPlan[];
  path: string;
  requestBody: SdkOpenApiRequestBodyPlan;
  successResponse: SdkOpenApiSuccessResponsePlan;
};

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function requireRecord(value: unknown, label: string): UnknownRecord {
  if (!isRecord(value)) {
    throw new Error(`${label} must be an object`);
  }
  return value;
}

function requireSchema(value: unknown, label: string): OpenApiSchema {
  const schema = requireRecord(value, label);
  if (Object.keys(schema).length === 0) {
    throw new Error(`${label} must not be empty`);
  }
  return schema;
}

function jsonMediaTypes(content: UnknownRecord): string[] {
  return Object.keys(content)
    .filter((mediaType) => {
      const normalized = mediaType.split(";", 1)[0]?.trim().toLowerCase();
      return normalized === "application/json" || normalized?.endsWith("+json");
    })
    .sort(compareText);
}

function readContentSchema(
  contentValue: unknown,
  label: string,
):
  | { kind: "non-json"; mediaTypes: string[] }
  | { kind: "json"; schema: OpenApiSchema } {
  const content = requireRecord(contentValue, `${label} content`);
  const mediaTypes = Object.keys(content).sort(compareText);
  const jsonTypes = jsonMediaTypes(content);
  if (jsonTypes.length > 1) {
    throw new Error(`${label} declares multiple JSON media types`);
  }
  if (jsonTypes.length === 0) {
    return { kind: "non-json", mediaTypes };
  }

  const mediaType = requireRecord(
    content[jsonTypes[0]!],
    `${label} ${jsonTypes[0]}`,
  );
  return {
    kind: "json",
    schema: requireSchema(mediaType.schema, `${label} JSON schema`),
  };
}

function readRequestBody(
  operation: UnknownRecord,
  label: string,
): SdkOpenApiRequestBodyPlan {
  if (operation.requestBody === undefined) {
    return { kind: "none" };
  }
  const requestBody = requireRecord(
    operation.requestBody,
    `${label} requestBody`,
  );
  if ("$ref" in requestBody) {
    throw new Error(`${label} requestBody references are not supported`);
  }
  const required = requestBody.required === true;
  const contentPlan = readContentSchema(
    requestBody.content,
    `${label} requestBody`,
  );
  return { ...contentPlan, required };
}

function readSuccessResponse(
  operation: UnknownRecord,
  label: string,
): SdkOpenApiSuccessResponsePlan {
  const responses = requireRecord(operation.responses, `${label} responses`);
  const successCodes = Object.keys(responses)
    .filter((statusCode) => /^2\d\d$/.test(statusCode))
    .sort(compareText);
  if (successCodes.length === 0) {
    throw new Error(`${label} must declare a successful response`);
  }
  if (successCodes.length > 1) {
    throw new Error(`${label} declares multiple successful responses`);
  }

  const statusCode = successCodes[0]!;
  const response = requireRecord(
    responses[statusCode],
    `${label} response ${statusCode}`,
  );
  if ("$ref" in response) {
    throw new Error(
      `${label} response ${statusCode} references are not supported`,
    );
  }
  if (response.content === undefined) {
    return { kind: "non-json", mediaTypes: [], statusCode };
  }
  return {
    ...readContentSchema(response.content, `${label} response ${statusCode}`),
    statusCode,
  };
}

function readParameters(
  pathItem: UnknownRecord,
  operation: UnknownRecord,
  label: string,
): SdkOpenApiParameterPlan[] {
  const values = [pathItem.parameters, operation.parameters].flatMap(
    (parameters, index) => {
      if (parameters === undefined) return [];
      if (!Array.isArray(parameters)) {
        throw new Error(
          `${label} ${index === 0 ? "path" : "operation"} parameters must be an array`,
        );
      }
      return parameters;
    },
  );
  const seen = new Set<string>();

  return values
    .flatMap((value, index): SdkOpenApiParameterPlan[] => {
      const parameter = requireRecord(value, `${label} parameter ${index}`);
      if ("$ref" in parameter) {
        throw new Error(`${label} parameter references are not supported`);
      }
      if (parameter.in !== "path" && parameter.in !== "query") return [];
      if (typeof parameter.name !== "string" || parameter.name.length === 0) {
        throw new Error(`${label} parameter ${index} must declare a name`);
      }
      if (parameter.in === "path" && parameter.required !== true) {
        throw new Error(
          `${label} path parameter ${parameter.name} must be required`,
        );
      }
      const key = `${parameter.in}:${parameter.name}`;
      if (seen.has(key)) {
        throw new Error(`${label} declares duplicate parameter ${key}`);
      }
      seen.add(key);
      return [
        {
          in: parameter.in,
          name: parameter.name,
          required: parameter.required === true,
          schema: requireSchema(
            parameter.schema,
            `${label} parameter ${parameter.name} schema`,
          ),
        },
      ];
    })
    .sort(
      (left, right) =>
        compareText(left.in, right.in) || compareText(left.name, right.name),
    );
}

function decodePointerSegment(segment: string, label: string): string {
  if (/~(?:[^01]|$)/.test(segment)) {
    throw new Error(`${label} contains an invalid JSON pointer escape`);
  }
  return segment.replaceAll("~1", "/").replaceAll("~0", "~");
}

function collectComponentSchemaNames(
  document: UnknownRecord,
  roots: readonly OpenApiSchema[],
  label: string,
): string[] {
  const components = requireRecord(document.components, "OpenAPI components");
  const schemas = requireRecord(
    components.schemas,
    "OpenAPI component schemas",
  );
  const names = new Set<string>();
  const visitedReferences = new Set<string>();
  const visitedObjects = new Set<object>();

  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (!isRecord(value) || visitedObjects.has(value)) return;
    visitedObjects.add(value);

    if ("$ref" in value) {
      if (typeof value.$ref !== "string") {
        throw new Error(`${label} contains a non-string schema reference`);
      }
      const prefix = "#/components/schemas/";
      if (!value.$ref.startsWith(prefix)) {
        throw new Error(
          `${label} contains unsupported schema reference ${value.$ref}`,
        );
      }
      const encodedSegments = value.$ref.slice(prefix.length).split("/");
      const segments = encodedSegments.map((segment) =>
        decodePointerSegment(segment, value.$ref as string),
      );
      const componentName = segments[0];
      if (!componentName) {
        throw new Error(
          `${label} contains an invalid schema reference ${value.$ref}`,
        );
      }
      names.add(componentName);
      if (!visitedReferences.has(value.$ref)) {
        let target: unknown = schemas[componentName];
        if (target === undefined) {
          throw new Error(
            `${label} references missing component schema ${componentName}`,
          );
        }
        for (const segment of segments.slice(1)) {
          target = requireRecord(
            target,
            `${label} schema reference ${value.$ref}`,
          )[segment];
          if (target === undefined) {
            throw new Error(
              `${label} cannot resolve schema reference ${value.$ref}`,
            );
          }
        }
        visitedReferences.add(value.$ref);
        visit(target);
      }
    }

    for (const key of Object.keys(value).sort(compareText)) {
      if (key !== "$ref") visit(value[key]);
    }
  };

  for (const root of roots) visit(root);
  return [...names].sort(compareText);
}

export function extractTypescriptSdkOpenApiTypePlan(
  documentValue: unknown,
  manifest: readonly SdkOperationManifestEntry[],
): TypescriptSdkOpenApiTypePlanEntry[] {
  const document = requireRecord(documentValue, "OpenAPI document");
  const paths = requireRecord(document.paths, "OpenAPI paths");
  const seenOperationIds = new Set<string>();

  return manifest
    .map((entry) => {
      if (seenOperationIds.has(entry.operationId)) {
        throw new Error(
          `SDK manifest contains duplicate operationId ${entry.operationId}`,
        );
      }
      seenOperationIds.add(entry.operationId);
      const pathItem = requireRecord(
        paths[entry.path],
        `${entry.method} ${entry.path} path item`,
      );
      const operation = requireRecord(
        pathItem[entry.method.toLowerCase()],
        `${entry.method} ${entry.path} operation`,
      );
      const label = `${entry.method} ${entry.path}`;
      if (operation.operationId !== entry.operationId) {
        throw new Error(
          `${label} operationId does not match SDK manifest entry ${entry.operationId}`,
        );
      }

      const parameters = readParameters(pathItem, operation, label);
      const requestBody = readRequestBody(operation, label);
      const successResponse = readSuccessResponse(operation, label);
      const schemaRoots = parameters.map(({ schema }) => schema);
      if (requestBody.kind === "json") schemaRoots.push(requestBody.schema);
      if (successResponse.kind === "json")
        schemaRoots.push(successResponse.schema);

      return {
        componentSchemaNames: collectComponentSchemaNames(
          document,
          schemaRoots,
          label,
        ),
        method: entry.method,
        operationId: entry.operationId,
        parameters,
        path: entry.path,
        requestBody,
        successResponse,
      };
    })
    .sort((left, right) => compareText(left.operationId, right.operationId));
}

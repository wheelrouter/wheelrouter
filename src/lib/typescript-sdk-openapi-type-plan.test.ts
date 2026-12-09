import { describe, expect, it } from "vitest";

import { createOpenApiDocument } from "#/lib/openapi-contract.server";
import { extractTypescriptSdkOperationManifest } from "#/lib/typescript-sdk-openapi-operation-manifest";
import { extractTypescriptSdkOpenApiTypePlan } from "#/lib/typescript-sdk-openapi-type-plan";

const manifestEntry = {
  auth: "required" as const,
  method: "POST" as const,
  operationId: "createThing",
  path: "/v1/things/{id}",
};

function documentWith(
  operation: Record<string, unknown>,
): Record<string, unknown> {
  return {
    components: {
      schemas: {
        Child: { type: "string" },
        Parent: {
          properties: { child: { $ref: "#/components/schemas/Child" } },
          type: "object",
        },
      },
    },
    paths: {
      "/v1/things/{id}": {
        parameters: [
          {
            in: "path",
            name: "id",
            required: true,
            schema: { type: "string" },
          },
        ],
        post: { operationId: "createThing", ...operation },
      },
    },
  };
}

describe("TypeScript SDK OpenAPI type plan", () => {
  it("extracts stable parameter, body, response, and transitive schema plans", () => {
    const document = documentWith({
      parameters: [
        { in: "header", name: "ignored", schema: { type: "string" } },
        { in: "query", name: "z", schema: { type: "integer" } },
        {
          in: "query",
          name: "a",
          required: true,
          schema: { $ref: "#/components/schemas/Child" },
        },
      ],
      requestBody: {
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/Parent" },
          },
        },
        required: true,
      },
      responses: {
        "201": {
          content: {
            "application/json": {
              schema: {
                properties: {
                  result: { $ref: "#/components/schemas/Parent" },
                },
                type: "object",
              },
            },
          },
        },
      },
    });

    expect(
      extractTypescriptSdkOpenApiTypePlan(document, [manifestEntry]),
    ).toEqual([
      {
        componentSchemaNames: ["Child", "Parent"],
        method: "POST",
        operationId: "createThing",
        parameters: [
          {
            in: "path",
            name: "id",
            required: true,
            schema: { type: "string" },
          },
          {
            in: "query",
            name: "a",
            required: true,
            schema: { $ref: "#/components/schemas/Child" },
          },
          {
            in: "query",
            name: "z",
            required: false,
            schema: { type: "integer" },
          },
        ],
        path: "/v1/things/{id}",
        requestBody: {
          kind: "json",
          required: true,
          schema: { $ref: "#/components/schemas/Parent" },
        },
        successResponse: {
          kind: "json",
          schema: {
            properties: {
              result: { $ref: "#/components/schemas/Parent" },
            },
            type: "object",
          },
          statusCode: "201",
        },
      },
    ]);
  });

  it("distinguishes absent bodies and non-JSON success responses", () => {
    const document = documentWith({
      responses: {
        "204": { content: { "text/plain": { schema: { type: "string" } } } },
      },
    });

    expect(
      extractTypescriptSdkOpenApiTypePlan(document, [manifestEntry])[0],
    ).toMatchObject({
      requestBody: { kind: "none" },
      successResponse: {
        kind: "non-json",
        mediaTypes: ["text/plain"],
        statusCode: "204",
      },
    });
  });

  it("distinguishes a non-JSON request body", () => {
    const document = documentWith({
      requestBody: {
        content: { "text/plain": { schema: { type: "string" } } },
      },
      responses: { "204": { description: "No content" } },
    });

    expect(
      extractTypescriptSdkOpenApiTypePlan(document, [manifestEntry])[0],
    ).toMatchObject({
      requestBody: {
        kind: "non-json",
        mediaTypes: ["text/plain"],
        required: false,
      },
      successResponse: { kind: "non-json", mediaTypes: [], statusCode: "204" },
    });
  });

  it("sorts operations independently of manifest input ordering", () => {
    const getEntry = {
      ...manifestEntry,
      method: "GET" as const,
      operationId: "alpha",
    };
    const document = documentWith({
      responses: {
        "200": {
          content: { "application/json": { schema: { type: "object" } } },
        },
      },
    });
    const pathItem = (
      document.paths as Record<string, Record<string, unknown>>
    )[manifestEntry.path]!;
    pathItem.get = {
      ...(pathItem.post as Record<string, unknown>),
      operationId: "alpha",
    };

    expect(
      extractTypescriptSdkOpenApiTypePlan(document, [
        manifestEntry,
        getEntry,
      ]).map(({ operationId }) => operationId),
    ).toEqual(["alpha", "createThing"]);
  });

  it.each([
    ["missing operation", {}, "operation must be an object"],
    [
      "operationId mismatch",
      { operationId: "differentOperation", responses: { "200": {} } },
      "operationId does not match SDK manifest",
    ],
    [
      "missing success response",
      { operationId: "createThing", responses: { "400": {} } },
      "must declare a successful response",
    ],
    [
      "ambiguous success responses",
      { operationId: "createThing", responses: { "200": {}, "201": {} } },
      "declares multiple successful responses",
    ],
    [
      "ambiguous JSON request media types",
      {
        operationId: "createThing",
        requestBody: {
          content: {
            "application/json": { schema: { type: "object" } },
            "application/problem+json": { schema: { type: "object" } },
          },
        },
        responses: { "200": {} },
      },
      "declares multiple JSON media types",
    ],
  ])("rejects %s", (_name, operation, message) => {
    const document = documentWith(operation);
    if (_name === "missing operation") {
      delete (document.paths as Record<string, Record<string, unknown>>)[
        manifestEntry.path
      ]!.post;
    }
    expect(() =>
      extractTypescriptSdkOpenApiTypePlan(document, [manifestEntry]),
    ).toThrow(message);
  });

  it("rejects duplicate parameters and missing component schemas", () => {
    const duplicate = documentWith({
      parameters: [
        { in: "path", name: "id", required: true, schema: { type: "string" } },
      ],
      responses: { "200": {} },
    });
    expect(() =>
      extractTypescriptSdkOpenApiTypePlan(duplicate, [manifestEntry]),
    ).toThrow("declares duplicate parameter path:id");

    const missing = documentWith({
      responses: {
        "200": {
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/Missing" },
            },
          },
        },
      },
    });
    expect(() =>
      extractTypescriptSdkOpenApiTypePlan(missing, [manifestEntry]),
    ).toThrow("references missing component schema Missing");
  });

  it("extracts all 19 current SDK operations from the real contract", () => {
    const document = createOpenApiDocument("http://localhost:3000");
    const manifest = extractTypescriptSdkOperationManifest(document);
    const plan = extractTypescriptSdkOpenApiTypePlan(document, manifest);

    expect(plan).toHaveLength(19);
    expect(plan.map(({ operationId }) => operationId)).toEqual(
      [...manifest].map(({ operationId }) => operationId).sort(),
    );
    expect(
      plan.every(({ successResponse }) => successResponse.kind === "json"),
    ).toBe(true);
    expect(
      plan.filter(({ requestBody }) => requestBody.kind === "json"),
    ).toHaveLength(6);
  });
});

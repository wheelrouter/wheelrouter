import { describe, expect, it } from "vitest";

import { renderTypescriptSdkOpenApiSchema } from "#/lib/typescript-sdk-openapi-schema-renderer";

describe("TypeScript SDK OpenAPI schema renderer", () => {
  it("renders primitives, null, nullable, and OpenAPI 3.1 type arrays", () => {
    expect(renderTypescriptSdkOpenApiSchema({ type: "string" })).toBe("string");
    expect(renderTypescriptSdkOpenApiSchema({ type: "integer" })).toBe(
      "number",
    );
    expect(renderTypescriptSdkOpenApiSchema({ type: "null" })).toBe("null");
    expect(
      renderTypescriptSdkOpenApiSchema({ type: "boolean", nullable: true }),
    ).toBe("boolean | null");
    expect(renderTypescriptSdkOpenApiSchema({ type: ["null", "number"] })).toBe(
      "number | null",
    );
    expect(
      renderTypescriptSdkOpenApiSchema({ type: ["string", "number"] }),
    ).toBe("string | number");
  });

  it("renders scalar enums and const values without any", () => {
    expect(
      renderTypescriptSdkOpenApiSchema({ enum: ["ready", 2, false, null] }),
    ).toBe('"ready" | 2 | false | null');
    expect(renderTypescriptSdkOpenApiSchema({ const: 'a"b' })).toBe('"a\\\"b"');
  });

  it("renders local component references with safe indexed access", () => {
    expect(
      renderTypescriptSdkOpenApiSchema({
        $ref: "#/components/schemas/a%20schema~1revision",
      }),
    ).toBe('OpenApiSchemas["a schema/revision"]');
  });

  it("sorts object properties and safely quotes property names", () => {
    expect(
      renderTypescriptSdkOpenApiSchema({
        type: "object",
        required: ["normal", "x-value"],
        additionalProperties: false,
        properties: {
          "x-value": { type: "number" },
          normal: { type: "string" },
          "with space": { type: "boolean" },
        },
      }),
    ).toBe('{ normal: string; "with space"?: boolean; "x-value": number }');
  });

  it("renders arrays and parentheses union item types", () => {
    expect(
      renderTypescriptSdkOpenApiSchema({
        type: "array",
        items: { anyOf: [{ type: "string" }, { type: "number" }] },
      }),
    ).toBe("(string | number)[]");
  });

  it("renders additionalProperties and unconstrained schemas as unknown", () => {
    expect(renderTypescriptSdkOpenApiSchema({})).toBe("unknown");
    expect(
      renderTypescriptSdkOpenApiSchema({
        type: "object",
        additionalProperties: { type: ["string", "number"] },
      }),
    ).toBe("Record<string, string | number>");
    expect(
      renderTypescriptSdkOpenApiSchema({
        type: "object",
        additionalProperties: false,
      }),
    ).toBe("Record<string, never>");
  });

  it("renders oneOf and anyOf as unions and allOf as intersections", () => {
    expect(
      renderTypescriptSdkOpenApiSchema({
        oneOf: [
          { $ref: "#/components/schemas/Cat" },
          { $ref: "#/components/schemas/Dog" },
        ],
      }),
    ).toBe('OpenApiSchemas["Cat"] | OpenApiSchemas["Dog"]');
    expect(
      renderTypescriptSdkOpenApiSchema({
        allOf: [
          { anyOf: [{ type: "string" }, { type: "number" }] },
          { $ref: "#/components/schemas/Tagged" },
        ],
      }),
    ).toBe('(string | number) & OpenApiSchemas["Tagged"]');
  });

  it("accepts non-type-affecting OpenAPI annotations and constraints", () => {
    expect(
      renderTypescriptSdkOpenApiSchema({
        type: "string",
        description: "identifier",
        format: "uuid",
        minLength: 1,
        maxLength: 64,
        "x-sdk-note": "stable",
      }),
    ).toBe("string");
  });

  it.each([
    [{ type: [] }, "type array must not be empty"],
    [{ type: ["string", "string"] }, 'type "string" is duplicated'],
    [{ type: ["string", "date"] }, 'unsupported type "date"'],
    [{ type: "array" }, "array schemas must declare items"],
    [{ enum: [] }, "expected a non-empty array"],
    [{ enum: [{ value: true }] }, "must be JSON scalar literals"],
    [{ oneOf: [] }, "expected a non-empty schema array"],
    [
      { oneOf: [{ type: "string" }], anyOf: [{ type: "number" }] },
      "only one composition",
    ],
    [{ $ref: "https://example.com/schema" }, "only local"],
    [{ $ref: "#/components/schemas/bad~2name" }, "invalid escaping"],
    [{ not: { type: "string" } }, 'unsupported keyword "not"'],
  ])(
    "fails closed for malformed or unsupported schema %#",
    (schema, message) => {
      expect(() => renderTypescriptSdkOpenApiSchema(schema)).toThrow(message);
    },
  );

  it("renders required-only object refinements for allOf composition", () => {
    expect(
      renderTypescriptSdkOpenApiSchema({
        allOf: [
          { $ref: "#/components/schemas/Base" },
          { type: "object", required: ["discriminator"] },
        ],
      }),
    ).toBe('OpenApiSchemas["Base"] & { discriminator: unknown }');
  });

  it("rejects accessor-backed and hostile Schema Objects without invoking getters", () => {
    let reads = 0;
    const accessor = Object.defineProperty({}, "type", {
      enumerable: true,
      get() {
        reads += 1;
        return "string";
      },
    });
    expect(() => renderTypescriptSdkOpenApiSchema(accessor)).toThrow(
      'keyword "type" must be data',
    );
    expect(reads).toBe(0);

    expect(() =>
      renderTypescriptSdkOpenApiSchema(Object.create({ type: "string" })),
    ).toThrow("expected a plain Schema Object");

    expect(() =>
      renderTypescriptSdkOpenApiSchema({
        [Symbol("type")]: "string",
      }),
    ).toThrow("symbol keys are not supported");
  });

  it("is deterministic across object property insertion order", () => {
    const left = {
      type: "object",
      properties: { zebra: { type: "string" }, alpha: { type: "number" } },
    };
    const right = {
      properties: { alpha: { type: "number" }, zebra: { type: "string" } },
      type: "object",
    };
    expect(renderTypescriptSdkOpenApiSchema(left)).toBe(
      renderTypescriptSdkOpenApiSchema(right),
    );
  });
});

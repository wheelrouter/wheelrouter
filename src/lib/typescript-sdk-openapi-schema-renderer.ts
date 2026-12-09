type RenderedType = {
  precedence: 1 | 2 | 3;
  text: string;
};

type SchemaRecord = Record<string, unknown>;

const annotationKeywords = new Set([
  "$anchor",
  "$comment",
  "$id",
  "$schema",
  "contentEncoding",
  "contentMediaType",
  "default",
  "deprecated",
  "description",
  "discriminator",
  "example",
  "examples",
  "externalDocs",
  "format",
  "readOnly",
  "title",
  "writeOnly",
  "xml",
]);

const validationKeywords = new Set([
  "exclusiveMaximum",
  "exclusiveMinimum",
  "maxItems",
  "maxLength",
  "maxProperties",
  "maximum",
  "minItems",
  "minLength",
  "minProperties",
  "minimum",
  "multipleOf",
  "pattern",
  "uniqueItems",
]);

const structuralKeywords = new Set([
  "$ref",
  "additionalProperties",
  "allOf",
  "anyOf",
  "const",
  "enum",
  "items",
  "nullable",
  "oneOf",
  "properties",
  "required",
  "type",
]);

const supportedTypes = [
  "string",
  "number",
  "integer",
  "boolean",
  "object",
  "array",
  "null",
] as const;

type SupportedType = (typeof supportedTypes)[number];

const identifierPattern = /^[$A-Z_a-z][$\w]*$/;
const referencePrefix = "#/components/schemas/";

function schemaError(path: string, message: string): never {
  throw new Error(`Unsupported OpenAPI schema at ${path}: ${message}`);
}

function readDataProperties(value: unknown, path: string): SchemaRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return schemaError(path, "expected a Schema Object");
  }

  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    return schemaError(path, "expected a plain Schema Object");
  }

  const result: SchemaRecord = Object.create(null) as SchemaRecord;
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string") {
      return schemaError(path, "symbol keys are not supported");
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor?.enumerable || !("value" in descriptor)) {
      return schemaError(path, `keyword ${JSON.stringify(key)} must be data`);
    }
    result[key] = descriptor.value;
  }
  return result;
}

function validateKeywords(schema: SchemaRecord, path: string): void {
  for (const key of Object.keys(schema)) {
    if (
      !structuralKeywords.has(key) &&
      !annotationKeywords.has(key) &&
      !validationKeywords.has(key) &&
      !key.startsWith("x-")
    ) {
      schemaError(path, `unsupported keyword ${JSON.stringify(key)}`);
    }
  }
}

function literal(value: unknown, path: string): string {
  if (value === null || typeof value === "boolean") {
    return String(value);
  }
  if (typeof value === "string") {
    return JSON.stringify(value);
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return Object.is(value, -0) ? "-0" : String(value);
  }
  return schemaError(
    path,
    "enum and const values must be JSON scalar literals",
  );
}

function union(types: readonly RenderedType[]): RenderedType {
  const unique = [...new Map(types.map((type) => [type.text, type])).values()];
  if (unique.some((type) => type.text === "unknown")) {
    return { precedence: 3, text: "unknown" };
  }
  if (unique.length === 1) {
    return unique[0];
  }
  return {
    precedence: 1,
    text: unique.map((type) => type.text).join(" | "),
  };
}

function intersection(types: readonly RenderedType[]): RenderedType {
  const unique = [
    ...new Map(
      types
        .filter((type) => type.text !== "unknown")
        .map((type) => [type.text, type]),
    ).values(),
  ];
  if (unique.length === 0) {
    return { precedence: 3, text: "unknown" };
  }
  if (unique.length === 1) {
    return unique[0];
  }
  return {
    precedence: 2,
    text: unique
      .map((type) => (type.precedence < 2 ? `(${type.text})` : type.text))
      .join(" & "),
  };
}

function renderReference(reference: unknown, path: string): RenderedType {
  if (typeof reference !== "string" || !reference.startsWith(referencePrefix)) {
    return schemaError(
      path,
      "only local #/components/schemas references are supported",
    );
  }
  const encodedName = reference.slice(referencePrefix.length);
  if (encodedName.length === 0 || encodedName.includes("/")) {
    return schemaError(path, "component schema reference must name one schema");
  }
  if (/~(?:[^01]|$)/.test(encodedName)) {
    return schemaError(path, "component schema reference has invalid escaping");
  }

  let name: string;
  try {
    name = decodeURIComponent(encodedName)
      .replaceAll("~1", "/")
      .replaceAll("~0", "~");
  } catch {
    return schemaError(path, "component schema reference has invalid escaping");
  }
  if (name.length === 0) {
    return schemaError(path, "component schema reference must name one schema");
  }
  return { precedence: 3, text: `OpenApiSchemas[${JSON.stringify(name)}]` };
}

function readTypeNames(
  value: unknown,
  path: string,
): SupportedType[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  const values = Array.isArray(value) ? value : [value];
  if (values.length === 0) {
    return schemaError(path, "type array must not be empty");
  }

  const names: SupportedType[] = [];
  for (const entry of values) {
    if (
      typeof entry !== "string" ||
      !(supportedTypes as readonly string[]).includes(entry)
    ) {
      return schemaError(path, `unsupported type ${JSON.stringify(entry)}`);
    }
    const name = entry as SupportedType;
    if (names.includes(name)) {
      return schemaError(path, `type ${JSON.stringify(name)} is duplicated`);
    }
    names.push(name);
  }
  return supportedTypes.filter((name) => names.includes(name));
}

function readSchemaArray(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value) || value.length === 0) {
    return schemaError(path, "expected a non-empty schema array");
  }
  return value;
}

function renderPropertyName(name: string): string {
  return identifierPattern.test(name) ? name : JSON.stringify(name);
}

function renderObject(schema: SchemaRecord, path: string): RenderedType {
  const propertiesValue = schema.properties;
  const properties =
    propertiesValue === undefined
      ? (Object.create(null) as SchemaRecord)
      : readDataProperties(propertiesValue, `${path}.properties`);

  let required = new Set<string>();
  if (schema.required !== undefined) {
    if (!Array.isArray(schema.required)) {
      return schemaError(
        `${path}.required`,
        "expected an array of property names",
      );
    }
    required = new Set<string>();
    for (const name of schema.required) {
      if (typeof name !== "string" || name.length === 0) {
        return schemaError(
          `${path}.required`,
          "property names must be non-empty strings",
        );
      }
      if (required.has(name)) {
        return schemaError(
          `${path}.required`,
          `duplicate property ${JSON.stringify(name)}`,
        );
      }
      required.add(name);
    }
  }

  const renderedProperties = [
    ...new Set([...Object.keys(properties), ...required]),
  ]
    .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))
    .map((name) => {
      const rendered = Object.hasOwn(properties, name)
        ? renderSchema(
            properties[name],
            `${path}.properties[${JSON.stringify(name)}]`,
          )
        : { precedence: 3 as const, text: "unknown" };
      return `${renderPropertyName(name)}${required.has(name) ? "" : "?"}: ${rendered.text}`;
    });

  const additional = schema.additionalProperties;
  if (renderedProperties.length === 0) {
    if (additional === false) {
      return { precedence: 3, text: "Record<string, never>" };
    }
    if (additional === undefined || additional === true) {
      return { precedence: 3, text: "Record<string, unknown>" };
    }
    const valueType = renderSchema(additional, `${path}.additionalProperties`);
    return { precedence: 3, text: `Record<string, ${valueType.text}>` };
  }

  if (additional === true) {
    renderedProperties.push("[key: string]: unknown");
  } else if (additional !== undefined && additional !== false) {
    const valueType = renderSchema(additional, `${path}.additionalProperties`);
    renderedProperties.push(`[key: string]: ${valueType.text} | unknown`);
  } else if (additional !== undefined && typeof additional !== "boolean") {
    return schemaError(
      `${path}.additionalProperties`,
      "expected a boolean or Schema Object",
    );
  }

  return { precedence: 3, text: `{ ${renderedProperties.join("; ")} }` };
}

function renderTypedSchema(
  typeName: SupportedType,
  schema: SchemaRecord,
  path: string,
): RenderedType {
  switch (typeName) {
    case "string":
      return { precedence: 3, text: "string" };
    case "number":
    case "integer":
      return { precedence: 3, text: "number" };
    case "boolean":
      return { precedence: 3, text: "boolean" };
    case "null":
      return { precedence: 3, text: "null" };
    case "array": {
      if (schema.items === undefined) {
        return schemaError(`${path}.items`, "array schemas must declare items");
      }
      const item = renderSchema(schema.items, `${path}.items`);
      return {
        precedence: 3,
        text: `${item.precedence < 3 ? `(${item.text})` : item.text}[]`,
      };
    }
    case "object":
      return renderObject(schema, path);
  }
}

function renderSchema(value: unknown, path: string): RenderedType {
  const schema = readDataProperties(value, path);
  validateKeywords(schema, path);

  const compositionKeys = ["oneOf", "anyOf", "allOf"].filter(
    (key) => schema[key] !== undefined,
  );
  if (compositionKeys.length > 1) {
    return schemaError(
      path,
      "only one composition keyword may be used at a time",
    );
  }

  let rendered: RenderedType;
  if (schema.$ref !== undefined) {
    const conflicting = [
      "type",
      "properties",
      "required",
      "additionalProperties",
      "items",
      "enum",
      "const",
      "oneOf",
      "anyOf",
      "allOf",
    ].find((key) => schema[key] !== undefined);
    if (conflicting) {
      return schemaError(path, `$ref cannot be combined with ${conflicting}`);
    }
    rendered = renderReference(schema.$ref, `${path}.$ref`);
  } else if (compositionKeys.length === 1) {
    const key = compositionKeys[0] as "oneOf" | "anyOf" | "allOf";
    const conflicting = [
      "type",
      "properties",
      "required",
      "additionalProperties",
      "items",
      "enum",
      "const",
    ].find((candidate) => schema[candidate] !== undefined);
    if (conflicting) {
      return schemaError(path, `${key} cannot be combined with ${conflicting}`);
    }
    const members = readSchemaArray(schema[key], `${path}.${key}`).map(
      (member, index) => renderSchema(member, `${path}.${key}[${index}]`),
    );
    rendered = key === "allOf" ? intersection(members) : union(members);
  } else if (schema.const !== undefined || Object.hasOwn(schema, "const")) {
    if (schema.enum !== undefined) {
      return schemaError(path, "const cannot be combined with enum");
    }
    rendered = { precedence: 3, text: literal(schema.const, `${path}.const`) };
  } else if (schema.enum !== undefined) {
    if (!Array.isArray(schema.enum) || schema.enum.length === 0) {
      return schemaError(`${path}.enum`, "expected a non-empty array");
    }
    const literals = schema.enum.map((entry, index) => ({
      precedence: 3 as const,
      text: literal(entry, `${path}.enum[${index}]`),
    }));
    if (new Set(literals.map((entry) => entry.text)).size !== literals.length) {
      return schemaError(`${path}.enum`, "values must be unique");
    }
    rendered = union(literals);
  } else {
    const typeNames = readTypeNames(schema.type, `${path}.type`);
    if (typeNames === undefined) {
      const impliesObject =
        schema.properties !== undefined ||
        schema.required !== undefined ||
        schema.additionalProperties !== undefined;
      const impliesArray = schema.items !== undefined;
      if (impliesObject && impliesArray) {
        return schemaError(
          path,
          "schema cannot imply both object and array types",
        );
      }
      rendered = impliesObject
        ? renderObject(schema, path)
        : impliesArray
          ? renderTypedSchema("array", schema, path)
          : { precedence: 3, text: "unknown" };
    } else {
      rendered = union(
        typeNames.map((typeName) => renderTypedSchema(typeName, schema, path)),
      );
    }
  }

  if (schema.nullable !== undefined && typeof schema.nullable !== "boolean") {
    return schemaError(`${path}.nullable`, "expected a boolean");
  }
  if (schema.nullable === true) {
    rendered = union([rendered, { precedence: 3, text: "null" }]);
  }
  return rendered;
}

/** Renders an OpenAPI Schema Object as a deterministic TypeScript type expression. */
export function renderTypescriptSdkOpenApiSchema(schema: unknown): string {
  return renderSchema(schema, "$schema").text;
}

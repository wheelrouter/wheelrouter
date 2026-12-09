import { containsSourceFragment } from './lib/source-contract'
import { existsSync, readFileSync } from "node:fs";
import { createOpenApiDocument } from "../src/lib/openapi-contract.server";

const failures: Array<string> = [];

const openapi = read("src/lib/openapi-contract.server.ts");
const test = read("src/lib/openapi-contract.server.test.ts");
const document = createOpenApiDocument("http://localhost:3000") as {
  components: {
    schemas: {
      ProviderPreferences?: {
        additionalProperties?: boolean;
        nullable?: boolean;
        properties?: Record<string, unknown>;
        type?: string | Array<string>;
      };
      ChatStreamOptions?: {
        nullable?: boolean;
        properties?: Record<string, unknown>;
        type?: string | Array<string>;
      };
      DeprecatedRoute?: {
        deprecated?: boolean;
        enum?: Array<string | null>;
        nullable?: boolean;
        type?: string | Array<string>;
        "x-speakeasy-unknown-values"?: string;
      };
      ImageConfig?: {
        additionalProperties?: {
          anyOf?: Array<{
            format?: string;
            items?: Record<string, unknown>;
            type?: string;
          }>;
        };
        type?: string | Array<string>;
      };
      TraceConfig?: {
        additionalProperties?: Record<string, unknown>;
        properties?: Record<string, unknown>;
        type?: string | Array<string>;
      };
    };
  };
  paths: Record<string, any>;
};

requireIncludes(openapi, [
  "const chatStreamOptionsSchema = {",
  'type: "object",',
  "nullable: true,",
  'json_object: "#/components/schemas/FormatJsonObjectConfig",',
  "{ $ref: \"#/components/schemas/FormatJsonObjectConfig\" },",
  "const chatFormatJsonObjectConfigSchema = {",
  "FormatJsonObjectConfig: chatFormatJsonObjectConfigSchema,",
  "strict: {\n      type: \"boolean\",\n      nullable: true,",
  "const deprecatedRouteSchema = {",
  'type: "string",',
  'enum: ["fallback", "sort", null],',
  '"x-speakeasy-unknown-values": "allow",',
  "const traceConfigSchema = {",
  "additionalProperties: { nullable: true },",
  "const imageConfigSchema = {",
  "{ items: { nullable: true }, type: \"array\" },",
  'max_tokens: {\n      type: "integer",\n      nullable: true,',
  'max_completion_tokens: {\n      type: "integer",\n      nullable: true,',
  'temperature: {\n      type: "number",\n      nullable: true,',
  'top_p: {\n      type: "number",\n      nullable: true,',
  'frequency_penalty: {\n      type: "number",\n      nullable: true,',
  'presence_penalty: {\n      type: "number",\n      nullable: true,',
  'seed: { type: "integer", nullable: true },',
  'logit_bias: {\n      type: "object",\n      nullable: true,',
  'top_logprobs: {\n      type: "integer",\n      nullable: true,',
  "const providerPreferencesSchema = {",
  'type: "object",',
  "nullable: true,",
  "additionalProperties: false,",
]);

requireIncludes(test, [
  "document.components.schemas.ChatStreamOptions).toMatchObject",
  "#/components/schemas/FormatJsonObjectConfig",
  "document.components.schemas.DeprecatedRoute",
  "nullable: true",
  "document.components.schemas.TraceConfig.additionalProperties).toEqual({",
  "document.components.schemas.ImageConfig.additionalProperties.anyOf[2]",
  "requestSchema.properties.max_tokens).toMatchObject({",
  "requestSchema.properties.top_logprobs).toMatchObject({",
  "document.components.schemas.ProviderPreferences).toMatchObject",
]);

const requestSchema =
  document.paths["/chat/completions"]?.post?.requestBody?.content?.[
    "application/json"
  ]?.schema;

if (!requestSchema?.properties) {
  failures.push("Chat completions request schema is missing");
} else {
  const responseFormat = requestSchema.properties.response_format;
  const responseFormatRefs = responseFormat?.oneOf?.map((schema: { $ref?: string }) => schema.$ref);

  if (
    JSON.stringify(responseFormatRefs) !==
    JSON.stringify([
      "#/components/schemas/ChatFormatTextConfig",
      "#/components/schemas/FormatJsonObjectConfig",
      "#/components/schemas/ChatFormatJsonSchemaConfig",
      "#/components/schemas/ChatFormatGrammarConfig",
      "#/components/schemas/ChatFormatPythonConfig",
    ])
  ) {
    failures.push("Chat request response_format refs should use OpenRouter component names");
  }

  if (
    responseFormat?.discriminator?.mapping?.json_object !==
    "#/components/schemas/FormatJsonObjectConfig"
  ) {
    failures.push("Chat request response_format json_object mapping should use FormatJsonObjectConfig");
  }

  for (const [field, type] of [
    ["frequency_penalty", "number"],
    ["logit_bias", "object"],
    ["max_completion_tokens", "integer"],
    ["max_tokens", "integer"],
    ["presence_penalty", "number"],
    ["seed", "integer"],
    ["temperature", "number"],
    ["top_logprobs", "integer"],
    ["top_p", "number"],
  ] as const) {
    const property = requestSchema.properties[field];

    if (property?.type !== type || property?.nullable !== true) {
      failures.push(
        `Chat request ${field} should use OpenRouter nullable ${type} shape`,
      );
    }
  }
}

const strictSchema =
  (document.components.schemas as any).ChatJsonSchemaConfig?.properties?.strict;

if (strictSchema?.type !== "boolean" || strictSchema?.nullable !== true) {
  failures.push("ChatJsonSchemaConfig.strict should use OpenRouter nullable boolean shape");
}

const chatStreamOptions = document.components.schemas.ChatStreamOptions;

if (!chatStreamOptions) {
  failures.push("ChatStreamOptions component is missing");
} else {
  if (chatStreamOptions.type !== "object" || chatStreamOptions.nullable !== true) {
    failures.push("ChatStreamOptions should use OpenRouter nullable object shape");
  }

  if (!chatStreamOptions.properties?.include_usage) {
    failures.push("ChatStreamOptions is missing include_usage");
  }
}

const deprecatedRoute = document.components.schemas.DeprecatedRoute;

if (!deprecatedRoute) {
  failures.push("DeprecatedRoute component is missing");
} else {
  if (deprecatedRoute.type !== "string" || deprecatedRoute.nullable !== true) {
    failures.push("DeprecatedRoute should use OpenRouter nullable string shape");
  }

  if (deprecatedRoute.deprecated !== true) {
    failures.push("DeprecatedRoute should remain deprecated");
  }

  if (deprecatedRoute["x-speakeasy-unknown-values"] !== "allow") {
    failures.push("DeprecatedRoute should allow unknown Speakeasy values");
  }

  if (JSON.stringify(deprecatedRoute.enum) !== JSON.stringify(["fallback", "sort", null])) {
    failures.push("DeprecatedRoute enum should preserve fallback, sort, and null");
  }
}

const providerPreferences = document.components.schemas.ProviderPreferences;

const imageConfig = document.components.schemas.ImageConfig;

if (!imageConfig) {
  failures.push("ImageConfig component is missing");
} else {
  const imageConfigArrayBranch = imageConfig.additionalProperties?.anyOf?.find(
    (schema) => schema.type === "array",
  );

  if (imageConfig.type !== "object") {
    failures.push("ImageConfig should remain an object schema");
  }

  if (
    JSON.stringify(imageConfigArrayBranch?.items) !==
    JSON.stringify({ nullable: true })
  ) {
    failures.push(
      "ImageConfig array additional property items should use OpenRouter nullable placeholder",
    );
  }
}

const traceConfig = document.components.schemas.TraceConfig;

if (!traceConfig) {
  failures.push("TraceConfig component is missing");
} else {
  if (traceConfig.type !== "object") {
    failures.push("TraceConfig should remain an object schema");
  }

  if (
    JSON.stringify(traceConfig.additionalProperties) !==
    JSON.stringify({ nullable: true })
  ) {
    failures.push(
      "TraceConfig additionalProperties should use OpenRouter nullable placeholder",
    );
  }

  for (const propertyName of [
    "generation_name",
    "parent_span_id",
    "span_name",
    "trace_id",
    "trace_name",
  ]) {
    if (!traceConfig.properties?.[propertyName]) {
      failures.push(`TraceConfig is missing ${propertyName}`);
    }
  }
}

if (!providerPreferences) {
  failures.push("ProviderPreferences component is missing");
} else {
  if (
    providerPreferences.type !== "object" ||
    providerPreferences.nullable !== true
  ) {
    failures.push(
      "ProviderPreferences should use OpenRouter nullable object shape",
    );
  }

  if (providerPreferences.additionalProperties !== false) {
    failures.push("ProviderPreferences should disallow additional properties");
  }

  for (const propertyName of [
    "allow_fallbacks",
    "data_collection",
    "max_price",
    "only",
    "order",
    "sort",
    "zdr",
  ]) {
    if (!providerPreferences.properties?.[propertyName]) {
      failures.push(`ProviderPreferences is missing ${propertyName}`);
    }
  }
}

if (failures.length > 0) {
  console.error("Chat OpenAPI components contract failed:");
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log("Chat OpenAPI components contract passed.");

function read(path: string) {
  if (!existsSync(path)) {
    failures.push(`${path} is missing`);
    return "";
  }

  return readFileSync(path, "utf8");
}

function requireIncludes(contents: string, needles: Array<string>) {
  for (const needle of needles) {
    if (!containsSourceFragment(contents, needle)) {
      failures.push(`missing ${JSON.stringify(needle)}`);
    }
  }
}

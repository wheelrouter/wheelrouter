import { existsSync, readFileSync } from "node:fs";
import { createOpenApiDocument } from "../src/lib/openapi-contract.server";

const failures: Array<string> = [];

const openapi = read("src/lib/openapi-contract.server.ts");
const openapiTest = read("src/lib/openapi-contract.server.test.ts");
const document = createOpenApiDocument("http://localhost:3000") as {
  paths: Record<string, any>;
};

requireIncludes(openapi, [
  "const transcriptionRequestSchema",
  "const transcriptionMultipartRequestSchema",
  'response_format: {',
  'enum: ["json", "verbose_json"]',
  "timestamp_granularities",
  '"timestamp_granularities[]"',
  'operationId: "createAudioTranscriptions"',
]);

const transcriptionContent =
  document.paths["/audio/transcriptions"]?.post?.requestBody?.content;
const multipartSchema = transcriptionContent?.["multipart/form-data"]?.schema;

if (!transcriptionContent?.["application/json"]?.schema) {
  failures.push("Audio transcription application/json schema is missing");
}
if (
  multipartSchema?.type !== "object" ||
  !multipartSchema?.properties?.file ||
  !multipartSchema?.properties?.model
) {
  failures.push(
    "Audio transcription multipart/form-data schema should require file and model fields",
  );
}

requireIncludes(openapiTest, [
  '"/audio/transcriptions"',
  '"application/json", "multipart/form-data"',
  'response_format: {',
  'enum: ["json", "verbose_json"]',
  'timestamp_granularities: {',
  'enum: ["word", "segment"]',
  'toEqual(["file", "model"])',
]);

if (failures.length > 0) {
  console.error("Audio OpenAPI contract failed:");
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log("Audio OpenAPI contract passed.");

function read(path: string) {
  if (!existsSync(path)) {
    failures.push(`${path} is missing`);
    return "";
  }

  return readFileSync(path, "utf8");
}

function requireIncludes(contents: string, needles: Array<string>) {
  for (const needle of needles) {
    if (!contents.includes(needle)) {
      failures.push(`missing ${JSON.stringify(needle)}`);
    }
  }
}

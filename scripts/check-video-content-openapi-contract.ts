import { readFileSync } from "node:fs";

const openapiSource = readFileSync("src/lib/openapi-contract.server.ts", "utf8");
const openapiTestSource = readFileSync(
  "src/lib/openapi-contract.server.test.ts",
  "utf8",
);
const routeSource = readFileSync("src/routes/videos/$jobId/content.ts", "utf8");

const assertIncludes = (source: string, needle: string, label: string) => {
  if (!source.includes(needle)) {
    throw new Error(`Missing ${label}: ${needle}`);
  }
};

const videoContentBlock = openapiSource.match(
  /"\/videos\/\{jobId\}\/content": \{[\s\S]*?\n  "\/guardrails": \{/,
)?.[0];

if (!videoContentBlock) {
  throw new Error("Missing /videos/{jobId}/content OpenAPI path block.");
}

assertIncludes(
  videoContentBlock,
  'operationId: "listVideosContent"',
  "official video content operation id",
);
assertIncludes(
  videoContentBlock,
  'summary: "Download generated video content"',
  "official video content summary",
);
assertIncludes(videoContentBlock, 'tags: ["Video Generation"]', "video tag");
assertIncludes(
  videoContentBlock,
  'queryParam("index", "Zero-based content index."',
  "content index parameter",
);
assertIncludes(
  videoContentBlock,
  'binaryResponses("video/mp4"',
  "video/mp4 success media type",
);
assertIncludes(
  openapiTestSource,
  'document.paths["/videos/{jobId}/content"]?.get.responses["200"].content?.[\n        "video/mp4"',
  "OpenAPI unit test video/mp4 assertion",
);
assertIncludes(
  routeSource,
  'createFileRoute("/videos/$jobId/content")',
  "video content route",
);

console.log("Video content OpenAPI contract checks passed.");

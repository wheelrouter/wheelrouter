import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { format } from "prettier";

import { createOpenApiDocument } from "#/lib/openapi-contract.server";
import { extractTypescriptSdkOperationManifest } from "#/lib/typescript-sdk-openapi-operation-manifest";
import { renderTypescriptSdkOpenApiTypes } from "#/lib/typescript-sdk-openapi-type-source";

const outputUrl = new URL(
  "../packages/typescript-sdk/src/openapi.generated.ts",
  import.meta.url,
);

export async function buildTypescriptSdkOpenApiTypesSource(): Promise<string> {
  const document = createOpenApiDocument("http://localhost:3000");
  return format(
    renderTypescriptSdkOpenApiTypes(
      document,
      extractTypescriptSdkOperationManifest(document),
    ),
    { parser: "typescript" },
  );
}

async function main(): Promise<void> {
  const source = await buildTypescriptSdkOpenApiTypesSource();
  if (process.argv.includes("--check")) {
    const current = await readFile(outputUrl, "utf8").catch(() => "");
    if (current !== source) {
      throw new Error(
        "TypeScript SDK OpenAPI types are stale. Run `pnpm sdk:typescript:generate`.",
      );
    }
    console.log("TypeScript SDK OpenAPI types are current.");
    return;
  }

  await writeFile(outputUrl, source, "utf8");
  console.log(`Wrote ${fileURLToPath(outputUrl)}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}

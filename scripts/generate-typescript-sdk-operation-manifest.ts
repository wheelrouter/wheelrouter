import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { createOpenApiDocument } from "#/lib/openapi-contract.server";
import {
  extractTypescriptSdkOperationManifest,
  renderTypescriptSdkOperationManifest,
} from "#/lib/typescript-sdk-openapi-operation-manifest";

const outputUrl = new URL(
  "../packages/typescript-sdk/src/operations.generated.ts",
  import.meta.url,
);

export function buildTypescriptSdkOperationManifestSource(): string {
  const document = createOpenApiDocument("http://localhost:3000");
  return renderTypescriptSdkOperationManifest(
    extractTypescriptSdkOperationManifest(document),
  );
}

async function main(): Promise<void> {
  const source = buildTypescriptSdkOperationManifestSource();
  if (process.argv.includes("--check")) {
    const current = await readFile(outputUrl, "utf8").catch(() => "");
    if (current !== source) {
      throw new Error(
        "TypeScript SDK operation manifest is stale. Run `pnpm sdk:typescript:generate`.",
      );
    }
    console.log("TypeScript SDK operation manifest is current.");
    return;
  }

  await writeFile(outputUrl, source, "utf8");
  console.log(`Wrote ${fileURLToPath(outputUrl)}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}

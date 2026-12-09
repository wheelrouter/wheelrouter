import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const buildConfig = resolve(
  repositoryRoot,
  "packages/typescript-sdk/tsconfig.build.json",
);
const tscEntry = resolve(repositoryRoot, "node_modules/typescript/bin/tsc");
const outputDirectory = mkdtempSync(
  join(tmpdir(), "wheelrouter-typescript-sdk-build-"),
);

function requireFile(path: string, label: string): void {
  if (!existsSync(path) || !statSync(path).isFile()) {
    throw new Error(`TypeScript SDK build is missing ${label}`);
  }
}

try {
  requireFile(buildConfig, "tsconfig.build.json");
  requireFile(tscEntry, "the local TypeScript compiler");

  const compilation = spawnSync(
    process.execPath,
    [tscEntry, "-p", buildConfig, "--outDir", outputDirectory],
    {
      cwd: repositoryRoot,
      encoding: "utf8",
      env: { ...process.env, NO_COLOR: "1" },
    },
  );

  if (compilation.error) {
    throw new Error("Unable to start the local TypeScript compiler", {
      cause: compilation.error,
    });
  }
  if (compilation.status !== 0) {
    const diagnostics = [compilation.stdout, compilation.stderr]
      .filter((value) => value.trim().length > 0)
      .join("\n")
      .trim();
    throw new Error(
      `TypeScript SDK compilation failed with exit code ${String(compilation.status)}${
        diagnostics.length === 0 ? "" : `\n${diagnostics}`
      }`,
    );
  }

  const runtimeEntry = resolve(outputDirectory, "index.js");
  const declarationEntry = resolve(outputDirectory, "index.d.ts");
  requireFile(runtimeEntry, "runtime entry index.js");
  requireFile(declarationEntry, "declaration entry index.d.ts");

  const sdk: unknown = await import(
    `${pathToFileURL(runtimeEntry).href}?smoke=${Date.now()}`
  );
  if (typeof sdk !== "object" || sdk === null) {
    throw new Error("TypeScript SDK runtime entry did not export a module");
  }

  const exports = sdk as Record<string, unknown>;
  if (typeof exports.WheelRouter !== "function") {
    throw new Error("TypeScript SDK build is missing WheelRouter");
  }
  if (typeof exports.WheelRouterError !== "function") {
    throw new Error("TypeScript SDK build is missing WheelRouterError");
  }
  if (!Array.isArray(exports.sdkOperationManifest)) {
    throw new Error("TypeScript SDK build is missing sdkOperationManifest");
  }

  const WheelRouter = exports.WheelRouter as new (options: {
    apiKey: string;
    baseURL: string;
    fetch: typeof globalThis.fetch;
  }) => unknown;
  const noNetworkFetch = (async () => {
    throw new Error("Build smoke must not make network requests");
  }) as typeof globalThis.fetch;
  const client = new WheelRouter({
    apiKey: "sdk-build-smoke-key",
    baseURL: "http://127.0.0.1/v1",
    fetch: noNetworkFetch,
  });
  if (typeof client !== "object" || client === null) {
    throw new Error("TypeScript SDK client could not be instantiated");
  }

  console.log(
    JSON.stringify({
      object: "typescript_sdk_build_check",
      artifacts: ["index.js", "index.d.ts"],
      status: "passed",
    }),
  );
} finally {
  rmSync(outputDirectory, { force: true, recursive: true });
}

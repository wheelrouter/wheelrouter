import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sdkRoot = resolve(repositoryRoot, "packages/typescript-sdk");
const buildConfig = resolve(sdkRoot, "tsconfig.build.json");
const packageMetadata = resolve(sdkRoot, "package.json");
const packageReadme = resolve(sdkRoot, "README.md");
const tscEntry = resolve(repositoryRoot, "node_modules/typescript/bin/tsc");
const temporaryRoot = mkdtempSync(
  join(tmpdir(), "wheelrouter-typescript-sdk-package-"),
);
const stagedPackage = resolve(temporaryRoot, "staged-package");
const stagedDist = resolve(stagedPackage, "dist");
const tarballDirectory = resolve(temporaryRoot, "tarballs");
const extractedDirectory = resolve(temporaryRoot, "extracted");

function requireFile(path: string, label: string): void {
  if (!existsSync(path) || !statSync(path).isFile()) {
    throw new Error(`TypeScript SDK package check is missing ${label}`);
  }
}

function run(
  command: string,
  arguments_: string[],
  options: { cwd: string },
): string {
  const result = spawnSync(command, arguments_, {
    cwd: options.cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      NO_COLOR: "1",
      npm_config_audit: "false",
      npm_config_fund: "false",
      npm_config_ignore_scripts: "true",
      npm_config_offline: "true",
      npm_config_update_notifier: "false",
    },
  });

  if (result.error) {
    throw new Error(`Unable to start ${command}`, { cause: result.error });
  }
  if (result.status !== 0) {
    const diagnostics = [result.stdout, result.stderr]
      .filter((value) => value.trim().length > 0)
      .join("\n")
      .trim();
    throw new Error(
      `${command} failed with exit code ${String(result.status)}${
        diagnostics.length === 0 ? "" : `\n${diagnostics}`
      }`,
    );
  }

  return result.stdout.trim();
}

function listFiles(root: string): string[] {
  const files: string[] = [];
  const visit = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = resolve(directory, entry.name);
      if (entry.isDirectory()) {
        visit(path);
      } else if (entry.isFile()) {
        files.push(relative(root, path).split(sep).join("/"));
      }
    }
  };
  visit(root);
  return files.sort();
}

function parsePackResult(output: string): {
  filename: string;
  files: Array<{ path: string }>;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(output);
  } catch (error) {
    throw new Error("npm pack did not return JSON", { cause: error });
  }
  if (!Array.isArray(parsed) || parsed.length !== 1) {
    throw new Error("npm pack returned an unexpected result count");
  }
  const result = parsed[0];
  if (
    typeof result !== "object" ||
    result === null ||
    typeof (result as { filename?: unknown }).filename !== "string" ||
    !Array.isArray((result as { files?: unknown }).files)
  ) {
    throw new Error("npm pack returned an invalid result");
  }
  const files = (result as { files: unknown[] }).files;
  if (
    !files.every(
      (file) =>
        typeof file === "object" &&
        file !== null &&
        typeof (file as { path?: unknown }).path === "string",
    )
  ) {
    throw new Error("npm pack returned an invalid file manifest");
  }
  return result as { filename: string; files: Array<{ path: string }> };
}

function assertPackageContents(paths: string[]): void {
  const normalized = paths.map((path) => path.replace(/^package\//, ""));
  for (const required of [
    "package.json",
    "README.md",
    "dist/index.js",
    "dist/index.d.ts",
  ]) {
    if (!normalized.includes(required)) {
      throw new Error(`Packed TypeScript SDK is missing ${required}`);
    }
  }

  const forbidden = normalized.find(
    (path) =>
      path === "src" ||
      path.startsWith("src/") ||
      path === "test" ||
      path.startsWith("test/") ||
      /(^|\/)tsconfig(?:\.[^/]+)?\.json$/u.test(path),
  );
  if (forbidden !== undefined) {
    throw new Error(
      `Packed TypeScript SDK contains forbidden file ${forbidden}`,
    );
  }

  const runtimeFiles = normalized.filter((path) =>
    /^dist\/.+\.js$/u.test(path),
  );
  const declarationFiles = new Set(
    normalized.filter((path) => /^dist\/.+\.d\.ts$/u.test(path)),
  );
  if (runtimeFiles.length === 0) {
    throw new Error("Packed TypeScript SDK has no runtime artifacts");
  }
  for (const runtimeFile of runtimeFiles) {
    const declarationFile = runtimeFile.replace(/\.js$/u, ".d.ts");
    if (!declarationFiles.has(declarationFile)) {
      throw new Error(
        `Packed TypeScript SDK is missing declaration ${declarationFile}`,
      );
    }
  }
}

try {
  requireFile(buildConfig, "tsconfig.build.json");
  requireFile(packageMetadata, "package.json");
  requireFile(packageReadme, "README.md");
  requireFile(tscEntry, "the local TypeScript compiler");

  mkdirSync(stagedDist, { recursive: true });
  mkdirSync(tarballDirectory, { recursive: true });
  mkdirSync(extractedDirectory, { recursive: true });
  copyFileSync(packageMetadata, resolve(stagedPackage, "package.json"));
  copyFileSync(packageReadme, resolve(stagedPackage, "README.md"));

  run(process.execPath, [tscEntry, "-p", buildConfig, "--outDir", stagedDist], {
    cwd: repositoryRoot,
  });

  const packOutput = run(
    process.platform === "win32" ? "npm.cmd" : "npm",
    [
      "pack",
      ".",
      "--ignore-scripts",
      "--json",
      "--pack-destination",
      tarballDirectory,
    ],
    { cwd: stagedPackage },
  );
  const packResult = parsePackResult(packOutput);
  const manifestPaths = packResult.files.map((file) => file.path);
  assertPackageContents(manifestPaths);

  const tarball = resolve(tarballDirectory, packResult.filename);
  requireFile(tarball, "the npm package archive");
  run("tar", ["-xzf", tarball, "-C", extractedDirectory], {
    cwd: temporaryRoot,
  });

  const extractedPackage = resolve(extractedDirectory, "package");
  const extractedPaths = listFiles(extractedPackage);
  assertPackageContents(extractedPaths);
  const extractedMetadata = JSON.parse(
    readFileSync(resolve(extractedPackage, "package.json"), "utf8"),
  ) as { exports?: { "."?: { import?: unknown; types?: unknown } } };
  if (
    extractedMetadata.exports?.["."]?.import !== "./dist/index.js" ||
    extractedMetadata.exports?.["."]?.types !== "./dist/index.d.ts"
  ) {
    throw new Error("Packed TypeScript SDK has invalid package exports");
  }

  const runtimeEntry = resolve(extractedPackage, "dist/index.js");
  const sdk: unknown = await import(
    `${pathToFileURL(runtimeEntry).href}?package-smoke=${Date.now()}`
  );
  if (typeof sdk !== "object" || sdk === null) {
    throw new Error("Packed TypeScript SDK did not export a module");
  }
  const exports = sdk as Record<string, unknown>;
  if (typeof exports.WheelRouter !== "function") {
    throw new Error("Packed TypeScript SDK is missing WheelRouter");
  }
  if (typeof exports.WheelRouterError !== "function") {
    throw new Error("Packed TypeScript SDK is missing WheelRouterError");
  }
  if (!Array.isArray(exports.sdkOperationManifest)) {
    throw new Error("Packed TypeScript SDK is missing sdkOperationManifest");
  }

  const WheelRouter = exports.WheelRouter as new (options: {
    apiKey: string;
    baseURL: string;
    fetch: typeof globalThis.fetch;
  }) => unknown;
  const denyNetwork = (async () => {
    throw new Error("Package smoke must not make network requests");
  }) as typeof globalThis.fetch;
  const client = new WheelRouter({
    apiKey: "sdk-package-smoke-key",
    baseURL: "http://127.0.0.1/v1",
    fetch: denyNetwork,
  });
  if (typeof client !== "object" || client === null) {
    throw new Error("Packed TypeScript SDK client could not be instantiated");
  }

  console.log(
    JSON.stringify({
      object: "typescript_sdk_package_check",
      files: extractedPaths.length,
      status: "passed",
    }),
  );
} finally {
  rmSync(temporaryRoot, { force: true, recursive: true });
}

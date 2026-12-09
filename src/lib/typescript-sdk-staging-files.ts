import {
  closeSync,
  chmodSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_BYTES = 32 * 1024 * 1024;
const MAX_FILES = 254;
const DIST_FILE = /\.(?:js|js\.map|d\.ts|d\.ts\.map)$/u;

export type TypeScriptSdkStagedFiles = Readonly<{
  file_count: number;
  total_size_bytes: number;
  relative_paths: readonly string[];
}>;

function fail(): never {
  throw new Error("typescript_sdk_staging_files_invalid");
}

function assertDirectory(path: string): void {
  let stat;
  try {
    stat = lstatSync(path);
  } catch {
    return fail();
  }
  if (!stat.isDirectory() || stat.isSymbolicLink()) fail();
}

function discover(sourceRoot: string): readonly string[] {
  const readme = join(sourceRoot, "README.md");
  const dist = join(sourceRoot, "dist");
  assertDirectory(sourceRoot);
  assertDirectory(dist);
  const readmeStat = lstatSync(readme);
  if (!readmeStat.isFile() || readmeStat.isSymbolicLink() || readmeStat.nlink !== 1 || readmeStat.size <= 0 || readmeStat.size > MAX_FILE_BYTES) fail();
  const files = [readme];
  let discoveredBytes = readmeStat.size;
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(directory, entry.name);
      const relativePath = relative(sourceRoot, path).split(sep).join("/");
      if (!relativePath.startsWith("dist/") || relativePath.includes("../") || relativePath.includes("\\")) fail();
      const stat = lstatSync(path);
      if (stat.isSymbolicLink()) fail();
      if (stat.isDirectory()) {
        walk(path);
      } else if (stat.isFile() && stat.nlink === 1 && DIST_FILE.test(relativePath)) {
        if (stat.size <= 0 || stat.size > MAX_FILE_BYTES) fail();
        discoveredBytes += stat.size;
        if (discoveredBytes > MAX_TOTAL_BYTES) fail();
        files.push(path);
      } else {
        fail();
      }
    }
  };
  walk(dist);
  return files;
}

function copyRegularFile(source: string, destination: string): number {
  let sourceDescriptor: number | null = null;
  let destinationDescriptor: number | null = null;
  try {
    sourceDescriptor = openSync(source, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    const before = fstatSync(sourceDescriptor);
    if (!before.isFile() || before.nlink !== 1 || before.size <= 0 || before.size > MAX_FILE_BYTES) fail();
    const bytes = readFileSync(sourceDescriptor);
    const after = fstatSync(sourceDescriptor);
    if (
      before.dev !== after.dev ||
      before.ino !== after.ino ||
      before.size !== after.size ||
      bytes.length !== after.size
    ) fail();
    mkdirSync(dirname(destination), { mode: 0o700, recursive: true });
    destinationDescriptor = openSync(
      destination,
      constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | (constants.O_NOFOLLOW ?? 0),
      0o600,
    );
    writeFileSync(destinationDescriptor, bytes);
    return bytes.length;
  } catch {
    return fail();
  } finally {
    if (sourceDescriptor !== null) closeSync(sourceDescriptor);
    if (destinationDescriptor !== null) closeSync(destinationDescriptor);
  }
}

export function copyTypeScriptSdkStagingFiles(
  sourcePackageDirectory: string,
  stagingDirectory: string,
): TypeScriptSdkStagedFiles {
  const sourceRoot = resolve(sourcePackageDirectory);
  const destinationRoot = resolve(stagingDirectory);
  if (sourceRoot === destinationRoot || destinationRoot.startsWith(`${sourceRoot}${sep}`)) fail();
  assertDirectory(destinationRoot);
  if (readdirSync(destinationRoot).length !== 0) fail();
  chmodSync(destinationRoot, 0o700);

  try {
    const sources = discover(sourceRoot);
    if (sources.length > MAX_FILES) fail();
    const paths: string[] = [];
    let total = 0;
    for (const source of sources) {
      const relativePath = relative(sourceRoot, source).split(sep).join("/");
      if (relativePath !== "README.md" && !relativePath.startsWith("dist/")) fail();
      total += copyRegularFile(source, join(destinationRoot, ...relativePath.split("/")));
      if (total > MAX_TOTAL_BYTES) fail();
      paths.push(relativePath);
    }
    if (!paths.includes("README.md") || !paths.includes("dist/index.js") || !paths.includes("dist/index.d.ts")) fail();
    return Object.freeze({
      file_count: paths.length,
      total_size_bytes: total,
      relative_paths: Object.freeze(paths),
    });
  } catch {
    for (const entry of readdirSync(destinationRoot)) rmSync(join(destinationRoot, entry), { force: true, recursive: true });
    return fail();
  }
}

import { createRequire, globalPaths as nodeGlobalPaths } from "node:module";
import { readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";

const overrideEnvironmentVariable = "PLAYWRIGHT_MODULE_PATH";
const playwrightPackages = ["playwright", "playwright-core"];
const maximumGlobalPaths = 4;
const maximumNpxCaches = 8;

export function resolvePlaywrightModule({
  execPath = process.execPath,
  globalPaths = nodeGlobalPaths,
  moduleOverride = process.env[overrideEnvironmentVariable],
  resolveModule = createRequire(import.meta.url).resolve,
} = {}) {
  const override = moduleOverride?.trim();
  if (override) {
    try {
      return resolveModule(override);
    } catch (error) {
      throw new Error(
        `${overrideEnvironmentVariable} did not resolve to a Playwright module: ${override}. ` +
          "Set it to the Playwright package directory or entry file.",
        { cause: error },
      );
    }
  }

  for (const packageName of playwrightPackages) {
    try {
      return resolveModule(packageName);
    } catch {
      // Continue through package names and bounded runtime fallbacks.
    }
  }

  const runtimeDirectory = dirname(execPath);
  const moduleRoots = [
    resolve(runtimeDirectory, "..", "node_modules"),
    resolve(runtimeDirectory, "..", "lib", "node_modules"),
    resolve(runtimeDirectory, "..", "..", "..", "..", "lib", "node_modules"),
    ...globalPaths.slice(0, maximumGlobalPaths),
    ...readNpxModuleRoots(),
  ];
  const fallbackCandidates = moduleRoots
    .flatMap((moduleRoot) =>
      playwrightPackages.map((packageName) => resolve(moduleRoot, packageName)),
    )
    .filter(
      (candidate, index, candidates) => candidates.indexOf(candidate) === index,
    );

  for (const candidate of fallbackCandidates) {
    try {
      return resolveModule(candidate);
    } catch {
      // Try the next deterministic fallback.
    }
  }

  throw new Error(
    "Unable to resolve Playwright. Make playwright or playwright-core available through this project's package resolution " +
      `or set ${overrideEnvironmentVariable} to its package directory or entry file. ` +
      `Checked bounded fallbacks: ${fallbackCandidates.join(", ")}`,
  );
}

function readNpxModuleRoots() {
  const npxCache = resolve(
    process.env.npm_config_cache?.trim() || resolve(homedir(), ".npm"),
    "_npx",
  );
  try {
    return readdirSync(npxCache, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
      .slice(0, maximumNpxCaches)
      .map((entry) => resolve(npxCache, entry, "node_modules"));
  } catch {
    return [];
  }
}

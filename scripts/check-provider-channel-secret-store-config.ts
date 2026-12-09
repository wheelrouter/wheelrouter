import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { parseProviderChannelSecretBindingMap } from "../src/lib/provider-channel-cloudflare-secret-store-config";

export type ProviderChannelSecretStoreReadinessStatus =
  | "disabled"
  | "invalid"
  | "ready";

export interface ProviderChannelSecretStoreCliOptions {
  environment: string;
  requireConfigured: boolean;
  selectedEnvironment: string | null;
}

export interface ProviderChannelSecretStoreReadinessResult {
  object: "provider_channel_secret_store_readiness";
  environment: string;
  status: ProviderChannelSecretStoreReadinessStatus;
  configured_paths: number;
  declared_bindings: number;
  missing_bindings: Array<string>;
}

export interface ProviderChannelSecretStoreInspectionInput {
  wranglerConfiguration: unknown;
  environmentBindingMap?: string;
}

const DEFAULT_ENVIRONMENT = "default";
const BINDING_NAME_PATTERN = /^[A-Z][A-Z0-9_]{0,127}$/;

export function inspectProviderChannelSecretStoreConfig(
  input: Readonly<ProviderChannelSecretStoreInspectionInput>,
  options: Readonly<ProviderChannelSecretStoreCliOptions>,
): ProviderChannelSecretStoreReadinessResult {
  const configuration = readSelectedConfiguration(
    input.wranglerConfiguration,
    options.selectedEnvironment,
  );
  const declaredBindings = readDeclaredBindings(configuration);
  const rawBindingMap = input.environmentBindingMap ??
    readConfiguredMapping(configuration);

  if (rawBindingMap === undefined) {
    return {
      object: "provider_channel_secret_store_readiness",
      environment: options.environment,
      status: "disabled",
      configured_paths: 0,
      declared_bindings: declaredBindings.size,
      missing_bindings: [],
    };
  }

  const bindingMap = parseProviderChannelSecretBindingMap(rawBindingMap);
  if (bindingMap === null) {
    return {
      object: "provider_channel_secret_store_readiness",
      environment: options.environment,
      status: "invalid",
      configured_paths: 0,
      declared_bindings: declaredBindings.size,
      missing_bindings: [],
    };
  }

  const missingBindings = [...new Set(bindingMap.values())]
    .filter((binding) => !declaredBindings.has(binding))
    .sort();

  return {
    object: "provider_channel_secret_store_readiness",
    environment: options.environment,
    status: missingBindings.length === 0 ? "ready" : "invalid",
    configured_paths: bindingMap.size,
    declared_bindings: declaredBindings.size,
    missing_bindings: missingBindings,
  };
}

export function parseProviderChannelSecretStoreArguments(
  arguments_: ReadonlyArray<string>,
): ProviderChannelSecretStoreCliOptions {
  let selectedEnvironment: string | null = null;
  let requireConfigured = false;

  for (let index = 0; index < arguments_.length; index += 1) {
    const argument = arguments_[index];

    if (argument === "--require-configured") {
      if (requireConfigured) throw new Error("Duplicate option");
      requireConfigured = true;
      continue;
    }

    if (argument === "--environment") {
      if (selectedEnvironment !== null) throw new Error("Duplicate option");
      const value = arguments_[index + 1];
      if (value === undefined || value.length === 0 || value.startsWith("--")) {
        throw new Error("Missing environment");
      }
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value)) {
        throw new Error("Invalid environment");
      }
      selectedEnvironment = value;
      index += 1;
      continue;
    }

    throw new Error("Unknown option");
  }

  return {
    environment: selectedEnvironment ?? DEFAULT_ENVIRONMENT,
    requireConfigured,
    selectedEnvironment,
  };
}

export function createInvalidProviderChannelSecretStoreResult(
  environment = DEFAULT_ENVIRONMENT,
): ProviderChannelSecretStoreReadinessResult {
  return {
    object: "provider_channel_secret_store_readiness",
    environment,
    status: "invalid",
    configured_paths: 0,
    declared_bindings: 0,
    missing_bindings: [],
  };
}

export function shouldFailProviderChannelSecretStoreReadiness(
  result: Readonly<ProviderChannelSecretStoreReadinessResult>,
  options: Readonly<ProviderChannelSecretStoreCliOptions>,
): boolean {
  return result.status === "invalid" ||
    (result.status === "disabled" && options.requireConfigured);
}

export function serializeProviderChannelSecretStoreReadiness(
  result: Readonly<ProviderChannelSecretStoreReadinessResult>,
): string {
  return `${JSON.stringify(result)}\n`;
}

export function parseProviderChannelSecretStoreJsonc(text: string): unknown {
  return parseJsonc(text);
}

function readSelectedConfiguration(
  input: unknown,
  selectedEnvironment: string | null,
): Record<string, unknown> {
  const root = readObject(input);
  if (selectedEnvironment === null) return root;

  const environments = ownValue(root, "env");
  if (environments === undefined) return Object.create(null);
  const selected = ownValue(readObject(environments), selectedEnvironment);
  return selected === undefined ? Object.create(null) : readObject(selected);
}

function readConfiguredMapping(configuration: Record<string, unknown>) {
  const vars = ownValue(configuration, "vars");
  if (vars === undefined) return undefined;
  const mapping = ownValue(readObject(vars), "PROVIDER_CHANNEL_SECRET_BINDINGS");
  if (mapping === undefined || typeof mapping === "string") return mapping;
  throw new Error("Invalid mapping variable");
}

function readDeclaredBindings(
  configuration: Record<string, unknown>,
): ReadonlySet<string> {
  // Cloudflare marks this field as non-inheritable. A named environment with
  // no declaration therefore has no bindings, even if the top level has some.
  const declarations = ownValue(configuration, "secrets_store_secrets");
  if (declarations === undefined) return new Set();
  if (!Array.isArray(declarations)) throw new Error("Invalid declarations");

  const bindings = new Set<string>();
  for (let index = 0; index < declarations.length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(declarations, index);
    if (!descriptor || !("value" in descriptor)) {
      throw new Error("Invalid declaration");
    }
    const declaration = descriptor.value;
    const record = readObject(declaration);
    const binding = ownValue(record, "binding");
    const storeId = ownValue(record, "store_id");
    const secretName = ownValue(record, "secret_name");
    if (
      typeof binding !== "string" ||
      !BINDING_NAME_PATTERN.test(binding) ||
      !isConfiguredIdentifier(storeId) ||
      !isConfiguredIdentifier(secretName) ||
      bindings.has(binding)
    ) {
      throw new Error("Invalid declaration");
    }
    bindings.add(binding);
  }

  return bindings;
}

function isConfiguredIdentifier(value: unknown): value is string {
  return typeof value === "string" &&
    value.trim() === value &&
    value.length > 0 &&
    value.length <= 256 &&
    !/^<.*>$/.test(value);
}

function ownValue(
  input: Record<string, unknown>,
  key: string,
): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(input, key);
  if (descriptor === undefined) return undefined;
  if (!("value" in descriptor)) throw new Error("Accessor is not allowed");
  return descriptor.value;
}

function readObject(input: unknown): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new Error("Expected object");
  }
  const prototype = Object.getPrototypeOf(input);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new Error("Expected plain object");
  }
  return input as Record<string, unknown>;
}

// Wrangler configuration is JSONC. This parser strips comments and trailing
// commas without changing comment-like text inside strings.
function parseJsonc(text: string): unknown {
  let output = "";
  let inString = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    const next = text[index + 1];

    if (inLineComment) {
      if (character === "\n") {
        inLineComment = false;
        output += character;
      }
      continue;
    }

    if (inBlockComment) {
      if (character === "*" && next === "/") {
        inBlockComment = false;
        index += 1;
      }
      continue;
    }

    if (inString) {
      output += character;
      if (character === "\\") {
        output += next ?? "";
        index += 1;
      } else if (character === '"') {
        inString = false;
      }
      continue;
    }

    if (character === '"') {
      inString = true;
      output += character;
    } else if (character === "/" && next === "/") {
      inLineComment = true;
      index += 1;
    } else if (character === "/" && next === "*") {
      inBlockComment = true;
      index += 1;
    } else {
      output += character;
    }
  }

  if (inString || inBlockComment) throw new Error("Invalid JSONC");
  return JSON.parse(removeTrailingCommas(output));
}

function removeTrailingCommas(text: string): string {
  let output = "";
  let inString = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (inString) {
      output += character;
      if (character === "\\") {
        output += text[index + 1] ?? "";
        index += 1;
      } else if (character === '"') {
        inString = false;
      }
      continue;
    }

    if (character === '"') {
      inString = true;
      output += character;
      continue;
    }

    if (character === ",") {
      let lookahead = index + 1;
      while (/\s/.test(text[lookahead] ?? "")) lookahead += 1;
      if (text[lookahead] === "}" || text[lookahead] === "]") continue;
    }

    output += character;
  }

  return output;
}

function runCli(): void {
  let options: ProviderChannelSecretStoreCliOptions = {
    environment: DEFAULT_ENVIRONMENT,
    requireConfigured: false,
    selectedEnvironment: null,
  };

  try {
    options = parseProviderChannelSecretStoreArguments(process.argv.slice(2));
    const result = inspectProviderChannelSecretStoreConfig({
      wranglerConfiguration: parseProviderChannelSecretStoreJsonc(
        readFileSync(resolve(process.cwd(), "wrangler.jsonc"), "utf8"),
      ),
      environmentBindingMap: process.env.PROVIDER_CHANNEL_SECRET_BINDINGS,
    }, options);
    process.stdout.write(serializeProviderChannelSecretStoreReadiness(result));
    if (shouldFailProviderChannelSecretStoreReadiness(result, options)) {
      process.exitCode = 1;
    }
  } catch {
    process.stdout.write(serializeProviderChannelSecretStoreReadiness(
      createInvalidProviderChannelSecretStoreResult(options.environment),
    ));
    process.exitCode = 1;
  }
}

function isMainModule(): boolean {
  const entrypoint = process.argv[1];
  return entrypoint !== undefined &&
    import.meta.url === pathToFileURL(resolve(entrypoint)).href;
}

if (isMainModule()) {
  runCli();
}

#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = dirname(fileURLToPath(new URL("../package.json", import.meta.url)));
const packageJson = JSON.parse(readFileSync(join(rootDir, "package.json"), "utf8"));
const scripts = packageJson.scripts ?? {};
const args = process.argv.slice(2);
const nodeBinDir = dirname(process.execPath);
const packageBinDir = join(rootDir, "node_modules", ".bin");
const scriptStackEnv = "AI_GATEWAY_PACKAGE_SCRIPT_STACK";

function printUsage() {
  console.error("Usage: node scripts/run-package-script.mjs [--list] <script> [-- ...args]");
}

function splitShellLike(command) {
  const parts = [];
  let current = "";
  let quote = "";

  for (let index = 0; index < command.length; index += 1) {
    const char = command[index];

    if (quote) {
      if (char === quote) {
        quote = "";
      } else {
        current += char;
      }
      continue;
    }

    if (char === "'" || char === '"') {
      quote = char;
      continue;
    }

    if (/\s/.test(char)) {
      if (current.length > 0) {
        parts.push(current);
        current = "";
      }
      continue;
    }

    current += char;
  }

  if (quote) {
    throw new Error(`Unclosed quote in package script: ${command}`);
  }

  if (current.length > 0) {
    parts.push(current);
  }

  return parts;
}

function splitShellSequence(command) {
  const commands = [];
  let current = "";
  let quote = "";

  for (let index = 0; index < command.length; index += 1) {
    const char = command[index];
    const next = command[index + 1];

    if (quote) {
      if (char === quote) {
        quote = "";
      }
      current += char;
      continue;
    }

    if (char === "'" || char === '"') {
      quote = char;
      current += char;
      continue;
    }

    if (char === "&" && next === "&") {
      const trimmed = current.trim();
      if (trimmed) {
        commands.push(trimmed);
      }
      current = "";
      index += 1;
      continue;
    }

    current += char;
  }

  if (quote) {
    throw new Error(`Unclosed quote in package script: ${command}`);
  }

  const trimmed = current.trim();
  if (trimmed) {
    commands.push(trimmed);
  }

  return commands;
}

function resolveCommand(binary, binaryArgs) {
  if (binary === "node") {
    return { command: process.execPath, args: binaryArgs };
  }

  if (binary === "tsx") {
    return {
      command: process.execPath,
      args: [join(rootDir, "node_modules/tsx/dist/cli.mjs"), ...binaryArgs],
    };
  }

  if (binary === "vite") {
    return {
      command: process.execPath,
      args: [join(rootDir, "node_modules/vite/bin/vite.js"), ...binaryArgs],
    };
  }

  const localBinary = join(packageBinDir, binary);
  if (existsSync(localBinary)) {
    return { command: localBinary, args: binaryArgs };
  }

  return { command: binary, args: binaryArgs };
}

function buildRunnerEnv(scriptName, baseEnv) {
  const rawStack = baseEnv[scriptStackEnv];
  let scriptStack = [];

  if (rawStack) {
    try {
      scriptStack = JSON.parse(rawStack);
    } catch {
      throw new Error(`Invalid ${scriptStackEnv} value.`);
    }

    if (
      !Array.isArray(scriptStack) ||
      !scriptStack.every((entry) => typeof entry === "string" && entry.length > 0)
    ) {
      throw new Error(`Invalid ${scriptStackEnv} value.`);
    }
  }

  if (scriptStack.includes(scriptName)) {
    throw new Error(
      `Recursive package script chain: ${[...scriptStack, scriptName].join(" -> ")}`,
    );
  }

  const pathEntries = [
    nodeBinDir,
    packageBinDir,
    ...(baseEnv.PATH ?? "").split(delimiter),
  ].filter(Boolean);

  return {
    ...baseEnv,
    PATH: [...new Set(pathEntries)].join(delimiter),
    [scriptStackEnv]: JSON.stringify([...scriptStack, scriptName]),
  };
}

export function getLifecycleScriptNames(scriptName, scriptMap = scripts) {
  if (!scriptMap[scriptName]) {
    throw new Error(`Unknown package script: ${scriptName}`);
  }

  return [`pre${scriptName}`, scriptName, `post${scriptName}`].filter(
    (name) => typeof scriptMap[name] === "string" && scriptMap[name].length > 0,
  );
}

export function runPackageScript(
  scriptName,
  extraArgs = [],
  { scriptMap = scripts, spawn = spawnSync, env = process.env } = {},
) {
  const lifecycleNames = getLifecycleScriptNames(scriptName, scriptMap);
  const runnerEnv = buildRunnerEnv(scriptName, env);

  for (const lifecycleName of lifecycleNames) {
    const scriptCommand = scriptMap[lifecycleName];
    const commands = splitShellSequence(scriptCommand);

    for (let index = 0; index < commands.length; index += 1) {
      const command = commands[index];
      const [binary, ...binaryArgs] = splitShellLike(command);
      const resolved = resolveCommand(binary, [
        ...binaryArgs,
        ...(lifecycleName === scriptName && index === commands.length - 1
          ? extraArgs
          : []),
      ]);
      const result = spawn(resolved.command, resolved.args, {
        cwd: rootDir,
        env: {
          ...runnerEnv,
          npm_lifecycle_event: lifecycleName,
          npm_lifecycle_script: scriptCommand,
        },
        stdio: "inherit",
      });

      if (result.error) {
        return { error: result.error, status: 1 };
      }

      if (result.status !== 0) {
        return { status: result.status ?? 1 };
      }
    }
  }

  return { status: 0 };
}

export function parseRunnerArgs(inputArgs) {
  const separatorIndex = inputArgs.indexOf("--");
  const runnerArgs =
    separatorIndex >= 0 ? inputArgs.slice(0, separatorIndex) : inputArgs;
  const extraArgs =
    separatorIndex >= 0 ? inputArgs.slice(separatorIndex + 1) : [];

  if (runnerArgs.length === 1 && runnerArgs[0] === "--list") {
    return { extraArgs: [], mode: "list", scriptName: null };
  }
  if (runnerArgs.length > 1) {
    throw new Error("Extra script arguments must follow --.");
  }

  return {
    extraArgs,
    mode: "run",
    scriptName: runnerArgs[0] ?? null,
  };
}

function main() {
  const invocation = parseRunnerArgs(args);
  if (invocation.mode === "list") {
    for (const [name, command] of Object.entries(scripts).sort(
      ([left], [right]) => left.localeCompare(right),
    )) {
      console.log(`${name}\t${command}`);
    }
    return 0;
  }

  const scriptName = invocation.scriptName;

  if (!scriptName || scriptName === "--") {
    printUsage();
    return 1;
  }

  try {
    const result = runPackageScript(scriptName, invocation.extraArgs);
    if (result.error) console.error(result.error.message);
    return result.status;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    printUsage();
    return 1;
  }
}

const isMain =
  typeof process.argv[1] === "string" &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) process.exit(main());

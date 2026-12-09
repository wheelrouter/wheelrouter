import { spawnSync } from "node:child_process";
import { lstatSync, realpathSync } from "node:fs";
import { types as nodeTypes } from "node:util";

const SHA1 = /^[0-9a-f]{40}$/;
type GitResult = Readonly<{ status: number | null; stdout: string }>;
export type TypeScriptSdkGitExecutor = (cwd: string, args: readonly string[]) => GitResult;

export type TypeScriptSdkReviewedWorktree = Readonly<{
  worktree_path: string;
  reviewed_application_revision: string;
  worktree_clean: true;
}>;

function fail(): never {
  throw new Error("typescript_sdk_reviewed_worktree_invalid");
}

function defaultGit(cwd: string, args: readonly string[]): GitResult {
  const result = spawnSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" },
    stdio: ["ignore", "pipe", "ignore"],
  });
  return { status: result.status, stdout: typeof result.stdout === "string" ? result.stdout : "" };
}

function run(executor: TypeScriptSdkGitExecutor, cwd: string, args: readonly string[]): string {
  let result: GitResult;
  try {
    result = executor(cwd, args);
  } catch {
    return fail();
  }
  if (
    !result ||
    typeof result !== "object" ||
    nodeTypes.isProxy(result) ||
    result.status !== 0 ||
    typeof result.stdout !== "string"
  ) fail();
  return result.stdout.trim();
}

export function inspectTypeScriptSdkReviewedWorktree(
  worktreePath: string,
  expectedRevision: string,
  executor: TypeScriptSdkGitExecutor = defaultGit,
): TypeScriptSdkReviewedWorktree {
  if (typeof worktreePath !== "string" || worktreePath.length === 0 || !SHA1.test(expectedRevision)) fail();
  let canonicalPath: string;
  try {
    const stat = lstatSync(worktreePath);
    if (!stat.isDirectory() || stat.isSymbolicLink()) fail();
    canonicalPath = realpathSync(worktreePath);
  } catch {
    return fail();
  }
  const topLevel = run(executor, canonicalPath, ["rev-parse", "--show-toplevel"]);
  let canonicalTopLevel: string;
  try {
    canonicalTopLevel = realpathSync(topLevel);
  } catch {
    return fail();
  }
  if (canonicalTopLevel !== canonicalPath) fail();
  if (run(executor, canonicalPath, ["rev-parse", "HEAD"]) !== expectedRevision) fail();
  if (run(executor, canonicalPath, ["status", "--porcelain=v1", "--untracked-files=all"]) !== "") fail();
  return Object.freeze({
    worktree_path: canonicalPath,
    reviewed_application_revision: expectedRevision,
    worktree_clean: true,
  });
}

import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  inspectTypeScriptSdkReviewedWorktree,
  type TypeScriptSdkGitExecutor,
} from "./typescript-sdk-reviewed-worktree";

const ERROR = "typescript_sdk_reviewed_worktree_invalid";
const revision = "a".repeat(40);
const temporaryDirectories: string[] = [];

function createTemporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "typescript-sdk-reviewed-worktree-"));
  temporaryDirectories.push(directory);
  return directory;
}

function successfulExecutor(
  canonicalWorktree: string,
  observedRevision = revision,
  status = "",
  invocations: Array<Readonly<{ cwd: string; args: readonly string[] }>> = [],
): TypeScriptSdkGitExecutor {
  return (cwd, args) => {
    invocations.push({ cwd, args });
    if (args.join(" ") === "rev-parse --show-toplevel") {
      return { status: 0, stdout: `${canonicalWorktree}\n` };
    }
    if (args.join(" ") === "rev-parse HEAD") {
      return { status: 0, stdout: `${observedRevision}\n` };
    }
    if (args.join(" ") === "status --porcelain=v1 --untracked-files=all") {
      return { status: 0, stdout: status };
    }
    throw new Error(`unexpected command: ${args.join(" ")}`);
  };
}

function expectInvalid(invoke: () => unknown, sensitiveValues: readonly string[] = []): void {
  let thrown: unknown;
  try {
    invoke();
  } catch (error) {
    thrown = error;
  }

  expect(thrown).toEqual(new Error(ERROR));
  expect(String(thrown)).toBe(`Error: ${ERROR}`);
  for (const sensitiveValue of sensitiveValues) {
    expect(String(thrown)).not.toContain(sensitiveValue);
  }
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("inspectTypeScriptSdkReviewedWorktree", () => {
  it("returns a frozen receipt for the exact clean revision using only read-only Git commands", () => {
    const worktree = createTemporaryDirectory();
    const canonicalWorktree = realpathSync(worktree);
    const invocations: Array<Readonly<{ cwd: string; args: readonly string[] }>> = [];

    const receipt = inspectTypeScriptSdkReviewedWorktree(
      join(worktree, "."),
      revision,
      successfulExecutor(canonicalWorktree, revision, "", invocations),
    );

    expect(receipt).toEqual({
      worktree_path: canonicalWorktree,
      reviewed_application_revision: revision,
      worktree_clean: true,
    });
    expect(Object.isFrozen(receipt)).toBe(true);
    expect(invocations).toEqual([
      {
        cwd: canonicalWorktree,
        args: ["rev-parse", "--show-toplevel"],
      },
      {
        cwd: canonicalWorktree,
        args: ["rev-parse", "HEAD"],
      },
      {
        cwd: canonicalWorktree,
        args: ["status", "--porcelain=v1", "--untracked-files=all"],
      },
    ]);
    expect(invocations.flatMap(invocation => invocation.args)).not.toContain(expect.stringMatching(
      /^(?:add|checkout|clean|commit|reset|restore|switch)$/u,
    ));
  });

  it("rejects malformed revisions before invoking Git", () => {
    const worktree = createTemporaryDirectory();
    let calls = 0;
    const executeGit: TypeScriptSdkGitExecutor = () => {
      calls += 1;
      return { status: 0, stdout: revision };
    };

    for (const candidate of ["", "HEAD", "A".repeat(40), "a".repeat(39), `${revision}\n`]) {
      expectInvalid(() =>
        inspectTypeScriptSdkReviewedWorktree(worktree, candidate, executeGit),
      );
    }
    expect(calls).toBe(0);
  });

  it("rejects symbolic-link worktree paths instead of inspecting their targets", () => {
    const directory = createTemporaryDirectory();
    const target = join(directory, "target");
    const link = join(directory, "reviewed-worktree-link");
    mkdirSync(target);
    symlinkSync(target, link);
    let calls = 0;

    expectInvalid(
      () =>
        inspectTypeScriptSdkReviewedWorktree(
          link,
          revision,
          (cwd, args) => {
            calls += 1;
            return successfulExecutor(realpathSync(target))(cwd, args);
          },
        ),
      [link, target],
    );
    expect(calls).toBe(0);
  });

  it("rejects missing and non-directory worktree paths before invoking Git", () => {
    const directory = createTemporaryDirectory();
    const missing = join(directory, "missing-sensitive-worktree");
    let calls = 0;

    expectInvalid(
      () =>
        inspectTypeScriptSdkReviewedWorktree(
          missing,
          revision,
          () => {
            calls += 1;
            return { status: 0, stdout: revision };
          },
        ),
      [missing],
    );
    expect(calls).toBe(0);
  });

  it("rejects non-repositories and normalizes all Git failures to one fixed error", () => {
    const worktree = createTemporaryDirectory();
    const secret = "fatal: not a git repository /sensitive/path";

    expectInvalid(
      () =>
        inspectTypeScriptSdkReviewedWorktree(worktree, revision, () => ({
          status: 128,
          stdout: secret,
        })),
      [worktree, secret],
    );
    expectInvalid(
      () =>
        inspectTypeScriptSdkReviewedWorktree(
          worktree,
          revision,
          () => {
            throw new Error(secret);
          },
        ),
      [worktree, secret],
    );
  });

  it("rejects a dirty worktree including untracked files", () => {
    const worktree = createTemporaryDirectory();
    const dirtyStatus = "?? secret-candidate.tgz\n";

    expectInvalid(
      () =>
        inspectTypeScriptSdkReviewedWorktree(
          worktree,
          revision,
          successfulExecutor(realpathSync(worktree), revision, dirtyStatus),
        ),
      [dirtyStatus.trim(), worktree],
    );
  });

  it("rejects a clean worktree at a different or noncanonical HEAD", () => {
    const worktree = createTemporaryDirectory();

    for (const observed of ["b".repeat(40), "A".repeat(40), `${revision} extra`]) {
      expectInvalid(
        () =>
          inspectTypeScriptSdkReviewedWorktree(
            worktree,
            revision,
            successfulExecutor(realpathSync(worktree), observed),
          ),
        [observed, worktree],
      );
    }
  });

  it("fails closed for malformed executor results without echoing their contents", () => {
    const worktree = createTemporaryDirectory();
    const secret = "executor-secret-output";
    const malformedResults = [
      null,
      { status: null, stdout: revision },
      { status: "0", stdout: revision },
      { status: 0, stdout: 42 },
    ];

    for (const result of malformedResults) {
      expectInvalid(
        () =>
          inspectTypeScriptSdkReviewedWorktree(worktree, revision, () => result as never),
        [secret, worktree],
      );
    }
  });
});

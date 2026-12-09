import { createHash } from "node:crypto";
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { persistTypeScriptSdkStagingOutput } from "./typescript-sdk-staging-output";

const roots: string[] = [];

function temporaryDirectory(): string {
  const path = mkdtempSync(join(tmpdir(), "typescript-sdk-staging-output-"));
  roots.push(path);
  return path;
}

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function fixture() {
  const tarball = Buffer.from("reviewed tarball bytes\n", "utf8");
  const artifact = Buffer.from(
    JSON.stringify({
      package: "@wheelrouter/sdk",
      tarball_sha256: sha256(tarball),
      plan_digest: "a".repeat(64),
      artifact_digest: "b".repeat(64),
      stage: "packed_not_published",
      publication_authorized: false,
      completed_reference: null,
    }),
    "utf8",
  );
  return { tarball, artifact };
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { force: true, recursive: true });
});

describe("persistTypeScriptSdkStagingOutput", () => {
  it("persists unchanged bytes to deterministic distinct 0600 single-link files", () => {
    const output = temporaryDirectory();
    const { tarball, artifact } = fixture();

    const receipt = persistTypeScriptSdkStagingOutput(output, tarball, artifact);

    expect(receipt).toEqual({
      tarball_path: join(output, "typescript-sdk-reviewed.tgz"),
      tarball_sha256: sha256(tarball),
      reviewed_artifact_path: join(output, "typescript-sdk-reviewed-artifact.json"),
      reviewed_artifact_sha256: sha256(artifact),
    });
    expect(Object.isFrozen(receipt)).toBe(true);
    expect(receipt.tarball_path).not.toBe(receipt.reviewed_artifact_path);
    expect(readFileSync(receipt.tarball_path)).toEqual(tarball);
    expect(readFileSync(receipt.reviewed_artifact_path)).toEqual(artifact);
    for (const path of [receipt.tarball_path, receipt.reviewed_artifact_path]) {
      const stat = lstatSync(path);
      expect(stat.isFile()).toBe(true);
      expect(stat.isSymbolicLink()).toBe(false);
      expect(stat.nlink).toBe(1);
      expect(stat.mode & 0o777).toBe(0o600);
    }
  });

  it("rejects a nonempty directory without overwriting or adding files", () => {
    const output = temporaryDirectory();
    const sentinel = join(output, "keep.txt");
    writeFileSync(sentinel, "do not overwrite", { mode: 0o600 });
    const { tarball, artifact } = fixture();

    expect(() => persistTypeScriptSdkStagingOutput(output, tarball, artifact)).toThrow(
      "typescript_sdk_staging_output_invalid",
    );
    expect(readdirSync(output)).toEqual(["keep.txt"]);
    expect(readFileSync(sentinel, "utf8")).toBe("do not overwrite");
  });

  it("rejects a symlink output directory and leaves its target untouched", () => {
    const root = temporaryDirectory();
    const target = join(root, "target");
    const link = join(root, "output-link");
    mkdirSync(target, { mode: 0o700 });
    symlinkSync(target, link, "dir");
    const { tarball, artifact } = fixture();

    expect(() => persistTypeScriptSdkStagingOutput(link, tarball, artifact)).toThrow(
      "typescript_sdk_staging_output_invalid",
    );
    expect(readdirSync(target)).toEqual([]);
  });

  it("cleans its first final file when a concurrent second-write conflict occurs", () => {
    const output = temporaryDirectory();
    const { tarball, artifact } = fixture();
    const conflictingArtifact = join(output, "typescript-sdk-reviewed-artifact.json");

    expect(() =>
      persistTypeScriptSdkStagingOutput(output, tarball, artifact, {
        beforeReviewedArtifactWrite() {
          writeFileSync(conflictingArtifact, "owned by another writer", {
            flag: "wx",
            mode: 0o600,
          });
        },
      }),
    ).toThrow("typescript_sdk_staging_output_invalid");

    expect(readdirSync(output)).toEqual([basename(conflictingArtifact)]);
    expect(readFileSync(conflictingArtifact, "utf8")).toBe("owned by another writer");
  });

  it("rejects an artifact that is not bound to the exact tarball before writing", () => {
    const output = temporaryDirectory();
    const { tarball, artifact } = fixture();
    const parsed = JSON.parse(artifact.toString("utf8")) as Record<string, unknown>;
    parsed.tarball_sha256 = "c".repeat(64);

    expect(() =>
      persistTypeScriptSdkStagingOutput(output, tarball, Buffer.from(JSON.stringify(parsed))),
    ).toThrow("typescript_sdk_staging_output_invalid");
    expect(readdirSync(output)).toEqual([]);
  });
});

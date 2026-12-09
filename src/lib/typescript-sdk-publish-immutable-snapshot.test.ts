import { describe, expect, it } from "vitest";

import { createTypeScriptSdkPublishImmutableSnapshotPlan } from "./typescript-sdk-publish-immutable-snapshot";

const sourceDigest = "a".repeat(64);
const sourcePath = "/reviewed/typescript-sdk-1.0.0.tgz";
const snapshotPath = "/immutable/typescript-sdk-1.0.0-reviewed.tgz";

const input = {
  reviewed_source: {
    path: sourcePath,
    device: 11,
    inode: 101,
    size_bytes: 4_096,
    file_type: "regular",
    symbolic_link: false,
    sha256: sourceDigest,
  },
  copied_artifact: {
    path: snapshotPath,
    device: 11,
    inode: 202,
    size_bytes: 4_096,
    file_type: "regular",
    symbolic_link: false,
    sha256: sourceDigest,
  },
} as const;

function create(overrides: Record<string, unknown> = {}) {
  return createTypeScriptSdkPublishImmutableSnapshotPlan({
    ...input,
    ...overrides,
  });
}

describe("createTypeScriptSdkPublishImmutableSnapshotPlan", () => {
  it("returns only the immutable copied artifact binding", () => {
    const plan = create();

    expect(plan).toEqual({
      snapshot_path: snapshotPath,
      sha256: sourceDigest,
      size_bytes: 4_096,
    });
    expect(Object.keys(plan).sort()).toEqual([
      "sha256",
      "size_bytes",
      "snapshot_path",
    ]);
    expect(JSON.stringify(plan)).not.toContain(sourcePath);
    expect(Object.isFrozen(plan)).toBe(true);
  });

  it.each([
    { reviewed_source: { ...input.reviewed_source, path: snapshotPath } },
    { copied_artifact: { ...input.copied_artifact, path: sourcePath } },
  ])("requires distinct reviewed and snapshot paths: %o", override => {
    expect(() => create(override)).toThrow();
  });

  it.each([
    { reviewed_source: { ...input.reviewed_source, sha256: "b".repeat(64) } },
    { copied_artifact: { ...input.copied_artifact, sha256: "b".repeat(64) } },
    { copied_artifact: { ...input.copied_artifact, size_bytes: 4_095 } },
  ])("rejects byte identity or digest mismatches: %o", override => {
    expect(() => create(override)).toThrow();
  });

  it.each([
    {
      reviewed_source: {
        ...input.reviewed_source,
        file_type: "directory",
      },
    },
    {
      copied_artifact: {
        ...input.copied_artifact,
        file_type: "fifo",
      },
    },
    {
      reviewed_source: {
        ...input.reviewed_source,
        symbolic_link: true,
      },
    },
    {
      copied_artifact: {
        ...input.copied_artifact,
        symbolic_link: true,
      },
    },
  ])("accepts only non-symlink regular files: %o", override => {
    expect(() => create(override)).toThrow();
  });

  it.each([
    { reviewed_source: { ...input.reviewed_source, path: "relative/source.tgz" } },
    { copied_artifact: { ...input.copied_artifact, path: "relative/snapshot.tgz" } },
    { reviewed_source: { ...input.reviewed_source, sha256: "A".repeat(64) } },
    { copied_artifact: { ...input.copied_artifact, sha256: "a".repeat(63) } },
    { reviewed_source: { ...input.reviewed_source, size_bytes: 0 } },
    { copied_artifact: { ...input.copied_artifact, device: -1 } },
    { copied_artifact: { ...input.copied_artifact, inode: 0 } },
  ])("rejects invalid or non-canonical file identity metadata: %o", override => {
    expect(() => create(override)).toThrow();
  });

  it("rejects unknown top-level and file identity fields", () => {
    expect(() => create({ extra: true })).toThrow();
    expect(() =>
      create({
        copied_artifact: {
          ...input.copied_artifact,
          mutable_source_path: sourcePath,
        },
      }),
    ).toThrow();
  });

  it("rejects accessors without evaluating them", () => {
    let topLevelReads = 0;
    let nestedReads = 0;
    const topLevelAccessor = { ...input } as Record<string, unknown>;
    Object.defineProperty(topLevelAccessor, "reviewed_source", {
      enumerable: true,
      get() {
        topLevelReads += 1;
        return input.reviewed_source;
      },
    });
    const nestedAccessor = { ...input.copied_artifact } as Record<string, unknown>;
    Object.defineProperty(nestedAccessor, "sha256", {
      enumerable: true,
      get() {
        nestedReads += 1;
        return sourceDigest;
      },
    });

    expect(() =>
      createTypeScriptSdkPublishImmutableSnapshotPlan(topLevelAccessor),
    ).toThrow();
    expect(topLevelReads).toBe(0);
    expect(() => create({ copied_artifact: nestedAccessor })).toThrow();
    expect(nestedReads).toBe(0);
  });

  it("rejects top-level and nested proxies", () => {
    expect(() =>
      createTypeScriptSdkPublishImmutableSnapshotPlan(
        new Proxy({ ...input }, {}),
      ),
    ).toThrow();
    expect(() =>
      create({ copied_artifact: new Proxy({ ...input.copied_artifact }, {}) }),
    ).toThrow();
  });
});

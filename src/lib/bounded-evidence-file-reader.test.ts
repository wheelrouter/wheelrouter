import {
  appendFileSync,
  linkSync,
  mkdtempSync,
  renameSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  readBoundedEvidenceFile,
  readBoundedEvidenceFileAsync,
} from "./bounded-evidence-file-reader";

const directories: string[] = [];

function directory(): string {
  const value = mkdtempSync(join(tmpdir(), "bounded-evidence-reader-"));
  directories.push(value);
  return value;
}

afterEach(() => {
  for (const value of directories.splice(0)) {
    rmSync(value, { recursive: true, force: true });
  }
});

describe("readBoundedEvidenceFile", () => {
  it("reads a bounded single-link regular file", () => {
    const path = join(directory(), "artifact.json");
    writeFileSync(path, '{"ok":true}', { mode: 0o600 });

    expect(readBoundedEvidenceFile(path, 256 * 1024).toString("utf8"))
      .toBe('{"ok":true}');
  });

  it("rejects symlinks, hardlinks, empty files, and oversized files", () => {
    const root = directory();
    const target = join(root, "target.json");
    const symbolic = join(root, "symbolic.json");
    const hard = join(root, "hard.json");
    const empty = join(root, "empty.json");
    const oversized = join(root, "oversized.json");
    writeFileSync(target, "{}", { mode: 0o600 });
    symlinkSync(target, symbolic);
    linkSync(target, hard);
    writeFileSync(empty, "", { mode: 0o600 });
    writeFileSync(oversized, "123", { mode: 0o600 });

    for (const [path, maxBytes] of [
      [symbolic, 10],
      [target, 10],
      [hard, 10],
      [empty, 10],
      [oversized, 2],
    ] as const) {
      expect(() => readBoundedEvidenceFile(path, maxBytes))
        .toThrowError("bounded_evidence_file_invalid");
    }
  });

  it("rejects pathname replacement after the descriptor is opened", () => {
    const root = directory();
    const path = join(root, "artifact.json");
    const replacement = join(root, "replacement.json");
    writeFileSync(path, "original", { mode: 0o600 });
    writeFileSync(replacement, "replaced", { mode: 0o600 });

    expect(() => readBoundedEvidenceFile(path, 32, {
      afterInitialStat: () => renameSync(replacement, path),
    })).toThrowError("bounded_evidence_file_invalid");
  });

  it("rejects growth or replacement of the opened file after the first stat", () => {
    const root = directory();
    const grown = join(root, "grown.json");
    writeFileSync(grown, "{}", { mode: 0o600 });
    expect(() => readBoundedEvidenceFile(grown, 32, {
      afterInitialStat: () => appendFileSync(grown, "1234"),
    })).toThrowError("bounded_evidence_file_invalid");

    const truncated = join(root, "truncated.json");
    writeFileSync(truncated, "original", { mode: 0o600 });
    expect(() => readBoundedEvidenceFile(truncated, 32, {
      afterInitialStat: () => truncateSync(truncated, 1),
    })).toThrowError("bounded_evidence_file_invalid");
  });

  it("applies the same descriptor-stability checks on the async CLI path", async () => {
    const root = directory();
    const grown = join(root, "async-grown.json");
    writeFileSync(grown, "{}", { mode: 0o600 });
    await expect(readBoundedEvidenceFileAsync(grown, 32, {
      afterInitialStat: () => appendFileSync(grown, "1234"),
    })).rejects.toThrowError("bounded_evidence_file_invalid");

    const replaced = join(root, "async-replaced.json");
    const replacement = join(root, "async-replacement.json");
    writeFileSync(replaced, "original", { mode: 0o600 });
    writeFileSync(replacement, "replaced", { mode: 0o600 });
    await expect(readBoundedEvidenceFileAsync(replaced, 32, {
      afterInitialStat: () => renameSync(replacement, replaced),
    })).rejects.toThrowError("bounded_evidence_file_invalid");
  });

  it("does not expose a path or file content in failures", () => {
    const path = join(directory(), "secret-artifact.json");
    writeFileSync(path, "secret-value", { mode: 0o600 });
    try {
      readBoundedEvidenceFile(path, 2);
    } catch (error) {
      expect(String(error)).toBe("Error: bounded_evidence_file_invalid");
      expect(String(error)).not.toContain(path);
      expect(String(error)).not.toContain("secret-value");
    }
  });
});

import {
  linkSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  TYPESCRIPT_SDK_EVIDENCE_FILE_MAX_BYTES,
  readTypeScriptSdkEvidenceJson,
} from "./typescript-sdk-evidence-file-reader";

const ERROR = "typescript_sdk_evidence_file_invalid";
const temporaryDirectories: string[] = [];

function createTemporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "typescript-sdk-evidence-"));
  temporaryDirectories.push(directory);
  return directory;
}

function expectInvalid(path: string, maxBytes?: number): void {
  let thrown: unknown;
  try {
    readTypeScriptSdkEvidenceJson(path, maxBytes);
  } catch (error) {
    thrown = error;
  }

  expect(thrown).toEqual(new Error(ERROR));
  expect(String(thrown)).not.toContain(path);
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("readTypeScriptSdkEvidenceJson", () => {
  it("parses JSON from a bounded, single-link regular file", () => {
    const directory = createTemporaryDirectory();
    const path = join(directory, "release-plan.json");
    writeFileSync(path, '{"stage":"approved_for_offline_pack","count":2}');

    expect(readTypeScriptSdkEvidenceJson(path)).toEqual({
      stage: "approved_for_offline_pack",
      count: 2,
    });
  });

  it("supports a caller-supplied maximum size and rejects bytes above it", () => {
    const directory = createTemporaryDirectory();
    const exactPath = join(directory, "exact.json");
    const oversizedPath = join(directory, "oversized.json");
    writeFileSync(exactPath, "{}", { mode: 0o600 });
    writeFileSync(oversizedPath, '{"x":1}', { mode: 0o600 });

    expect(readTypeScriptSdkEvidenceJson(exactPath, 2)).toEqual({});
    expectInvalid(oversizedPath, 2);
    expect(TYPESCRIPT_SDK_EVIDENCE_FILE_MAX_BYTES).toBeGreaterThan(2);
  });

  it("rejects symbolic links without following them", () => {
    const directory = createTemporaryDirectory();
    const target = join(directory, "target.json");
    const link = join(directory, "link.json");
    writeFileSync(target, '{"secret":"must-not-leak"}');
    symlinkSync(target, link);

    expectInvalid(link);
  });

  it("rejects multiply-linked regular files", () => {
    const directory = createTemporaryDirectory();
    const original = join(directory, "original.json");
    const hardLink = join(directory, "hard-link.json");
    writeFileSync(original, "{}");
    linkSync(original, hardLink);

    expectInvalid(original);
    expectInvalid(hardLink);
  });

  it("rejects directories and empty files", () => {
    const directory = createTemporaryDirectory();
    const nestedDirectory = join(directory, "directory.json");
    const empty = join(directory, "empty.json");
    mkdirSync(nestedDirectory);
    writeFileSync(empty, "");

    expectInvalid(nestedDirectory);
    expectInvalid(empty);
  });

  it("rejects files larger than the default maximum", () => {
    const directory = createTemporaryDirectory();
    const path = join(directory, "oversized.json");
    writeFileSync(
      path,
      Buffer.alloc(TYPESCRIPT_SDK_EVIDENCE_FILE_MAX_BYTES + 1, 0x20),
    );

    expectInvalid(path);
  });

  it("uses one fixed non-echoing error for malformed JSON and invalid input", () => {
    const directory = createTemporaryDirectory();
    const path = join(directory, "sensitive-name.json");
    const sensitiveContents = "not-json-secret-value";
    writeFileSync(path, sensitiveContents);

    expectInvalid(path);
    expect(() => readTypeScriptSdkEvidenceJson("")).toThrowError(ERROR);
    expect(() => readTypeScriptSdkEvidenceJson(path, 0)).toThrowError(ERROR);

    for (const invoke of [
      () => readTypeScriptSdkEvidenceJson(path),
      () => readTypeScriptSdkEvidenceJson(""),
      () => readTypeScriptSdkEvidenceJson(path, 0),
    ]) {
      try {
        invoke();
      } catch (error) {
        expect(String(error)).toBe(`Error: ${ERROR}`);
        expect(String(error)).not.toContain(sensitiveContents);
        expect(String(error)).not.toContain(path);
      }
    }
  });
});

import {
  chmodSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { copyTypeScriptSdkStagingFiles } from "./typescript-sdk-staging-files";

const sandboxes: string[] = [];

function sandbox() {
  const root = mkdtempSync(join(tmpdir(), "typescript-sdk-staging-files-"));
  sandboxes.push(root);
  const sourcePackageDirectory = join(root, "source");
  const destinationDirectory = join(root, "staging");
  mkdirSync(join(sourcePackageDirectory, "dist", "generated"), {
    recursive: true,
  });
  mkdirSync(destinationDirectory, { mode: 0o755 });
  writeFileSync(join(sourcePackageDirectory, "README.md"), "# SDK\n");
  writeFileSync(join(sourcePackageDirectory, "dist", "index.js"), "export {};\n");
  writeFileSync(join(sourcePackageDirectory, "dist", "index.d.ts"), "export {};\n");
  writeFileSync(
    join(sourcePackageDirectory, "dist", "generated", "models.js"),
    "export const model = 'fixture';\n",
  );
  return { root, sourcePackageDirectory, destinationDirectory };
}

function stage(fixture: ReturnType<typeof sandbox>) {
  return copyTypeScriptSdkStagingFiles(
    fixture.sourcePackageDirectory,
    fixture.destinationDirectory,
  );
}

function sourceSnapshot(sourcePackageDirectory: string) {
  const paths = [
    "README.md",
    "dist/index.js",
    "dist/index.d.ts",
    "dist/generated/models.js",
  ] as const;
  return paths.map(relativePath => {
    const path = join(sourcePackageDirectory, relativePath);
    const metadata = statSync(path);
    return {
      relativePath,
      contents: readFileSync(path, "utf8"),
      mode: metadata.mode,
      mtimeMs: metadata.mtimeMs,
    };
  });
}

afterEach(() => {
  for (const root of sandboxes.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("copyTypeScriptSdkStagingFiles", () => {
  it("copies only README.md and regular dist files into a private destination without writing to source", () => {
    const fixture = sandbox();
    const before = sourceSnapshot(fixture.sourcePackageDirectory);

    const result = stage(fixture);

    expect(result).toEqual({
      file_count: 4,
      total_size_bytes:
        Buffer.byteLength("# SDK\n") +
        Buffer.byteLength("export {};\n") * 2 +
        Buffer.byteLength("export const model = 'fixture';\n"),
      relative_paths: [
        "README.md",
        "dist/generated/models.js",
        "dist/index.d.ts",
        "dist/index.js",
      ],
    });
    expect(statSync(fixture.destinationDirectory).mode & 0o777).toBe(0o700);
    expect(readFileSync(join(fixture.destinationDirectory, "README.md"), "utf8")).toBe(
      "# SDK\n",
    );
    expect(
      readFileSync(
        join(fixture.destinationDirectory, "dist", "generated", "models.js"),
        "utf8",
      ),
    ).toBe("export const model = 'fixture';\n");
    expect(lstatSync(join(fixture.destinationDirectory, "dist", "index.js")).isFile()).toBe(
      true,
    );
    expect(sourceSnapshot(fixture.sourcePackageDirectory)).toEqual(before);
  });

  it.each([
    ["README symlink", "README.md"],
    ["dist symlink", "dist/index.js"],
  ])("rejects a %s without copying it", (_label, relativePath) => {
    const fixture = sandbox();
    const path = join(fixture.sourcePackageDirectory, relativePath);
    const target = join(fixture.root, "outside.txt");
    writeFileSync(target, "outside\n");
    rmSync(path);
    symlinkSync(target, path);

    expect(() => stage(fixture)).toThrow();
    expect(readdirSync(fixture.destinationDirectory)).toEqual([]);
    expect(readFileSync(target, "utf8")).toBe("outside\n");
  });

  it("rejects multiply-linked source files without modifying either link", () => {
    const fixture = sandbox();
    const sourcePath = join(fixture.sourcePackageDirectory, "dist", "index.js");
    const otherLink = join(fixture.root, "other-index.js");
    linkSync(sourcePath, otherLink);

    expect(lstatSync(sourcePath).nlink).toBeGreaterThan(1);
    expect(() => stage(fixture)).toThrow();
    expect(readdirSync(fixture.destinationDirectory)).toEqual([]);
    expect(readFileSync(sourcePath, "utf8")).toBe("export {};\n");
    expect(readFileSync(otherLink, "utf8")).toBe("export {};\n");
  });

  it.each([
    ["source file", "src/index.ts"],
    ["source package metadata", "package.json"],
  ])("does not copy unrelated %s", (_label, relativePath) => {
    const fixture = sandbox();
    const unknownPath = join(fixture.sourcePackageDirectory, relativePath);
    mkdirSync(dirname(unknownPath), { recursive: true });
    writeFileSync(unknownPath, "must not be staged\n");

    stage(fixture);
    expect(existsSync(join(fixture.destinationDirectory, relativePath))).toBe(false);
  });

  it("rejects a destination inside the source tree before creating traversal output", () => {
    const fixture = sandbox();
    const nestedDestination = join(fixture.sourcePackageDirectory, "dist", "staging");
    mkdirSync(nestedDestination);

    expect(() =>
      copyTypeScriptSdkStagingFiles(
        fixture.sourcePackageDirectory,
        nestedDestination,
      ),
    ).toThrow();
    expect(readdirSync(nestedDestination)).toEqual([]);
  });

  it("fails closed on an existing output conflict without overwriting it", () => {
    const fixture = sandbox();
    const conflict = join(fixture.destinationDirectory, "README.md");
    writeFileSync(conflict, "keep me\n");
    chmodSync(conflict, 0o640);

    expect(() => stage(fixture)).toThrow();
    expect(readFileSync(conflict, "utf8")).toBe("keep me\n");
    expect(statSync(conflict).mode & 0o777).toBe(0o640);
    expect(existsSync(join(fixture.destinationDirectory, "dist"))).toBe(false);
  });

  it("removes partial output after a later copy failure but preserves the caller-owned destination", () => {
    const fixture = sandbox();
    const unsafe = join(fixture.sourcePackageDirectory, "dist", "zz-too-large.js");
    writeFileSync(unsafe, Buffer.alloc(8 * 1024 * 1024 + 1, 1));

    expect(() => stage(fixture)).toThrow();
    expect(existsSync(fixture.destinationDirectory)).toBe(true);
    expect(readdirSync(fixture.destinationDirectory)).toEqual([]);
    expect(readFileSync(join(fixture.sourcePackageDirectory, "README.md"), "utf8")).toBe(
      "# SDK\n",
    );
  });
});

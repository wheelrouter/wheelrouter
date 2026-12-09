import { gzipSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import {
  TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES,
  parseTypeScriptSdkTarball,
} from "./typescript-sdk-tarball-parser";
import { validateTypeScriptSdkTarballEntries } from "./typescript-sdk-tarball-entries";

type FixtureEntry = {
  path: string;
  contents?: Buffer;
  typeflag?: string;
  linkTarget?: string;
  sizeField?: string;
};

const BLOCK_SIZE = 512;
const USTAR_MAGIC = Buffer.from("ustar\0", "ascii");
const MANIFEST = Buffer.from('{"name":"@wheelrouter/ai-gateway","version":"1.0.0"}\n');

function writeString(block: Buffer, offset: number, length: number, value: string) {
  block.fill(0, offset, offset + length);
  block.write(value, offset, Math.min(length, Buffer.byteLength(value)), "ascii");
}

function octal(value: number, length: number): string {
  return value.toString(8).padStart(length - 1, "0") + "\0";
}

function tarEntry(entry: FixtureEntry): Buffer {
  const contents = entry.contents ?? Buffer.alloc(0);
  const header = Buffer.alloc(BLOCK_SIZE);
  writeString(header, 0, 100, entry.path);
  writeString(header, 100, 8, "0000644\0");
  writeString(header, 108, 8, "0000000\0");
  writeString(header, 116, 8, "0000000\0");
  writeString(header, 124, 12, entry.sizeField ?? octal(contents.length, 12));
  writeString(header, 136, 12, "00000000000\0");
  header.fill(0x20, 148, 156);
  writeString(header, 156, 1, entry.typeflag ?? "0");
  writeString(header, 157, 100, entry.linkTarget ?? "");
  USTAR_MAGIC.copy(header, 257);
  writeString(header, 263, 2, "00");
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  writeString(header, 148, 8, `${checksum.toString(8).padStart(6, "0")}\0 `);

  const padding = Buffer.alloc((BLOCK_SIZE - (contents.length % BLOCK_SIZE)) % BLOCK_SIZE);
  return Buffer.concat([header, contents, padding]);
}

function tar(entries: readonly FixtureEntry[], trailer?: Uint8Array): Buffer {
  return Buffer.concat([
    ...entries.map(tarEntry),
    trailer ? Buffer.from(trailer) : Buffer.alloc(BLOCK_SIZE * 2),
  ]);
}

function tgz(entries: readonly FixtureEntry[], trailer?: Uint8Array): Buffer {
  return Buffer.from(gzipSync(tar(entries, trailer), { level: 1 }));
}

function validEntries(): FixtureEntry[] {
  return [
    { path: "package/package.json", contents: MANIFEST },
    { path: "package/README.md", contents: Buffer.from("# SDK\n") },
    { path: "package/dist/index.js", contents: Buffer.from("export {};\n") },
    { path: "package/dist/index.d.ts", contents: Buffer.from("export {};\n") },
  ];
}

function expectIssue(input: Buffer, issue: unknown, limits?: { maxCompressedBytes?: number; maxUncompressedBytes?: number }) {
  const result = parseTypeScriptSdkTarball(input, limits);
  expect(result.ready).toBe(false);
  expect(result.issues).toContain(issue);
  expect(result.entries).toEqual([]);
  expect(result.package_manifest_bytes).toBeNull();
}

describe("parseTypeScriptSdkTarball", () => {
  it("parses a valid gzip-wrapped USTAR package and extracts manifest bytes from the same archive", () => {
    const result = parseTypeScriptSdkTarball(tgz(validEntries()));

    expect(result).toEqual({
      ready: true,
      issues: [],
      entries: [
        { path: "package/package.json", type: "file", size: MANIFEST.length, link_target: null },
        { path: "package/README.md", type: "file", size: 6, link_target: null },
        { path: "package/dist/index.js", type: "file", size: 11, link_target: null },
        { path: "package/dist/index.d.ts", type: "file", size: 11, link_target: null },
      ],
      package_manifest_bytes: MANIFEST,
    });
    expect(validateTypeScriptSdkTarballEntries(result.entries)).toEqual({ ready: true, issues: [] });
  });

  it("rejects a header checksum mismatch", () => {
    const archive = tar(validEntries());
    archive[0] ^= 1;
    expectIssue(gzipSync(archive), TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.headerChecksumInvalid);
  });

  it("rejects invalid USTAR magic", () => {
    const archive = tar(validEntries());
    archive.fill(0, 257, 263);
    expectIssue(gzipSync(archive), TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.headerMagicInvalid);
  });

  it.each(["0000000000x\0", "80000000000\0", "77777777777\0"])(
    "rejects malformed, base-256-like, or unsafe octal size %o",
    sizeField => {
      expectIssue(
        tgz([{ ...validEntries()[0], sizeField }, ...validEntries().slice(1)]),
        TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.entrySizeInvalid,
      );
    },
  );

  it("rejects truncated entry contents and padding", () => {
    const archive = tar(validEntries());
    expectIssue(
      gzipSync(archive.subarray(0, BLOCK_SIZE + MANIFEST.length)),
      TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.archiveTruncated,
    );
  });

  it("requires exactly two terminal zero blocks", () => {
    expectIssue(
      tgz(validEntries(), Buffer.alloc(BLOCK_SIZE)),
      TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.endMarkerInvalid,
    );
  });

  it("rejects trailing non-zero bytes after the two terminal blocks", () => {
    const trailer = Buffer.concat([Buffer.alloc(BLOCK_SIZE * 2), Buffer.from([1])]);
    expectIssue(tgz(validEntries(), trailer), TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.trailingDataInvalid);
  });

  it("rejects truncated or non-gzip input without leaking decompressor details", () => {
    const archive = tgz(validEntries());
    for (const input of [archive.subarray(0, archive.length - 4), Buffer.from("not-gzip")]) {
      const result = parseTypeScriptSdkTarball(input);
      expect(result.issues).toEqual([TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.gzipInvalid]);
      expect(JSON.stringify(result)).not.toMatch(/zlib|gzip header|unexpected end/iu);
    }
  });

  it.each([
    ["x", "pax-local"],
    ["g", "pax-global"],
    ["L", "gnu-long-name"],
    ["K", "gnu-long-link"],
    ["1", "hardlink"],
    ["2", "symlink"],
    ["3", "character-device"],
    ["4", "block-device"],
    ["5", "directory"],
    ["6", "fifo"],
    ["S", "gnu-sparse"],
  ])("rejects unsupported %s archive entry (%s)", (typeflag, _label) => {
    expectIssue(
      tgz([{ path: "package/unsafe", typeflag, linkTarget: "package/README.md" }, ...validEntries()]),
      TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.entryTypeInvalid,
    );
  });

  it("enforces a bounded compressed input before decompression", () => {
    const archive = tgz(validEntries());
    expectIssue(archive, TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.compressedSizeExceeded, {
      maxCompressedBytes: archive.length - 1,
    });
  });

  it("enforces a bounded uncompressed archive during decompression", () => {
    const archive = tgz(validEntries());
    const uncompressedLength = tar(validEntries()).length;
    expectIssue(archive, TYPESCRIPT_SDK_TARBALL_PARSER_ISSUES.uncompressedSizeExceeded, {
      maxUncompressedBytes: uncompressedLength - 1,
    });
  });
});

import { describe, expect, it, vi } from "vitest";

import { summarizeTypeScriptSdkArchiveEntries } from "./typescript-sdk-archive-summary";

type ArchiveEntry = {
  path: string;
  type: "file";
  size: number;
  link_target: null;
};

const file = (path: string, size: number): ArchiveEntry => ({
  path,
  type: "file",
  size,
  link_target: null,
});

const entries = (): ArchiveEntry[] => [
  file("package/package.json", 11),
  file("package/README.md", 7),
  file("package/dist/index.js", 5),
  file("package/dist/index.d.ts", 6),
  file("package/dist/Z.js", 3),
  file("package/dist/Z.d.ts", 4),
  file("package/dist/é.js", 8),
  file("package/dist/é.d.ts", 9),
];

const invalid = "typescript_sdk_archive_summary_invalid";

describe("summarizeTypeScriptSdkArchiveEntries", () => {
  it("uses UTF-8 byte ordering rather than locale ordering and returns the exact summary", () => {
    const localeCompare = vi
      .spyOn(String.prototype, "localeCompare")
      .mockImplementation(() => {
        throw new Error("locale ordering must not be consulted");
      });

    try {
      expect(summarizeTypeScriptSdkArchiveEntries(entries())).toEqual({
        entry_count: 8,
        total_size_bytes: 53,
        entries_digest: "46e29cb9af9f807d92e85386957d14b60c4de1bbffe582c1433cc34145c0392c",
      });
      expect(localeCompare).not.toHaveBeenCalled();
    } finally {
      localeCompare.mockRestore();
    }
  });

  it("is independent of the parser entry order", () => {
    const original = entries();
    const reordered = [
      original[6],
      original[2],
      original[0],
      original[7],
      original[4],
      original[1],
      original[5],
      original[3],
    ];

    expect(summarizeTypeScriptSdkArchiveEntries(reordered)).toEqual(
      summarizeTypeScriptSdkArchiveEntries(original),
    );
  });

  it("rejects array and entry proxies without exposing hostile errors", () => {
    const hostileArray = new Proxy(entries(), {
      getPrototypeOf() {
        throw new Error("array-secret");
      },
    });
    const hostileEntry = new Proxy(entries()[0], {
      ownKeys() {
        throw new Error("entry-secret");
      },
    });

    for (const input of [hostileArray, [hostileEntry, ...entries().slice(1)]]) {
      expect(() => summarizeTypeScriptSdkArchiveEntries(input)).toThrowError(invalid);
      try {
        summarizeTypeScriptSdkArchiveEntries(input);
      } catch (error) {
        expect(String(error)).not.toMatch(/array-secret|entry-secret/u);
      }
    }
  });

  it("rejects array and entry accessors without invoking them", () => {
    let arrayAccessorInvoked = false;
    const accessorArray = entries();
    Object.defineProperty(accessorArray, "0", {
      configurable: true,
      enumerable: true,
      get() {
        arrayAccessorInvoked = true;
        return file("package/package.json", 11);
      },
    });

    let entryAccessorInvoked = false;
    const accessorEntry = file("package/package.json", 11);
    Object.defineProperty(accessorEntry, "path", {
      configurable: true,
      enumerable: true,
      get() {
        entryAccessorInvoked = true;
        return "package/package.json";
      },
    });

    expect(() => summarizeTypeScriptSdkArchiveEntries(accessorArray)).toThrowError(invalid);
    expect(() =>
      summarizeTypeScriptSdkArchiveEntries([accessorEntry, ...entries().slice(1)]),
    ).toThrowError(invalid);
    expect(arrayAccessorInvoked).toBe(false);
    expect(entryAccessorInvoked).toBe(false);
  });

  it("rejects entries with missing, extra, inherited, or symbol fields", () => {
    const base = entries();
    const missing = { path: base[0].path, type: "file", size: base[0].size };
    const extra = { ...base[0], mode: 0o644 };
    const inherited = Object.assign(Object.create({ hidden: true }), base[0]);
    const symbol = { ...base[0], [Symbol("hidden")]: true };

    for (const replacement of [missing, extra, inherited, symbol]) {
      expect(() =>
        summarizeTypeScriptSdkArchiveEntries([replacement, ...base.slice(1)]),
      ).toThrowError(invalid);
    }
  });

  it("rejects duplicate and normalized-alias paths", () => {
    for (const duplicate of [
      file("package/dist/index.js", 5),
      file("package/dist/./index.js", 5),
    ]) {
      expect(() =>
        summarizeTypeScriptSdkArchiveEntries([...entries(), duplicate]),
      ).toThrowError(invalid);
    }
  });

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    "rejects invalid entry size %s",
    size => {
      const input = entries();
      input[0] = file("package/package.json", size);
      expect(() => summarizeTypeScriptSdkArchiveEntries(input)).toThrowError(invalid);
    },
  );

  it.each(["symlink", "hardlink", "directory", "fifo"])(
    "rejects non-regular entry type %s",
    type => {
      const input: unknown[] = entries();
      input[0] = { ...input[0] as ArchiveEntry, type };
      expect(() => summarizeTypeScriptSdkArchiveEntries(input)).toThrowError(invalid);
    },
  );

  it.each([
    "/package/package.json",
    "package/dist/../package.json",
    "package/dist/evil\\name.js",
    "package/dist/evil\u0000.js",
    "package/src/index.js",
  ])("rejects invalid archive path %o", path => {
    const input = entries();
    input[0] = file(path, 11);
    expect(() => summarizeTypeScriptSdkArchiveEntries(input)).toThrowError(invalid);
  });
});

import { describe, expect, it } from "vitest";

import {
  TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES,
  TYPESCRIPT_SDK_TARBALL_ENTRY_LIMITS,
  validateTypeScriptSdkTarballEntries,
} from "./typescript-sdk-tarball-entries";

type ArchiveEntry = {
  path: string;
  type: string;
  size: number;
  link_target: string | null;
};

const file = (path: string, size = 1): ArchiveEntry => ({
  path,
  type: "file",
  size,
  link_target: null,
});

const validEntries = (): ArchiveEntry[] => [
  file("package/package.json", 512),
  file("package/README.md", 1_024),
  file("package/dist/index.js", 2_048),
  file("package/dist/index.js.map", 3_072),
  file("package/dist/index.d.ts", 1_024),
  file("package/dist/index.d.ts.map", 1_536),
  file("package/dist/client.js", 2_048),
  file("package/dist/client.d.ts", 1_024),
];

describe("validateTypeScriptSdkTarballEntries", () => {
  it("accepts a bounded regular-file archive with the exact approved layout", () => {
    expect(validateTypeScriptSdkTarballEntries(validEntries())).toEqual({
      ready: true,
      issues: [],
    });
  });

  it.each([undefined, null, {}, "package/package.json", [file("package/package.json"), 1]])(
    "rejects a non-ordinary archive-entry array: %o",
    input => {
      expect(validateTypeScriptSdkTarballEntries(input).issues).toEqual([
        TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.entriesInvalid,
      ]);
    },
  );

  it("requires each entry to be an ordinary closed object with exact fields", () => {
    const missingField = { path: "package/package.json", type: "file", size: 1 };
    const extraField = { ...file("package/package.json"), mode: "0600" };
    const inherited = Object.assign(Object.create({ hidden: true }), file("package/package.json"));

    for (const entry of [missingField, extraField, inherited]) {
      const output = validateTypeScriptSdkTarballEntries([
        entry,
        ...validEntries().slice(1),
      ]);
      expect(output.issues).toEqual([
        TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.entriesInvalid,
      ]);
    }
  });

  it("rejects sparse or decorated arrays", () => {
    const sparse = new Array<ArchiveEntry>(1);
    const decorated = validEntries() as ArchiveEntry[] & { secret?: string };
    decorated.secret = "do-not-read";

    for (const input of [sparse, decorated]) {
      expect(validateTypeScriptSdkTarballEntries(input).issues).toEqual([
        TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.entriesInvalid,
      ]);
    }
  });

  it("rejects array and entry accessors without invoking them", () => {
    let arrayAccessorInvoked = false;
    const accessorArray = validEntries();
    Object.defineProperty(accessorArray, "0", {
      configurable: true,
      enumerable: true,
      get() {
        arrayAccessorInvoked = true;
        return file("package/package.json");
      },
    });

    let entryAccessorInvoked = false;
    const accessorEntry = file("package/package.json");
    Object.defineProperty(accessorEntry, "path", {
      configurable: true,
      enumerable: true,
      get() {
        entryAccessorInvoked = true;
        return "package/package.json";
      },
    });

    expect(validateTypeScriptSdkTarballEntries(accessorArray).issues).toEqual([
      TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.entriesInvalid,
    ]);
    expect(
      validateTypeScriptSdkTarballEntries([accessorEntry, ...validEntries().slice(1)])
        .issues,
    ).toEqual([TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.entriesInvalid]);
    expect(arrayAccessorInvoked).toBe(false);
    expect(entryAccessorInvoked).toBe(false);
  });

  it("fails closed on hostile array and entry proxies without echoing errors", () => {
    const hostileArray = new Proxy(validEntries(), {
      getPrototypeOf() {
        throw new Error("array-secret-value");
      },
    });
    const hostileEntry = new Proxy(file("package/package.json"), {
      ownKeys() {
        throw new Error("entry-secret-value");
      },
    });

    for (const input of [hostileArray, [hostileEntry, ...validEntries().slice(1)]]) {
      const output = validateTypeScriptSdkTarballEntries(input);
      expect(output.issues).toEqual([
        TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.entriesInvalid,
      ]);
      expect(JSON.stringify(output)).not.toMatch(/array-secret-value|entry-secret-value/u);
    }
  });

  it.each([
    "/package/package.json",
    "C:\\package\\package.json",
    "package/dist/evil\u0000.js",
    "package//dist/index.js",
    "package/./dist/index.js",
    "package/dist/../secret.js",
    "package/.env",
    "package/src/index.js",
    "package/test/index.js",
    "other/dist/index.js",
    "package/dist/index.ts",
    "package/package-lock.json",
  ])("rejects a path outside the exact approved package layout: %o", path => {
    const output = validateTypeScriptSdkTarballEntries([...validEntries(), file(path)]);
    expect(output.issues).toContain(TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.pathInvalid);
    expect(JSON.stringify(output)).not.toContain(path);
  });

  it("rejects duplicate normalized paths without echoing either spelling", () => {
    const canonical = "package/dist/feature.js";
    const alias = "package/dist/./feature.js";
    const output = validateTypeScriptSdkTarballEntries([
      ...validEntries(),
      file(canonical),
      file("package/dist/feature.d.ts"),
      file(alias),
    ]);

    expect(output.issues).toContain(TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.pathDuplicate);
    expect(JSON.stringify(output)).not.toContain(canonical);
    expect(JSON.stringify(output)).not.toContain(alias);
  });

  it.each(["package/package.json", "package/README.md", "package/dist/index.js", "package/dist/index.d.ts"])(
    "rejects an archive missing required file %s",
    missing => {
      const output = validateTypeScriptSdkTarballEntries(
        validEntries().filter(entry => entry.path !== missing),
      );
      expect(output.issues).toContain(
        TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.requiredFileMissing,
      );
    },
  );

  it("requires JavaScript and declaration files to be paired in both directions", () => {
    const jsOnly = validateTypeScriptSdkTarballEntries([
      ...validEntries(),
      file("package/dist/feature.js"),
    ]);
    const declarationOnly = validateTypeScriptSdkTarballEntries([
      ...validEntries(),
      file("package/dist/feature.d.ts"),
    ]);

    expect(jsOnly.issues).toContain(
      TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.runtimeDeclarationPairMissing,
    );
    expect(declarationOnly.issues).toContain(
      TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.runtimeDeclarationPairMissing,
    );
  });

  it.each(["symlink", "hardlink", "directory", "character-device", "block-device", "fifo"])(
    "rejects archive entry type %s",
    type => {
      const output = validateTypeScriptSdkTarballEntries([
        { ...file("package/dist/extra.js"), type },
        ...validEntries(),
      ]);
      expect(output.issues).toContain(
        TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.entryTypeInvalid,
      );
    },
  );

  it.each(["../secret", "/etc/passwd", "C:\\secret", "package/dist/evil\u0000.js"])(
    "rejects an unsafe link target without echoing it: %o",
    linkTarget => {
      const output = validateTypeScriptSdkTarballEntries([
        ...validEntries(),
        {
          path: "package/dist/feature.js",
          type: "symlink",
          size: 0,
          link_target: linkTarget,
        },
      ]);
      expect(output.issues).toContain(
        TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.linkTargetInvalid,
      );
      expect(JSON.stringify(output)).not.toContain(linkTarget);
    },
  );

  it("rejects a link target on a regular file", () => {
    const output = validateTypeScriptSdkTarballEntries([
      { ...file("package/package.json"), link_target: "package/README.md" },
      ...validEntries().slice(1),
    ]);
    expect(output.issues).toContain(
      TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.linkTargetInvalid,
    );
  });

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "1"])(
    "rejects invalid uncompressed size %o",
    size => {
      const output = validateTypeScriptSdkTarballEntries([
        { ...file("package/package.json"), size },
        ...validEntries().slice(1),
      ]);
      expect(output.issues).toContain(TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.sizeInvalid);
    },
  );

  it("rejects an archive above the maximum entry count", () => {
    const entries = validEntries();
    for (let index = entries.length; index <= TYPESCRIPT_SDK_TARBALL_ENTRY_LIMITS.maxEntryCount; index += 1) {
      entries.push(file(`package/dist/feature-${index}.js`));
      entries.push(file(`package/dist/feature-${index}.d.ts`));
    }

    expect(validateTypeScriptSdkTarballEntries(entries).issues).toContain(
      TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.entryCountExceeded,
    );
  });

  it("rejects a regular file above the per-file uncompressed-size limit", () => {
    const output = validateTypeScriptSdkTarballEntries([
      file(
        "package/package.json",
        TYPESCRIPT_SDK_TARBALL_ENTRY_LIMITS.maxFileSizeBytes + 1,
      ),
      ...validEntries().slice(1),
    ]);
    expect(output.issues).toContain(
      TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.fileSizeExceeded,
    );
  });

  it("rejects an archive above the total uncompressed-size limit", () => {
    const entries = validEntries();
    const boundedChunk = Math.min(
      TYPESCRIPT_SDK_TARBALL_ENTRY_LIMITS.maxFileSizeBytes,
      Math.ceil(TYPESCRIPT_SDK_TARBALL_ENTRY_LIMITS.maxTotalSizeBytes / 3),
    );
    for (let index = 0; index < 4; index += 1) {
      entries.push(file(`package/dist/large-${index}.js.map`, boundedChunk));
    }

    expect(validateTypeScriptSdkTarballEntries(entries).issues).toContain(
      TYPESCRIPT_SDK_TARBALL_ENTRY_ISSUES.totalSizeExceeded,
    );
  });

  it("returns deeply frozen fixed failures without echoing hostile input", () => {
    const secretPath = "package/private/operator-secret.txt";
    const allowed = validateTypeScriptSdkTarballEntries(validEntries());
    const denied = validateTypeScriptSdkTarballEntries([file(secretPath)]);

    for (const output of [allowed, denied]) {
      expect(Object.isFrozen(output)).toBe(true);
      expect(Object.isFrozen(output.issues)).toBe(true);
      for (const issue of output.issues) {
        expect(Object.isFrozen(issue)).toBe(true);
      }
    }
    expect(JSON.stringify(denied)).not.toContain(secretPath);
  });
});

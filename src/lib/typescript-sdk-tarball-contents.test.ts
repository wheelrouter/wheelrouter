import { describe, expect, it } from "vitest";

import {
  TYPESCRIPT_SDK_TARBALL_CONTENT_ISSUES,
  validateTypeScriptSdkTarballContents,
} from "./typescript-sdk-tarball-contents";

const validContents = [
  "package/package.json",
  "package/README.md",
  "package/dist/index.js",
  "package/dist/index.js.map",
  "package/dist/index.d.ts",
  "package/dist/index.d.ts.map",
  "package/dist/client.js",
  "package/dist/client.d.ts",
] as const;

describe("validateTypeScriptSdkTarballContents", () => {
  it("accepts only the approved complete package layout", () => {
    expect(validateTypeScriptSdkTarballContents([...validContents])).toEqual({
      ready: true,
      issues: [],
    });
  });

  it.each([undefined, null, {}, "package/package.json", ["package/package.json", 1]])(
    "rejects a non-ordinary string array: %o",
    input => {
      expect(validateTypeScriptSdkTarballContents(input).issues).toEqual([
        TYPESCRIPT_SDK_TARBALL_CONTENT_ISSUES.contentsInvalid,
      ]);
    },
  );

  it("rejects sparse arrays and additional properties", () => {
    const sparse = new Array<string>(1);
    const decorated = [...validContents] as string[] & { secret?: string };
    decorated.secret = "do-not-read";

    for (const input of [sparse, decorated]) {
      expect(validateTypeScriptSdkTarballContents(input).issues).toEqual([
        TYPESCRIPT_SDK_TARBALL_CONTENT_ISSUES.contentsInvalid,
      ]);
    }
  });

  it("rejects accessors without invoking them", () => {
    let invoked = false;
    const input = [...validContents];
    Object.defineProperty(input, "0", {
      configurable: true,
      enumerable: true,
      get() {
        invoked = true;
        return "package/package.json";
      },
    });

    expect(validateTypeScriptSdkTarballContents(input).issues).toEqual([
      TYPESCRIPT_SDK_TARBALL_CONTENT_ISSUES.contentsInvalid,
    ]);
    expect(invoked).toBe(false);
  });

  it("fails closed when a hostile proxy throws", () => {
    const input = new Proxy([...validContents], {
      getPrototypeOf() {
        throw new Error("secret-proxy-value");
      },
    });

    const output = validateTypeScriptSdkTarballContents(input);
    expect(output.issues).toEqual([TYPESCRIPT_SDK_TARBALL_CONTENT_ISSUES.contentsInvalid]);
    expect(JSON.stringify(output)).not.toContain("secret-proxy-value");
  });

  it.each([
    "/package/package.json",
    "C:\\package\\package.json",
    "package/dist/evil\u0000.js",
    "package//dist/index.js",
    "package/./dist/index.js",
    "package/dist/../secret.js",
    "package/.env",
    "package/secret/token.js",
    "package/src/index.js",
    "package/test/index.js",
    "other/dist/index.js",
    "package/dist/index.ts",
  ])("rejects malicious or non-publishable path %o", path => {
    const output = validateTypeScriptSdkTarballContents([...validContents, path]);
    expect(output.issues).toContain(TYPESCRIPT_SDK_TARBALL_CONTENT_ISSUES.pathInvalid);
    expect(JSON.stringify(output)).not.toContain(path);
  });

  it("rejects duplicate entries without echoing them", () => {
    const duplicate = "package/dist/secret.js";
    const output = validateTypeScriptSdkTarballContents([
      ...validContents,
      duplicate,
      "package/dist/secret.d.ts",
      duplicate,
    ]);

    expect(output.issues).toContain(TYPESCRIPT_SDK_TARBALL_CONTENT_ISSUES.pathDuplicate);
    expect(JSON.stringify(output)).not.toContain(duplicate);
  });

  it.each([
    "package/package.json",
    "package/README.md",
    "package/dist/index.js",
    "package/dist/index.d.ts",
  ])("rejects missing required file %s", missing => {
    const output = validateTypeScriptSdkTarballContents(
      validContents.filter(path => path !== missing),
    );
    expect(output.issues).toContain(
      TYPESCRIPT_SDK_TARBALL_CONTENT_ISSUES.requiredFileMissing,
    );
  });

  it("requires a declaration for every JavaScript file", () => {
    const output = validateTypeScriptSdkTarballContents([
      ...validContents,
      "package/dist/nested/feature.js",
    ]);
    expect(output.issues).toContain(TYPESCRIPT_SDK_TARBALL_CONTENT_ISSUES.declarationMissing);
  });

  it("returns deeply frozen results with fixed, non-echoing issues", () => {
    const allowed = validateTypeScriptSdkTarballContents([...validContents]);
    const denied = validateTypeScriptSdkTarballContents(["secret/.env"]);

    for (const output of [allowed, denied]) {
      expect(Object.isFrozen(output)).toBe(true);
      expect(Object.isFrozen(output.issues)).toBe(true);
      for (const issue of output.issues) {
        expect(Object.isFrozen(issue)).toBe(true);
      }
    }
    expect(JSON.stringify(denied)).not.toContain("secret/.env");
  });
});

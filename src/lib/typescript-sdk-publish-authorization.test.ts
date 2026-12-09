import { describe, expect, it } from "vitest";

import {
  evaluateTypeScriptSdkPublishAuthorization,
  TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS,
  TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_VALUE,
  TYPESCRIPT_SDK_PUBLISH_PACKAGE,
  TYPESCRIPT_SDK_PUBLISH_REGISTRY,
} from "./typescript-sdk-publish-authorization";

const sha256 = "a".repeat(64);

function evaluate(
  overrides: Partial<Parameters<typeof evaluateTypeScriptSdkPublishAuthorization>[0]> = {},
) {
  return evaluateTypeScriptSdkPublishAuthorization({
    authorization: TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_VALUE,
    actualPackage: TYPESCRIPT_SDK_PUBLISH_PACKAGE,
    actualVersion: "1.2.3",
    expectedPackage: TYPESCRIPT_SDK_PUBLISH_PACKAGE,
    expectedVersion: "1.2.3",
    registry: TYPESCRIPT_SDK_PUBLISH_REGISTRY,
    distTag: "latest",
    actualSha256: sha256,
    expectedSha256: sha256,
    ...overrides,
  });
}

describe("evaluateTypeScriptSdkPublishAuthorization", () => {
  it("allows an exact approved publish target", () => {
    expect(evaluate()).toEqual({ allowed: true, blocker: null });
  });

  it.each([undefined, null, "", "wrong", " publish-approved-typescript-sdk "])(
    "fails closed without the exact authorization token: %s",
    authorization => {
      expect(evaluate({ authorization }).blocker).toBe(
        TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS.authorizationRequired,
      );
    },
  );

  it.each([
    { actualPackage: "wheelrouter-sdk", expectedPackage: "wheelrouter-sdk" },
    { actualPackage: "@other/sdk", expectedPackage: "@other/sdk" },
    { actualPackage: "@wheelrouter/sdk ", expectedPackage: "@wheelrouter/sdk " },
  ])("rejects a package outside the approved target: %o", overrides => {
    expect(evaluate(overrides).blocker).toBe(
      TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS.packageInvalid,
    );
  });

  it("rejects different expected and actual package names", () => {
    expect(evaluate({ actualPackage: "@other/sdk" }).blocker).toBe(
      TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS.packageMismatch,
    );
  });

  it.each([
    undefined,
    null,
    "",
    "0.0.0",
    "1",
    "1.2",
    "01.2.3",
    "1.02.3",
    "1.2.03",
    "v1.2.3",
    "1.2.3 ",
    "1.2.3-01",
  ])("rejects an invalid or placeholder actual version: %s", actualVersion => {
    expect(evaluate({ actualVersion }).blocker).toBe(
      TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS.versionInvalid,
    );
  });

  it("rejects different expected and actual versions", () => {
    expect(evaluate({ expectedVersion: "1.2.4" }).blocker).toBe(
      TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS.versionMismatch,
    );
  });

  it.each(["1.2.3-alpha.1", "1.2.3+build.7", "2.0.0-rc.1+build.9"])(
    "accepts valid semantic version %s",
    version => {
      expect(evaluate({ actualVersion: version, expectedVersion: version }).allowed).toBe(true);
    },
  );

  it.each([
    undefined,
    null,
    "",
    "https://registry.npmjs.org",
    "https://registry.example.com/",
    " https://registry.npmjs.org/",
  ])("rejects a registry other than the exact approved registry: %s", registry => {
    expect(evaluate({ registry }).blocker).toBe(
      TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS.registryInvalid,
    );
  });

  it.each(["latest", "next", "canary-1", "release_2026.09"])(
    "accepts npm-safe dist-tag %s",
    distTag => {
      expect(evaluate({ distTag }).allowed).toBe(true);
    },
  );

  it.each([
    undefined,
    null,
    "",
    ".hidden",
    "has space",
    "next/tag",
    "next%2f",
    "1.2.3",
  ])(
    "rejects an absent or unsafe dist-tag: %s",
    distTag => {
      expect(evaluate({ distTag }).blocker).toBe(
        TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS.distTagInvalid,
      );
    },
  );

  it.each([
    { actualSha256: undefined },
    { expectedSha256: null },
    { actualSha256: "a".repeat(63) },
    { actualSha256: "A".repeat(64) },
    { expectedSha256: "g".repeat(64) },
  ])("rejects invalid lowercase SHA-256 digests: %o", overrides => {
    expect(evaluate(overrides).blocker).toBe(
      TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS.sha256Invalid,
    );
  });

  it("rejects different expected and actual SHA-256 digests", () => {
    expect(evaluate({ expectedSha256: "b".repeat(64) }).blocker).toBe(
      TYPESCRIPT_SDK_PUBLISH_AUTHORIZATION_BLOCKERS.sha256Mismatch,
    );
  });

  it("returns frozen results and fixed frozen blockers", () => {
    const allowed = evaluate();
    const denied = evaluate({ authorization: undefined });

    expect(Object.isFrozen(allowed)).toBe(true);
    expect(Object.isFrozen(denied)).toBe(true);
    expect(Object.isFrozen(denied.blocker)).toBe(true);
  });

  it("never returns or serializes caller input", () => {
    const secretInputs = {
      authorization: "secret-authorization",
      actualPackage: "secret-package",
      actualVersion: "secret-version",
      expectedPackage: "secret-expected-package",
      expectedVersion: "secret-expected-version",
      registry: "https://secret-registry.invalid/",
      distTag: "secret-tag",
      actualSha256: "secret-actual-digest",
      expectedSha256: "secret-expected-digest",
    };
    const serialized = JSON.stringify(evaluate(secretInputs));

    for (const value of Object.values(secretInputs)) {
      expect(serialized).not.toContain(value);
    }
  });
});

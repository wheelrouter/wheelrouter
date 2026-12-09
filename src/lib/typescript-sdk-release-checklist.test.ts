import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const checklist = readFileSync(
  new URL("../../docs/sdk/typescript-release-checklist.md", import.meta.url),
  "utf8",
);
const normalizedChecklist = checklist.replace(/\s+/g, " ");

describe("TypeScript SDK release checklist contract", () => {
  it("keeps publication explicitly user-authorized and the preview blocked", () => {
    expect(normalizedChecklist).toContain(
      "Publishing requires explicit user authorization in the current task",
    );
    expect(normalizedChecklist).toContain(
      "The current private `0.0.0` package is not publishable.",
    );
    expect(normalizedChecklist).toContain(
      "Reconfirm explicit user authorization immediately before the publishing command.",
    );
  });

  it("requires version, changelog, migration, build, test, and type evidence", () => {
    expect(normalizedChecklist).toContain("non-placeholder semantic version");
    expect(normalizedChecklist).toContain("Update the changelog");
    expect(normalizedChecklist).toContain("Add migration notes");
    expect(normalizedChecklist).toContain("clean package build");
    expect(normalizedChecklist).toContain("focused SDK tests");
    expect(normalizedChecklist).toContain("TypeScript checks");
  });

  it("requires an offline artifact inspection with a strict leakage boundary", () => {
    expect(normalizedChecklist).toContain("offline/dry-run tarball");
    expect(normalizedChecklist).toContain(
      "do not contact or upload to a registry",
    );
    expect(normalizedChecklist).toContain(
      "no secrets, credentials, `.env` files, source files, tests, fixtures",
    );
    expect(normalizedChecklist).toContain("network access disabled");
  });

  it("requires verified registry identity, ownership, authentication, and provenance", () => {
    expect(normalizedChecklist).toContain("Verify the intended npm registry");
    expect(normalizedChecklist).toContain(
      "Verify the authenticated npm identity",
    );
    expect(normalizedChecklist).toContain(
      "approved ownership or publish permission",
    );
    expect(normalizedChecklist).toContain("two-factor authentication (2FA)");
    expect(normalizedChecklist).toContain("provenance enabled");
  });

  it("keeps rollback, deprecation, and immutable-version planning mandatory", () => {
    expect(normalizedChecklist).toContain("Rollback and deprecation plan");
    expect(normalizedChecklist).toContain(
      "mark the affected version deprecated",
    );
    expect(normalizedChecklist).toContain("Do not overwrite or silently reuse");
    expect(normalizedChecklist).toContain(
      "separate explicit user authorization",
    );
  });
});

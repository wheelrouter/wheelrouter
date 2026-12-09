import { describe, expect, it } from "vitest";

import { getApiKeyLifecycleKind } from "./api-key-lifecycle";

const now = Date.parse("2026-09-23T00:00:00.000Z");

describe("API key lifecycle display", () => {
  it("distinguishes active, expired, and reversibly disabled keys", () => {
    expect(
      getApiKeyLifecycleKind({ disabledAt: null, expiresAt: null }, now),
    ).toBe("active");
    expect(
      getApiKeyLifecycleKind(
        { disabledAt: null, expiresAt: "2026-09-23T00:00:00.000Z" },
        now,
      ),
    ).toBe("expired");
    expect(
      getApiKeyLifecycleKind(
        {
          disabledAt: "2026-09-22T20:00:00.000Z",
          expiresAt: "2026-09-24T00:00:00.000Z",
        },
        now,
      ),
    ).toBe("disabled");
  });
});

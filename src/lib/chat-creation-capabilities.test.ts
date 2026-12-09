import { describe, expect, it } from "vitest";

import { getChatCreationCapabilities } from "#/lib/chat-creation-capabilities";

describe("chat creation capabilities", () => {
  it("reports the existing image contract without claiming it is executable", () => {
    expect(getChatCreationCapabilities().imageGeneration).toEqual({
      available: false,
      endpoint: "/images",
      reasonCode: "image_adapter_unconfigured",
      reason: expect.stringContaining("has not certified a production image adapter"),
      requirements: [
        "production_image_adapter",
        "image_pricing",
        "image_usage_ledger",
      ],
      status: "planned",
    });
  });

  it("does not invent an artifact endpoint before a runtime exists", () => {
    expect(getChatCreationCapabilities().artifactCreation).toEqual({
      available: false,
      endpoint: null,
      reasonCode: "artifact_runtime_unconfigured",
      reason: expect.stringContaining("no artifact runtime"),
      requirements: [
        "artifact_runtime",
        "artifact_persistence",
        "trusted_artifact_download",
      ],
      status: "unavailable",
    });
  });
});

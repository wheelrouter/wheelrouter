import { describe, expect, it } from "vitest";

import {
  buildGatewayCliChatCapabilitiesPath,
  parseGatewayCliChatCapabilitiesResponse,
} from "./gateway-cli-chat-capabilities";

function validResponse() {
  return {
    artifactCreation: {
      available: false,
      endpoint: null,
      reason: "Artifact runtime details must not cross the CLI boundary.",
      reasonCode: "artifact_runtime_unconfigured",
      requirements: [
        "artifact_runtime",
        "artifact_persistence",
        "trusted_artifact_download",
      ],
      status: "unavailable",
    },
    imageGeneration: {
      available: false,
      endpoint: "/images",
      reason: "Image adapter details must not cross the CLI boundary.",
      reasonCode: "image_adapter_unconfigured",
      requirements: [
        "production_image_adapter",
        "image_pricing",
        "image_usage_ledger",
      ],
      status: "planned",
    },
    object: "chat_creation_capabilities",
  };
}

describe("gateway CLI chat capabilities", () => {
  it("targets the authenticated read-only capabilities endpoint", () => {
    expect(buildGatewayCliChatCapabilitiesPath()).toBe(
      "/api/chat/capabilities",
    );
  });

  it("returns a deeply frozen allowlisted summary without free-text reasons", () => {
    const input = validResponse();
    const result = parseGatewayCliChatCapabilitiesResponse({
      ...input,
      internal: { rawError: "credential leaked" },
    });

    expect(result).toEqual({
      artifactCreation: {
        available: false,
        endpoint: null,
        reasonCode: "artifact_runtime_unconfigured",
        requirements: [
          "artifact_runtime",
          "artifact_persistence",
          "trusted_artifact_download",
        ],
        status: "unavailable",
      },
      imageGeneration: {
        available: false,
        endpoint: "/images",
        reasonCode: "image_adapter_unconfigured",
        requirements: [
          "production_image_adapter",
          "image_pricing",
          "image_usage_ledger",
        ],
        status: "planned",
      },
      object: "chat_creation_capabilities",
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.artifactCreation)).toBe(true);
    expect(Object.isFrozen(result.artifactCreation.requirements)).toBe(true);
    expect(Object.isFrozen(result.imageGeneration)).toBe(true);
    expect(Object.isFrozen(result.imageGeneration.requirements)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/reason\"|rawError|credential/i);
  });

  it("enforces the current unavailable contract and capability-specific enums", () => {
    for (const mutate of [
      (input: ReturnType<typeof validResponse>) => {
        input.imageGeneration.available = true;
      },
      (input: ReturnType<typeof validResponse>) => {
        input.artifactCreation.available = true;
      },
      (input: ReturnType<typeof validResponse>) => {
        input.imageGeneration.endpoint = "/v1/images";
      },
      (input: ReturnType<typeof validResponse>) => {
        Object.defineProperty(input.artifactCreation, "endpoint", {
          value: "/artifacts",
        });
      },
      (input: ReturnType<typeof validResponse>) => {
        input.imageGeneration.reasonCode = "artifact_runtime_unconfigured";
      },
      (input: ReturnType<typeof validResponse>) => {
        input.artifactCreation.status = "planned";
      },
    ]) {
      const input = validResponse();
      mutate(input);
      expect(() => parseGatewayCliChatCapabilitiesResponse(input)).toThrow(
        "Invalid chat capabilities response",
      );
    }
  });

  it("accepts bounded requirement subsets but rejects unsafe requirement arrays", () => {
    const subset = validResponse();
    subset.imageGeneration.requirements = ["image_pricing"];
    expect(
      parseGatewayCliChatCapabilitiesResponse(subset).imageGeneration
        .requirements,
    ).toEqual(["image_pricing"]);

    for (const requirements of [
      ["unknown_requirement"],
      ["image_pricing", "image_pricing"],
      ["x".repeat(65)],
      new Array(9).fill("image_pricing"),
      new Array(1),
    ]) {
      const input = validResponse();
      input.imageGeneration.requirements = requirements;
      expect(() => parseGatewayCliChatCapabilitiesResponse(input)).toThrow(
        "Invalid chat capabilities response",
      );
    }
  });

  it("rejects proxies at every structured boundary", () => {
    expect(() =>
      parseGatewayCliChatCapabilitiesResponse(
        new Proxy(validResponse(), {}),
      ),
    ).toThrow("Invalid chat capabilities response");

    for (const field of ["artifactCreation", "imageGeneration"] as const) {
      const capability = validResponse();
      Object.defineProperty(capability, field, {
        value: new Proxy(capability[field], {}),
      });
      expect(() => parseGatewayCliChatCapabilitiesResponse(capability)).toThrow(
        "Invalid chat capabilities response",
      );

      const requirements = validResponse();
      requirements[field].requirements = new Proxy(
        requirements[field].requirements,
        {},
      );
      expect(() =>
        parseGatewayCliChatCapabilitiesResponse(requirements),
      ).toThrow("Invalid chat capabilities response");
    }
  });

  it("rejects accessors without executing getters", () => {
    for (const location of [
      "envelope",
      "artifactCreation",
      "imageGeneration",
      "requirements",
    ] as const) {
      const input = validResponse();
      const target =
        location === "envelope"
          ? input
          : location === "requirements"
            ? input.imageGeneration.requirements
            : input[location];
      let getterCalls = 0;
      Object.defineProperty(target, "hostile", {
        enumerable: true,
        get() {
          getterCalls += 1;
          return "raw secret error";
        },
      });

      expect(() => parseGatewayCliChatCapabilitiesResponse(input)).toThrow(
        "Invalid chat capabilities response",
      );
      expect(getterCalls).toBe(0);
    }
  });

  it.each([
    null,
    [],
    {},
    { ...validResponse(), object: "capabilities" },
  ])("rejects an invalid top-level response", (input) => {
    expect(() => parseGatewayCliChatCapabilitiesResponse(input)).toThrowError(
      new TypeError("Invalid chat capabilities response"),
    );
  });
});

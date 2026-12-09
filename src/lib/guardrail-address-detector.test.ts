import { describe, expect, it } from "vitest";

import { containsGuardrailAddress } from "#/lib/guardrail-address-detector";

describe("containsGuardrailAddress", () => {
  it.each([
    "Ship it to 123 Main Street today.",
    "Office: 1600 Pennsylvania Avenue NW.",
    "Forward mail to 10 O'Connor Rd.",
    "Meet at 42 West 42nd St at noon.",
    "The warehouse is at 500 Martin Luther King Jr Boulevard.",
    "Use 8 Pine Tree-Lined Lane, not the billing contact.",
  ])("detects a clear US street address in %#", (input) => {
    expect(containsGuardrailAddress(input)).toBe(true);
  });

  it.each([
    "",
    "   ",
    "Main Street has no house number.",
    "123 Main has no recognized suffix.",
    "123 Main Building",
    "123 One Two Three Four Five Six Street",
    "server 192.168.1.1",
    "release v1.2.3",
    "version 2 Main Street",
    "version v 2 Main Street",
    "value 3.14159",
    "release 1.2 Main Street",
    "v2 Main Street",
  ])("rejects an incomplete or ambiguous candidate in %#", (input) => {
    expect(containsGuardrailAddress(input)).toBe(false);
  });

  it("returns only a boolean result", () => {
    const sensitiveAddress = "742 Evergreen Terrace";

    expect(containsGuardrailAddress(sensitiveAddress)).toBe(true);
    expect(typeof containsGuardrailAddress(sensitiveAddress)).toBe("boolean");
  });

  it("fails closed without scanning oversized input", () => {
    expect(containsGuardrailAddress("x".repeat(65_537))).toBe(true);
  });
});

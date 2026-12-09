import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { resolveCreditPromo } from "./credit-promo-config";
const entry = {
  sha256: createHash("sha256").update("TEST-12345678").digest("hex"),
  amountMicroUsd: 5000000,
  environment: "test",
  expiresAt: "2027-01-01T00:00:00Z",
  email: "fixture@example.invalid",
};
const now = Date.parse("2026-09-13T00:00:00Z");
it("matches a normalized code only for its intended identity and payment environment", () => {
  expect(
    resolveCreditPromo(
      " test-12345678 ",
      JSON.stringify([entry]),
      "test",
      entry.email,
      now,
    )?.amountMicroUsd,
  ).toBe(5000000);
  expect(
    resolveCreditPromo(
      "test-12345678",
      JSON.stringify([entry]),
      "live",
      entry.email,
      now,
    ),
  ).toBeNull();
  expect(
    resolveCreditPromo(
      "test-12345678",
      JSON.stringify([entry]),
      "test",
      "other@example.invalid",
      now,
    ),
  ).toBeNull();
});
it("rejects expired, malformed and non-positive credit definitions", () => {
  for (const config of [
    "bad json",
    JSON.stringify([{ ...entry, expiresAt: "2020-01-01T00:00:00Z" }]),
    JSON.stringify([{ ...entry, amountMicroUsd: -1 }]),
  ])
    expect(
      resolveCreditPromo("test-12345678", config, "test", entry.email, now),
    ).toBeNull();
});

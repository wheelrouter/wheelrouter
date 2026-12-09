import { describe, expect, it } from "vitest";

import { settleNonStreamingUsageBilling } from "#/lib/credits.server";
import { captureUsageBillingTerms } from "#/lib/inference-billing/usage-billing-terms";

function createTerms(input?: {
  authorizedPlatformChargeMicroUsd?: number;
  fundingSource?:
    | { kind: "platform"; provider: "openai" }
    | { credentialId: string; kind: "byok"; provider: "openai" };
}) {
  return captureUsageBillingTerms({
    authorizedPlatformChargeMicroUsd:
      input?.authorizedPlatformChargeMicroUsd ?? 1_000,
    fundingSource: input?.fundingSource ?? {
      kind: "platform",
      provider: "openai",
    },
    identity: {
      apiKeyId: "api-key-a",
      gatewayRequestId: "request-a",
      generationId: "generation-a",
      surface: "chat",
      userId: "no-database-call-expected",
      workspaceId: "workspace-a",
    },
    price: {
      id: "fixture-price-2026-09-10",
      modelId: "openai/test-model",
      platformChargePricing: {
        inputPerMillionUsd: 2,
        outputPerMillionUsd: 4,
      },
      provider: "openai",
      upstreamPricing: {
        inputPerMillionUsd: 1,
        outputPerMillionUsd: 2,
      },
    },
  });
}

const baseUsage = {
  completionTokens: 10,
  isByok: false,
  model: "openai/test-model",
  promptTokens: 100,
  provider: "openai",
  statusCode: 200,
  streamed: false,
  userId: "no-database-call-expected",
  apiKeyId: "api-key-a",
  id: "generation-a",
  workspaceId: "workspace-a",
} as const;

describe("non-streaming billing terms at the settlement seam", () => {
  it("rejects a charge above the authorization before opening a transaction", async () => {
    await expect(
      settleNonStreamingUsageBilling({
        billingTerms: createTerms({
          authorizedPlatformChargeMicroUsd: 239,
        }),
        description: "authorization contract",
        usage: baseUsage,
      }),
    ).rejects.toMatchObject({
      code: "platform_charge_authorization_exceeded",
    });
  });

  it("rejects a BYOK funding mismatch before opening a transaction", async () => {
    await expect(
      settleNonStreamingUsageBilling({
        billingTerms: createTerms({
          fundingSource: {
            credentialId: "credential-a",
            kind: "byok",
            provider: "openai",
          },
        }),
        description: "funding source contract",
        usage: {
          ...baseUsage,
          byokCredentialId: "credential-b",
          isByok: true,
        },
      }),
    ).rejects.toThrow("BYOK billing terms do not match usage credentials.");
  });

  it("does not store a BYOK platform fee in the existing combined cost field", async () => {
    await expect(
      settleNonStreamingUsageBilling({
        billingTerms: createTerms({
          fundingSource: {
            credentialId: "credential-a",
            kind: "byok",
            provider: "openai",
          },
        }),
        description: "BYOK platform charge contract",
        usage: {
          ...baseUsage,
          byokCredentialId: "credential-a",
          isByok: true,
        },
      }),
    ).rejects.toThrow(
      "BYOK platform charges require separate provider cost and customer charge persistence.",
    );
  });

  it("rejects a generation or owner mismatch before opening a transaction", async () => {
    await expect(
      settleNonStreamingUsageBilling({
        billingTerms: createTerms(),
        description: "identity contract",
        usage: { ...baseUsage, id: "generation-b" },
      }),
    ).rejects.toThrow(
      "Billing generation does not match usage generation.",
    );

    await expect(
      settleNonStreamingUsageBilling({
        billingTerms: createTerms(),
        description: "ownership contract",
        usage: { ...baseUsage, workspaceId: "workspace-b" },
      }),
    ).rejects.toThrow("Billing ownership does not match usage ownership.");
  });
});

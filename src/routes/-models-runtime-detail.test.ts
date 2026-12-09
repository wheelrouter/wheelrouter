import { describe, expect, it } from "vitest";

import type { GatewayModel } from "#/lib/ai/models";
import {
  findEvidenceBackedCallableModel,
  findExactCallableModel,
  parseOfficialModelDetail,
} from "#/routes/models/$provider/$model";

const runtimeModel = {
  billingMode: "external_byok",
  capabilities: {
    contextWindow: 32_768,
    input: ["text"],
    output: ["text"],
    quantization: "unknown",
  },
  categories: ["text"],
  id: "fixture/runtime-model",
  name: "Runtime model",
  ownedBy: "fixture",
  pricing: {
    inputPerMillionUsd: 0.25,
    outputPerMillionUsd: 0.5,
  },
  provider: "openrouter",
  supportedParameters: ["stream", "tools"],
  upstreamModel: "fixture/runtime-model",
} satisfies GatewayModel;

describe("runtime model detail lookup", () => {
  it("resolves an exact session-only callable model", () => {
    expect(
      findExactCallableModel([runtimeModel], "fixture/runtime-model"),
    ).toEqual(runtimeModel);
  });

  it("does not infer a runtime detail from provider or upstream similarity", () => {
    expect(
      findExactCallableModel([runtimeModel], "fixture/runtime"),
    ).toBeNull();
    expect(
      findExactCallableModel([runtimeModel], "openrouter/runtime-model"),
    ).toBeNull();
  });

  it("does not promote a static or evidence-less detail to callable", () => {
    expect(
      findEvidenceBackedCallableModel(
        {
          catalogContract: null,
          data: [runtimeModel],
          source: "local",
          workspaceId: null,
        },
        runtimeModel.id,
      ),
    ).toBeNull();
  });
});

describe("official model description facts", () => {
  it("keeps resolved text and summary state without exposing its source", () => {
    const detail = parseOfficialModelDetail({
      data: {
        descriptionFact: {
          description: "  Full provider-published model description.  ",
          isSummary: false,
          source: "competitor-page",
        },
        endpointsAvailable: false,
        imageEndpointsAvailable: true,
      },
      fetchedAt: "2026-07-17T12:00:00.000Z",
    });

    expect(detail.descriptionFact).toEqual({
      description: "Full provider-published model description.",
      isSummary: false,
    });
    expect(detail.descriptionFact).not.toHaveProperty("source");
    expect(detail.endpointsAvailable).toBe(false);
    expect(detail.imageEndpointsAvailable).toBe(true);
  });

  it("defaults missing availability facts to unavailable", () => {
    const detail = parseOfficialModelDetail({
      data: {
        descriptionFact: {
          description: "   ",
          isSummary: true,
        },
      },
    });

    expect(detail.descriptionFact).toBeNull();
    expect(detail.endpointsAvailable).toBe(false);
    expect(detail.imageEndpointsAvailable).toBe(false);
  });
});

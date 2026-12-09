import { describe, expect, it } from "vitest";

import {
  createDiscoveredModelEvidence,
  createEligibleModelEvidence,
  parseModelCatalogEvidence,
} from "#/lib/ai/model-catalog-evidence";

it('records native provider visibility as eligibility, never a successful inference', () => {
  const evidence = createEligibleModelEvidence({
    observedAt: '2026-10-31T00:00:00.000Z',
    source: 'openai_user_catalog',
    workspaceId: 'workspace-1',
  })
  expect(evidence.eligible?.source).toBe('openai_user_catalog')
  expect(evidence.tier).toBe('eligible')
  expect(evidence.live_verified).toBeNull()
})

describe("model catalog evidence", () => {
  it("keeps public discovery separate from eligibility and live verification", () => {
    expect(
      createDiscoveredModelEvidence({ observedAt: "2026-09-10T01:00:00Z" }),
    ).toEqual({
      discovered: {
        observed_at: "2026-09-10T01:00:00.000Z",
        source: "openrouter_public_catalog",
      },
      eligible: null,
      live_verified: null,
      scope: { kind: "public" },
      tier: "discovered",
    });
    expect(() =>
      parseModelCatalogEvidence({
        ...createDiscoveredModelEvidence({
          observedAt: "2026-09-10T01:00:00Z",
        }),
        scope: { kind: "public", workspace_id: "must-not-leak" },
      }),
    ).toThrow(/public scope fields/);
  });

  it("marks callable rows eligible without inventing live evidence", () => {
    const evidence = createEligibleModelEvidence({
      observedAt: "2026-09-10T01:00:00Z",
      source: "openrouter_user_catalog",
      workspaceId: "workspace-1",
    });
    expect(evidence.eligible?.source).toBe("openrouter_user_catalog");
    expect(evidence.live_verified).toBeNull();
    expect(evidence.scope).toEqual({
      kind: "workspace",
      workspace_id: "workspace-1",
    });
  });

  it("accepts live verification only with a timestamp, freshness, and real-success source", () => {
    const evidence = {
      ...createEligibleModelEvidence({
        observedAt: "2026-09-10T01:00:00Z",
        source: "gateway_static_registry",
        workspaceId: "workspace-1",
      }),
      live_verified: {
        freshness: "fresh",
        generation_id: "generation-1",
        max_age_seconds: 86_400,
        model_id: "openai/gpt-4.1-mini",
        provider: "openai",
        provider_request_id: "provider-request-1",
        source: "successful_gateway_request",
        usage_event_id: "generation-1",
        verified_at: "2026-09-10T00:30:00Z",
      },
    };
    expect(
      parseModelCatalogEvidence(evidence, {
        now: new Date("2026-09-10T01:00:00Z"),
      }).live_verified,
    ).toMatchObject({
      freshness: "fresh",
      source: "successful_gateway_request",
    });

    expect(() =>
      parseModelCatalogEvidence(
        {
          ...evidence,
          live_verified: {
            ...evidence.live_verified!,
            source: "provider_registry",
          },
        },
        { now: new Date("2026-09-10T01:00:00Z") },
      ),
    ).toThrow(/successful gateway request/);

    expect(() =>
      parseModelCatalogEvidence(
        {
          ...evidence,
          live_verified: {
            ...evidence.live_verified!,
            freshness: "stale",
          },
        },
        { now: new Date("2026-09-10T01:00:00Z") },
      ),
    ).toThrow(/freshness/);

    expect(() =>
      parseModelCatalogEvidence(
        {
          ...evidence,
          live_verified: {
            ...evidence.live_verified!,
            usage_event_id: "different-usage",
          },
        },
        { now: new Date("2026-09-10T01:00:00Z") },
      ),
    ).toThrow(/match its generation/);
  });

  it("computes freshness from verification time and allows calls after catalog observation", () => {
    const evidence = {
      ...createEligibleModelEvidence({
        observedAt: "2026-09-10T01:00:00Z",
        source: "gateway_static_registry",
        workspaceId: "workspace-1",
      }),
      live_verified: {
        freshness: "fresh",
        generation_id: "generation-2",
        max_age_seconds: 3_600,
        model_id: "openai/gpt-4.1-mini",
        provider: "openai",
        provider_request_id: "provider-request-2",
        source: "successful_gateway_request",
        usage_event_id: "generation-2",
        verified_at: "2026-09-10T01:30:00Z",
      },
    };
    expect(
      parseModelCatalogEvidence(evidence, {
        now: new Date("2026-09-10T02:00:00Z"),
      }).live_verified?.freshness,
    ).toBe("fresh");
    expect(() =>
      parseModelCatalogEvidence(evidence, {
        now: new Date("2026-09-10T04:00:00Z"),
      }),
    ).toThrow(/freshness/);
  });
});

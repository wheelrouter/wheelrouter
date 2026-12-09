import { describe, expect, it } from "vitest";

import {
  buildPlaygroundFailureRouteDiagnostics,
  buildPlaygroundFailureUsageHref,
  normalizePlaygroundFailureIdentifier,
  normalizePlaygroundRetryAfter,
} from "#/lib/playground-failure-evidence";

describe("Playground failure evidence", () => {
  it("keeps generation-safe route facts and omits credential metadata", () => {
    const diagnostics = buildPlaygroundFailureRouteDiagnostics({
      openrouter_metadata: {
        byok_credential_id: "cred_secret",
        generation_id: "gen_failure_123",
      },
      response_headers: {
        "x-gateway-byok": "true",
        "x-gateway-byok-credential-id": "cred_secret",
        "x-gateway-fallback-used": "true",
        "x-gateway-filtered-routes": JSON.stringify([
          {
            model: "gpt-4o-mini",
            provider: "openai",
            reasons: ["zdr_not_supported"],
          },
        ]),
        "x-gateway-provider": "openai",
        "x-gateway-route-attempts": JSON.stringify([
          {
            byok: true,
            model: "gpt-4.1-mini",
            provider: "openai",
            reason: "upstream_error",
            status: 502,
          },
        ]),
        "x-gateway-route-summary": "available=2, selected=openai",
        "x-gateway-route-trace": "openai:gpt-4.1-mini,openai:gpt-4o-mini",
        "x-gateway-upstream-model": "gpt-4.1-mini",
        "x-provider-attempts": "1",
        "x-upstream-status": "502",
      },
    });

    expect(diagnostics).toEqual({
      attempts: [
        {
          byok: true,
          model: "gpt-4.1-mini",
          provider: "openai",
          reason: "upstream_error",
          status: 502,
        },
      ],
      fallback_used: true,
      filtered_routes: [
        {
          model: "gpt-4o-mini",
          provider: "openai",
          reasons: ["zdr_not_supported"],
        },
      ],
      final_upstream_status: 502,
      is_byok: true,
      metadata_available: true,
      provider: "openai",
      provider_attempts: 1,
      route_summary: "available=2, selected=openai",
      route_trace: "openai:gpt-4.1-mini,openai:gpt-4o-mini",
      upstream_model: "gpt-4.1-mini",
    });
    expect(JSON.stringify(diagnostics)).not.toContain("cred_secret");
    expect(diagnostics).not.toHaveProperty("byok_credential_id");
  });

  it("treats missing or malformed route evidence as unavailable", () => {
    expect(
      buildPlaygroundFailureRouteDiagnostics({
        openrouter_metadata: null,
        response_headers: {
          "x-gateway-route-attempts": "not-json",
          "x-provider-attempts": "many",
        },
      }),
    ).toMatchObject({
      attempts: null,
      metadata_available: false,
      provider_attempts: null,
    });
  });

  it("builds a generation-scoped Usage recovery link", () => {
    expect(buildPlaygroundFailureUsageHref("gen/failure 123")).toBe(
      "/dashboard?generation=gen%2Ffailure+123&receipt_source=playground_failure_recovery#usage",
    );
    expect(buildPlaygroundFailureUsageHref(null)).toBe("/dashboard#usage");
  });

  it("rejects free-form upstream identifiers and retry hints", () => {
    expect(normalizePlaygroundFailureIdentifier("rate_limit_exceeded")).toBe(
      "rate_limit_exceeded",
    );
    expect(normalizePlaygroundFailureIdentifier("Bearer sk-secret")).toBe(
      "unknown",
    );
    expect(normalizePlaygroundFailureIdentifier("sk-agw_CODE_SENTINEL")).toBe(
      "unknown",
    );
    expect(normalizePlaygroundRetryAfter("120")).toBe("120");
    expect(normalizePlaygroundRetryAfter("sk-secret")).toBeNull();
  });
});

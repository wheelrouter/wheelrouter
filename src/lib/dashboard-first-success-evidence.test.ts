import { describe, expect, it } from "vitest";

import {
  buildDashboardGenerationEvidenceHref,
  countServerVerifiedFirstSuccessModels,
  findLedgerEntryForGeneration,
  isServerVerifiedFirstSuccessEvent,
  resolveGenerationUsageMatchKind,
  selectWorkspaceFirstSuccessEvidence,
} from "#/lib/dashboard-first-success-evidence";

const ledger = [
  {
    amountMicroUsd: -125,
    createdAt: "2026-07-13T10:00:00.000Z",
    id: "ledger-exact",
    usageEventId: "generation-exact",
  },
  {
    amountMicroUsd: -125,
    createdAt: "2026-07-13T10:00:01.000Z",
    id: "ledger-same-amount",
    usageEventId: "generation-other",
  },
];

describe("Dashboard generation evidence links", () => {
  it("keeps signed-in generation recovery on the session-backed Dashboard", () => {
    expect(buildDashboardGenerationEvidenceHref("gen/one two")).toBe(
      "/dashboard?generation=gen%2Fone%20two#usage",
    );
  });
});

describe("Dashboard generation ledger evidence", () => {
  it("returns only the ledger row linked to the exact generation", () => {
    expect(findLedgerEntryForGeneration(ledger, "generation-exact")?.id).toBe(
      "ledger-exact",
    );
  });

  it("does not infer a match from equal amount or nearby time", () => {
    expect(findLedgerEntryForGeneration(ledger, "generation-missing")).toBeNull();
  });

  it("does not produce evidence without a generation id", () => {
    expect(findLedgerEntryForGeneration(ledger, null)).toBeNull();
  });
});

describe("Dashboard generation usage evidence", () => {
  it("marks owner-scoped metadata recovery only when metadata exists", () => {
    expect(
      resolveGenerationUsageMatchKind({
        hasGenerationFocus: true,
        hasLocalUsageEvent: false,
        hasMetadata: true,
      }),
    ).toBe("metadata_recovery");
  });

  it("does not recover an unknown or unauthorized generation", () => {
    expect(
      resolveGenerationUsageMatchKind({
        hasGenerationFocus: true,
        hasLocalUsageEvent: false,
        hasMetadata: false,
      }),
    ).toBe("not_found");
  });
});

describe("Dashboard first-success evidence authority", () => {
  const sourceLabels = {
    chat: "Chat",
    playground: "Playground",
    server: "Server usage",
  };

  it("prefers the server generation over stale browser handoffs", () => {
    expect(
      selectWorkspaceFirstSuccessEvidence({
        chat: {
          model: "stale/chat-model",
          responseId: "gen_stale_chat",
        },
        playground: {
          generationId: "gen_stale_playground",
          model: "stale/playground-model",
        },
        server: {
          generationId: "gen_server_verified",
          model: "openai/gpt-4.1-mini",
        },
        sourceLabels,
      }),
    ).toMatchObject({
      authority: "server_verified",
      evidenceId: "gen_server_verified",
      receiptSource: null,
    });
  });

  it("keeps browser-only handoffs explicitly unverified", () => {
    expect(
      selectWorkspaceFirstSuccessEvidence({
        chat: {
          model: "openai/gpt-4.1-mini",
          responseId: "gen_browser_only",
        },
        playground: null,
        server: null,
        sourceLabels,
      }),
    ).toMatchObject({
      authority: "client_handoff_unverified",
      evidenceId: "gen_browser_only",
      receiptSource: "chat",
    });
  });

  it("counts distinct successful models only inside the active workspace", () => {
    const baseEvent = {
      apiType: "completions",
      errorMessage: null,
      generationId: "gen_one",
      model: "openai/gpt-4.1-mini",
      provider: "openai",
      providerRequestId: "provider_one",
      responseCacheSourceId: null,
      statusCode: "200",
      totalTokens: 18,
      workspaceId: "workspace_active",
    };
    const events = [
      baseEvent,
      { ...baseEvent, generationId: "gen_same_model" },
      {
        ...baseEvent,
        generationId: "gen_second_model",
        model: "groq/llama-3.3-70b-versatile",
        provider: "groq",
      },
      {
        ...baseEvent,
        generationId: "gen_other_workspace",
        model: "anthropic/claude-3.5-haiku",
        workspaceId: "workspace_other",
      },
    ];

    expect(
      countServerVerifiedFirstSuccessModels(events, "workspace_active"),
    ).toBe(2);
    expect(
      isServerVerifiedFirstSuccessEvent(
        events[3],
        "workspace_active",
      ),
    ).toBe(false);
  });

  it("rejects a successful status without provider execution evidence", () => {
    expect(
      isServerVerifiedFirstSuccessEvent(
        {
          apiType: "completions",
          errorMessage: null,
          generationId: "gen_unexecuted",
          model: "openai/gpt-4.1-mini",
          provider: "openai",
          providerRequestId: null,
          responseCacheSourceId: null,
          statusCode: 200,
          totalTokens: 0,
          workspaceId: "workspace_active",
        },
        "workspace_active",
      ),
    ).toBe(false);
  });

  it.each([
    ["a non-completions request", { apiType: "embeddings" }],
    ["a request from another workspace", { workspaceId: "workspace_other" }],
    ["a failed status", { statusCode: 500 }],
    ["an event carrying an error", { errorMessage: "provider failed" }],
  ])("rejects %s", (_label, override) => {
    const candidate = {
      apiType: "completions",
      errorMessage: null,
      generationId: "gen_candidate",
      model: "openai/gpt-4.1-mini",
      provider: "openai",
      providerRequestId: "provider_candidate",
      responseCacheSourceId: null,
      statusCode: 200,
      totalTokens: 18,
      workspaceId: "workspace_active",
      ...override,
    };

    expect(
      isServerVerifiedFirstSuccessEvent(candidate, "workspace_active"),
    ).toBe(false);
  });
});

import { describe, expect, it } from "vitest";

import { formatUsageCsvRows } from "#/lib/usage.server";

describe("usage CSV export", () => {
  it("keeps provider and workspace attribution aligned with the header", () => {
    const csv = formatUsageCsvRows([
      {
        apiKeyName: "Workspace key",
        apiType: "completions",
        appId: null,
        appTitle: null,
        appUrl: null,
        cacheDiscountMicroUsd: 0,
        cachedTokens: 0,
        cacheWriteTokens: 0,
        completionTokens: 7,
        costMicroUsd: 16,
        createdAt: new Date("2026-07-14T13:00:00.000Z"),
        errorMessage: null,
        id: "gen_workspace_export",
        latencyMs: 42,
        model: "openai/gpt-4.1-mini",
        promptTokens: 11,
        provider: "openai",
        providerRequestId: "provider_request",
        responseCacheSourceId: null,
        statusCode: "200",
        totalTokens: 18,
        workspaceId: "workspace_alpha",
        workspaceName: "Alpha",
        workspaceSlug: "alpha",
      },
    ]);
    const [header, row] = csv.split("\n").map((line) => line.split(","));

    expect(row).toHaveLength(header.length);
    expect(row[header.indexOf("model")]).toBe("openai/gpt-4.1-mini");
    expect(row[header.indexOf("provider")]).toBe("openai");
    expect(row[header.indexOf("workspace_id")]).toBe("workspace_alpha");
    expect(row[header.indexOf("workspace_name")]).toBe("Alpha");
    expect(row[header.indexOf("workspace_slug")]).toBe("alpha");
  });
});

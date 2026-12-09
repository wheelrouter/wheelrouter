import { describe, expect, it } from "vitest";

import {
  type GatewayCliObservabilityAuditQuery,
  GatewayCliObservabilityAuditQueryError,
  buildGatewayCliObservabilityAuditPath,
  parseGatewayCliObservabilityAuditQuery,
  parseGatewayCliObservabilityAuditResponse,
} from "./gateway-cli-observability-audit";

const workspaceId = "123e4567-e89b-12d3-a456-426614174000";

const auditEvent = {
  action: "created",
  actor_user_id: "user_1",
  destination_id: "destination_1",
  occurred_at: "2026-09-25T01:00:00.000Z",
  config: { endpoint: "https://private.invalid" },
  url: "https://private.invalid/hook",
  headers: { authorization: "Bearer private" },
  secret: "private-secret",
  payload: { prompt: "private prompt" },
  model: "private/model",
  generation_id: "generation_private",
  raw_error: "private upstream failure",
  arbitrary: "private-extra",
};

function validResponse(overrides: Record<string, unknown> = {}) {
  return {
    data: [auditEvent],
    has_more: false,
    limit: 25,
    object: "observability_destination_audit_events",
    offset: 0,
    total_count: 1,
    workspace_id: workspaceId,
    private_metadata: "excluded",
    ...overrides,
  };
}

describe("gateway CLI observability destination audit", () => {
  it("accepts and trims the API's real non-empty workspace id contract", () => {
    expect(
      parseGatewayCliObservabilityAuditQuery([
        "--workspace-id",
        "  workspace_1  ",
      ]),
    ).toEqual({ limit: 25, offset: 0, workspaceId: "workspace_1" });
  });

  it("accepts bounded explicit pagination in any flag order", () => {
    expect(
      parseGatewayCliObservabilityAuditQuery([
        "--offset",
        "125",
        "--workspace-id",
        workspaceId,
        "--limit",
        "100",
      ]),
    ).toEqual({ limit: 100, offset: 125, workspaceId });
  });

  it("accepts optional destination and action filters in any flag order", () => {
    expect(
      parseGatewayCliObservabilityAuditQuery([
        "--action",
        "disabled",
        "--offset",
        "4",
        "--destination-id",
        " destination_1 ",
        "--workspace-id",
        workspaceId,
        "--limit",
        "8",
      ]),
    ).toEqual({
      action: "disabled",
      destinationId: "destination_1",
      limit: 8,
      offset: 4,
      workspaceId,
    });
  });

  it.each([
    { tokens: [] },
    { tokens: ["--workspace-id"] },
    { tokens: ["--workspace-id", ""] },
    { tokens: ["--workspace-id", "   "] },
    { tokens: ["--workspace-id", workspaceId, "--workspace-id", workspaceId] },
    { tokens: ["--workspace-id", workspaceId, "--limit"] },
    { tokens: ["--workspace-id", workspaceId, "--limit", "0"] },
    { tokens: ["--workspace-id", workspaceId, "--limit", "101"] },
    { tokens: ["--workspace-id", workspaceId, "--limit", "1.5"] },
    { tokens: ["--workspace-id", workspaceId, "--offset", "-1"] },
    { tokens: ["--workspace-id", workspaceId, "--offset", "1e2"] },
    { tokens: ["--workspace-id", workspaceId, "--destination-id", ""] },
    { tokens: ["--workspace-id", workspaceId, "--destination-id", "   "] },
    { tokens: ["--workspace-id", workspaceId, "--destination-id", "destination\nsecret"] },
    { tokens: ["--workspace-id", workspaceId, "--action", ""] },
    { tokens: ["--workspace-id", workspaceId, "--action", "updated"] },
    { tokens: ["--workspace-id", workspaceId, "--action", "created\n"] },
    {
      tokens: [
        "--workspace-id",
        workspaceId,
        "--destination-id",
        "destination_1",
        "--destination-id",
        "destination_2",
      ],
    },
    {
      tokens: [
        "--workspace-id",
        workspaceId,
        "--action",
        "created",
        "--action",
        "deleted",
      ],
    },
    { tokens: ["--workspace-id", workspaceId, "--secret", "private"] },
    { tokens: ["--workspace-id", `${workspaceId}\nprivate`] },
    { tokens: ["--workspace-id", "x".repeat(257)] },
  ])("rejects invalid or duplicate arguments without reflecting them: $tokens", ({ tokens }) => {
    expect(() => parseGatewayCliObservabilityAuditQuery(tokens)).toThrow(
      GatewayCliObservabilityAuditQueryError,
    );
    try {
      parseGatewayCliObservabilityAuditQuery(tokens);
    } catch (error) {
      expect(error).toMatchObject({ code: "invalid_arguments" });
      if (tokens.length > 0) {
        expect(String(error)).not.toContain(tokens.join(" "));
      }
    }
  });

  it("builds the encoded management endpoint path", () => {
    const query = parseGatewayCliObservabilityAuditQuery([
      "--workspace-id",
      workspaceId,
      "--limit",
      "10",
      "--offset",
      "20",
    ]);
    expect(buildGatewayCliObservabilityAuditPath(query)).toBe(
      `/observability/destination-audit-events?workspace_id=${workspaceId}&limit=10&offset=20`,
    );
  });

  it("builds filtered query parameters in deterministic order", () => {
    const query = parseGatewayCliObservabilityAuditQuery([
      "--action",
      "deleted",
      "--workspace-id",
      workspaceId,
      "--destination-id",
      "destination/1",
    ]);
    expect(buildGatewayCliObservabilityAuditPath(query)).toBe(
      `/observability/destination-audit-events?workspace_id=${workspaceId}&destination_id=destination%2F1&action=deleted&limit=25&offset=0`,
    );
  });

  it("revalidates programmatic path-builder input", () => {
    expect(() =>
      buildGatewayCliObservabilityAuditPath({
        limit: 101,
        offset: 0,
        workspaceId,
      }),
    ).toThrow(GatewayCliObservabilityAuditQueryError);
    expect(() =>
      buildGatewayCliObservabilityAuditPath({
        limit: 25,
        offset: 0,
        workspaceId: " ",
      }),
    ).toThrow(GatewayCliObservabilityAuditQueryError);
    expect(() =>
      buildGatewayCliObservabilityAuditPath({
        action: "updated" as "created",
        limit: 25,
        offset: 0,
        workspaceId,
      }),
    ).toThrow(GatewayCliObservabilityAuditQueryError);
  });

  it("rejects token and query accessors or proxies without executing them", () => {
    let reads = 0;
    const accessorTokens = ["--workspace-id", workspaceId];
    Object.defineProperty(accessorTokens, "1", {
      enumerable: true,
      get() {
        reads += 1;
        return workspaceId;
      },
    });
    expect(() => parseGatewayCliObservabilityAuditQuery(accessorTokens)).toThrow(
      GatewayCliObservabilityAuditQueryError,
    );
    expect(() =>
      parseGatewayCliObservabilityAuditQuery(
        new Proxy(["--workspace-id", workspaceId], {}) as string[],
      ),
    ).toThrow(GatewayCliObservabilityAuditQueryError);

    const accessorQuery = { limit: 25, offset: 0, workspaceId };
    Object.defineProperty(accessorQuery, "destinationId", {
      enumerable: true,
      get() {
        reads += 1;
        return "destination_1";
      },
    });
    expect(() =>
      buildGatewayCliObservabilityAuditPath(
        accessorQuery as GatewayCliObservabilityAuditQuery,
      ),
    ).toThrow(GatewayCliObservabilityAuditQueryError);
    expect(() =>
      buildGatewayCliObservabilityAuditPath(
        new Proxy(
          { limit: 25, offset: 0, workspaceId },
          {},
        ) as GatewayCliObservabilityAuditQuery,
      ),
    ).toThrow(GatewayCliObservabilityAuditQueryError);
    expect(reads).toBe(0);
  });

  it("builds a path for workspace_1 without imposing an undocumented UUID rule", () => {
    expect(
      buildGatewayCliObservabilityAuditPath({
        limit: 25,
        offset: 0,
        workspaceId: " workspace_1 ",
      }),
    ).toBe(
      "/observability/destination-audit-events?workspace_id=workspace_1&limit=25&offset=0",
    );
  });

  it("returns only the deeply frozen public audit projection", () => {
    const result = parseGatewayCliObservabilityAuditResponse(validResponse());

    expect(result).toEqual({
      data: [
        {
          action: "created",
          actor_user_id: "user_1",
          destination_id: "destination_1",
          occurred_at: "2026-09-25T01:00:00.000Z",
        },
      ],
      has_more: false,
      limit: 25,
      object: "observability_destination_audit_events",
      offset: 0,
      total_count: 1,
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.data)).toBe(true);
    expect(Object.isFrozen(result.data[0])).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /config|url|header|secret|payload|prompt|model|generation|raw_error|arbitrary|private/i,
    );
  });

  it("accepts nullable actor ids and valid lifecycle actions", () => {
    for (const action of ["created", "enabled", "disabled", "deleted"]) {
      const result = parseGatewayCliObservabilityAuditResponse(
        validResponse({ data: [{ ...auditEvent, action, actor_user_id: null }] }),
      );
      expect(result.data[0]).toMatchObject({ action, actor_user_id: null });
    }
  });

  it("accepts an empty page beyond the result set", () => {
    expect(
      parseGatewayCliObservabilityAuditResponse(
        validResponse({ data: [], offset: 100, total_count: 1 }),
      ),
    ).toMatchObject({ data: [], has_more: false, offset: 100, total_count: 1 });
  });

  it("validates pagination and page consistency", () => {
    for (const overrides of [
      { object: "list" },
      { limit: 0 },
      { limit: 101 },
      { offset: -1 },
      { total_count: -1 },
      { total_count: 0 },
      { has_more: true },
      { data: new Array(26).fill(auditEvent), total_count: 26 },
    ]) {
      expect(() =>
        parseGatewayCliObservabilityAuditResponse(validResponse(overrides)),
      ).toThrow("Invalid observability audit response");
    }

    expect(
      parseGatewayCliObservabilityAuditResponse(
        validResponse({ has_more: true, total_count: 2 }),
      ).has_more,
    ).toBe(true);
  });

  it("rejects malformed public event fields", () => {
    for (const candidate of [
      { ...auditEvent, action: "updated" },
      { ...auditEvent, actor_user_id: "" },
      { ...auditEvent, actor_user_id: 1 },
      { ...auditEvent, destination_id: " destination_1" },
      { ...auditEvent, destination_id: "destination_1\nsecret" },
      { ...auditEvent, occurred_at: "2026-02-30T00:00:00.000Z" },
      { ...auditEvent, occurred_at: "2026-09-25T01:00:00Z" },
    ]) {
      expect(() =>
        parseGatewayCliObservabilityAuditResponse(
          validResponse({ data: [candidate] }),
        ),
      ).toThrow("Invalid observability audit response");
    }
  });

  it("rejects proxies and sparse arrays", () => {
    expect(() =>
      parseGatewayCliObservabilityAuditResponse(new Proxy(validResponse(), {})),
    ).toThrow("Invalid observability audit response");
    expect(() =>
      parseGatewayCliObservabilityAuditResponse(
        validResponse({ data: new Proxy([auditEvent], {}) }),
      ),
    ).toThrow("Invalid observability audit response");
    expect(() =>
      parseGatewayCliObservabilityAuditResponse(
        validResponse({ data: [new Proxy(auditEvent, {})] }),
      ),
    ).toThrow("Invalid observability audit response");
    expect(() =>
      parseGatewayCliObservabilityAuditResponse(
        validResponse({ data: new Array(1) }),
      ),
    ).toThrow("Invalid observability audit response");
  });

  it("rejects accessors without executing them", () => {
    let reads = 0;
    for (const base of [validResponse(), auditEvent]) {
      const input = { ...base };
      Object.defineProperty(input, "secret", {
        enumerable: true,
        get() {
          reads += 1;
          return "private";
        },
      });
      const candidate = "data" in input ? input : validResponse({ data: [input] });
      expect(() => parseGatewayCliObservabilityAuditResponse(candidate)).toThrow(
        "Invalid observability audit response",
      );
    }
    expect(reads).toBe(0);
  });
});

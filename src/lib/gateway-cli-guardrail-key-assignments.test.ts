import { describe, expect, it } from "vitest";

import {
  GatewayCliGuardrailKeyAssignmentsArgumentsError,
  buildGatewayCliGuardrailKeyAssignmentsPath,
  parseGatewayCliGuardrailKeyAssignmentsArguments,
  parseGatewayCliGuardrailKeyAssignmentsResponse,
} from "./gateway-cli-guardrail-key-assignments";

const guardrailId = "123e4567-e89b-42d3-a456-426614174000";
const assignment = {
  assigned_by: "user_123",
  created_at: "2026-09-25T01:02:03.456Z",
  guardrail_id: guardrailId,
  id: "223e4567-e89b-42d3-a456-426614174001",
  key_hash: "a".repeat(64),
  key_label: "sk-agw_...abcd",
  key_name: "Production",
  unknown: "private",
};

function response(overrides: Record<string, unknown> = {}) {
  return {
    data: [assignment],
    total_count: 1,
    has_more: false,
    limit: 1,
    offset: 0,
    ...overrides,
  };
}

describe("gateway CLI guardrail key assignment arguments", () => {
  it("requires one UUID id and builds a fixed conservative request", () => {
    const parsed = parseGatewayCliGuardrailKeyAssignmentsArguments([
      "--id", guardrailId,
    ]);
    expect(parsed).toEqual({ id: guardrailId });
    expect(Object.isFrozen(parsed)).toBe(true);
    expect(buildGatewayCliGuardrailKeyAssignmentsPath(parsed)).toBe(
      `/guardrails/${encodeURIComponent(guardrailId)}/assignments/keys?limit=1&offset=0`,
    );
  });

  it.each([
    [], ["--id"], ["--id", "not-a-uuid"],
    ["--id", `${guardrailId}/assignments/members`],
    ["--slug", guardrailId],
    ["--id", guardrailId, "--id", guardrailId],
    ["--id", guardrailId, "--unknown", "value"],
  ].map((tokens) => [tokens] as const))(
    "rejects malformed, injected, duplicate, and unknown arguments %#",
    (tokens) => {
    expect(() => parseGatewayCliGuardrailKeyAssignmentsArguments(tokens)).toThrow(
      GatewayCliGuardrailKeyAssignmentsArgumentsError,
    );
    },
  );

  it("rejects proxies, accessors, sparse arrays, and decorated values", () => {
    const accessor = ["--id", guardrailId];
    Object.defineProperty(accessor, 1, { get: () => guardrailId });
    const decorated = ["--id", guardrailId];
    Object.defineProperty(decorated, "extra", { value: true, enumerable: true });

    for (const tokens of [
      new Proxy(["--id", guardrailId], {}),
      accessor,
      new Array(2) as string[],
      decorated,
    ]) {
      expect(() => parseGatewayCliGuardrailKeyAssignmentsArguments(tokens)).toThrow(
        GatewayCliGuardrailKeyAssignmentsArgumentsError,
      );
    }
  });

  it("revalidates manually constructed path arguments", () => {
    for (const input of [
      new Proxy({ id: guardrailId }, {}),
      { id: `${guardrailId}/private` },
      { id: guardrailId, extra: true },
    ]) {
      expect(() =>
        buildGatewayCliGuardrailKeyAssignmentsPath(input as { id: string }),
      ).toThrow(GatewayCliGuardrailKeyAssignmentsArgumentsError);
    }
  });
});

describe("gateway CLI guardrail key assignment response", () => {
  it("returns only a frozen aggregate summary", () => {
    const result = parseGatewayCliGuardrailKeyAssignmentsResponse({
      ...response(),
      raw_error: "private error",
      unknown_envelope: "private",
    });

    expect(result).toEqual({
      object: "guardrail_key_assignment_summary",
      total_count: 1,
      has_more: false,
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.keys(result)).toEqual(["object", "total_count", "has_more"]);
    expect(JSON.stringify(result)).not.toMatch(
      /assigned_by|created_at|guardrail_id|key_hash|key_label|key_name|private|unknown/i,
    );
  });

  it("accepts consistent empty, single, and non-terminal first pages", () => {
    expect(parseGatewayCliGuardrailKeyAssignmentsResponse(response({
      data: [], total_count: 0, has_more: false,
    }))).toMatchObject({ total_count: 0, has_more: false });
    expect(parseGatewayCliGuardrailKeyAssignmentsResponse(response({
      total_count: 2, has_more: true,
    }))).toMatchObject({ total_count: 2, has_more: true });
  });

  it.each([
    null,
    [],
    {},
    response({ limit: 2 }),
    response({ offset: 1 }),
    response({ total_count: -1 }),
    response({ total_count: 1.5 }),
    response({ total_count: 0 }),
    response({ data: [], total_count: 1 }),
    response({ total_count: 2, has_more: false }),
    response({ total_count: 1, has_more: true }),
    response({ data: [assignment, assignment], total_count: 2, has_more: true }),
  ])("rejects malformed pagination or envelope consistency %#", (input) => {
    expect(() => parseGatewayCliGuardrailKeyAssignmentsResponse(input)).toThrow(
      "Invalid guardrail key assignments response",
    );
  });

  it.each([
    { ...assignment, id: "not-a-uuid" },
    { ...assignment, guardrail_id: "not-a-uuid" },
    { ...assignment, key_hash: "a".repeat(63) },
    { ...assignment, key_name: "" },
    { ...assignment, key_name: "x".repeat(201) },
    { ...assignment, key_label: "bad\nlabel" },
    { ...assignment, assigned_by: 123 },
    { ...assignment, assigned_by: "x".repeat(201) },
    { ...assignment, created_at: "2026-02-30T00:00:00Z" },
  ])("validates every required assignment field without projecting it %#", (row) => {
    expect(() => parseGatewayCliGuardrailKeyAssignmentsResponse(
      response({ data: [row] }),
    )).toThrow("Invalid guardrail key assignments response");
  });

  it("rejects proxies and accessors without evaluating hostile values", () => {
    let reads = 0;
    const accessor = { ...assignment };
    Object.defineProperty(accessor, "key_hash", {
      enumerable: true,
      get() {
        reads += 1;
        return "a".repeat(64);
      },
    });

    for (const input of [
      new Proxy(response(), {}),
      response({ data: new Proxy([assignment], {}) }),
      response({ data: [new Proxy(assignment, {})] }),
      response({ data: [accessor] }),
    ]) {
      expect(() => parseGatewayCliGuardrailKeyAssignmentsResponse(input)).toThrow(
        "Invalid guardrail key assignments response",
      );
    }
    expect(reads).toBe(0);
  });

  it("rejects sparse and decorated data arrays", () => {
    const decorated = [assignment];
    Object.defineProperty(decorated, "extra", { value: true, enumerable: true });
    for (const data of [new Array(1), decorated]) {
      expect(() => parseGatewayCliGuardrailKeyAssignmentsResponse(
        response({ data }),
      )).toThrow("Invalid guardrail key assignments response");
    }
  });
});

import { describe, expect, it } from "vitest";

import {
  GatewayCliGuardrailMemberAssignmentsArgumentsError,
  buildGatewayCliGuardrailMemberAssignmentsPath,
  parseGatewayCliGuardrailMemberAssignmentsArguments,
  parseGatewayCliGuardrailMemberAssignmentsResponse,
} from "./gateway-cli-guardrail-member-assignments";

const guardrailId = "123e4567-e89b-42d3-a456-426614174000";
const assignment = {
  assigned_by: "operator_private",
  created_at: "2026-09-25T10:20:30.123Z",
  guardrail_id: guardrailId,
  id: "223e4567-e89b-42d3-a456-426614174001",
  organization_id: "organization_private",
  user_id: "member_private",
  unknown: "private unknown",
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

describe("gateway CLI guardrail member assignment arguments", () => {
  it("accepts only --id UUID and builds the fixed one-row path", () => {
    const parsed = parseGatewayCliGuardrailMemberAssignmentsArguments([
      "--id",
      guardrailId,
    ]);

    expect(parsed).toEqual({ id: guardrailId });
    expect(Object.isFrozen(parsed)).toBe(true);
    expect(buildGatewayCliGuardrailMemberAssignmentsPath(parsed)).toBe(
      `/guardrails/${guardrailId}/assignments/members?limit=1&offset=0`,
    );
  });

  it.each([
    [],
    ["--id"],
    ["--id", "not-a-uuid"],
    ["--id", `${guardrailId}/assignments/keys`],
    ["--id", guardrailId, "--id", guardrailId],
    ["--unknown", guardrailId],
    ["--id", guardrailId, "--unknown", "value"],
  ].map((tokens) => [tokens] as const))(
    "rejects missing, malformed, injected, duplicate, or unknown arguments %#",
    (tokens) => {
    expect(() =>
      parseGatewayCliGuardrailMemberAssignmentsArguments(tokens),
    ).toThrow(GatewayCliGuardrailMemberAssignmentsArgumentsError);
    },
  );

  it("rejects proxied, accessor-backed, sparse, and decorated token arrays", () => {
    const accessor = ["--id", guardrailId];
    Object.defineProperty(accessor, 1, { get: () => guardrailId });
    const sparse = new Array(2) as string[];
    const decorated = ["--id", guardrailId];
    Object.defineProperty(decorated, "extra", { value: true, enumerable: true });

    for (const tokens of [
      new Proxy(["--id", guardrailId], {}),
      accessor,
      sparse,
      decorated,
    ]) {
      expect(() =>
        parseGatewayCliGuardrailMemberAssignmentsArguments(tokens),
      ).toThrow(GatewayCliGuardrailMemberAssignmentsArgumentsError);
    }
  });

  it("revalidates manually constructed path arguments", () => {
    expect(() =>
      buildGatewayCliGuardrailMemberAssignmentsPath(new Proxy({ id: guardrailId }, {})),
    ).toThrow(GatewayCliGuardrailMemberAssignmentsArgumentsError);
    expect(() =>
      buildGatewayCliGuardrailMemberAssignmentsPath({
        id: `${guardrailId}/private`,
      }),
    ).toThrow(GatewayCliGuardrailMemberAssignmentsArgumentsError);
    expect(() =>
      buildGatewayCliGuardrailMemberAssignmentsPath({
        id: guardrailId,
        extra: true,
      } as { id: string }),
    ).toThrow(GatewayCliGuardrailMemberAssignmentsArgumentsError);
  });
});

describe("gateway CLI guardrail member assignment response", () => {
  it("returns only the fixed safe count summary", () => {
    const parsed = parseGatewayCliGuardrailMemberAssignmentsResponse(
      response({ private_envelope: "private" }),
    );

    expect(parsed).toEqual({
      object: "guardrail_member_assignment_summary",
      total_count: 1,
      has_more: false,
    });
    expect(Object.isFrozen(parsed)).toBe(true);
    expect(JSON.stringify(parsed)).not.toMatch(
      /\"(?:id|user_id|organization_id|guardrail_id|assigned_by|created_at|unknown)\"|private/i,
    );
  });

  it("accepts consistent empty and multi-result summaries", () => {
    expect(
      parseGatewayCliGuardrailMemberAssignmentsResponse(
        response({ data: [], total_count: 0, has_more: false }),
      ),
    ).toEqual({
      object: "guardrail_member_assignment_summary",
      total_count: 0,
      has_more: false,
    });
    expect(
      parseGatewayCliGuardrailMemberAssignmentsResponse(
        response({ total_count: 2, has_more: true }),
      ),
    ).toMatchObject({ total_count: 2, has_more: true });
  });

  it.each([
    null,
    [],
    {},
    { data: [], total_count: 0, has_more: false, limit: 1 },
    response({ limit: 2 }),
    response({ offset: 1 }),
    response({ total_count: -1 }),
    response({ total_count: Number.MAX_SAFE_INTEGER + 1, has_more: true }),
    response({ total_count: 0 }),
    response({ data: [], total_count: 1 }),
    response({ total_count: 2, has_more: false }),
    response({ total_count: 1, has_more: true }),
    response({ data: [assignment, assignment], total_count: 2, has_more: true }),
  ])("rejects malformed or inconsistent envelopes %#", (input) => {
    expect(() =>
      parseGatewayCliGuardrailMemberAssignmentsResponse(input),
    ).toThrowError(
      new TypeError("Invalid guardrail member assignments response."),
    );
  });

  it.each([
    { ...assignment, id: "not-a-uuid" },
    { ...assignment, user_id: "" },
    { ...assignment, user_id: "x".repeat(161) },
    { ...assignment, organization_id: "bad\nidentity" },
    { ...assignment, organization_id: "x".repeat(201) },
    { ...assignment, guardrail_id: "not-a-uuid" },
    { ...assignment, assigned_by: 42 },
    { ...assignment, assigned_by: "x".repeat(201) },
    { ...assignment, created_at: "2026-02-30T00:00:00Z" },
  ])("validates every required row field without projecting it %#", (row) => {
    expect(() =>
      parseGatewayCliGuardrailMemberAssignmentsResponse(response({ data: [row] })),
    ).toThrow("Invalid guardrail member assignments response.");
  });

  it("accepts nullable assigned_by", () => {
    expect(
      parseGatewayCliGuardrailMemberAssignmentsResponse(
        response({ data: [{ ...assignment, assigned_by: null }] }),
      ).total_count,
    ).toBe(1);
  });

  it("rejects proxies, accessors, sparse arrays, and decorated arrays", () => {
    let reads = 0;
    const accessorRow = { ...assignment };
    Object.defineProperty(accessorRow, "unknown", {
      enumerable: true,
      get() {
        reads += 1;
        return "private";
      },
    });
    const decorated = [assignment];
    Object.defineProperty(decorated, "extra", { value: true, enumerable: true });

    for (const input of [
      new Proxy(response(), {}),
      response({ data: new Proxy([assignment], {}) }),
      response({ data: [new Proxy(assignment, {})] }),
      response({ data: new Array(1) }),
      response({ data: decorated }),
      response({ data: [accessorRow] }),
    ]) {
      expect(() =>
        parseGatewayCliGuardrailMemberAssignmentsResponse(input),
      ).toThrow("Invalid guardrail member assignments response.");
    }
    expect(reads).toBe(0);
  });
});

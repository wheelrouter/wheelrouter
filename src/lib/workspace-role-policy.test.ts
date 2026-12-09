import { describe, expect, it } from "vitest";

import {
  WORKSPACE_POLICY_CAPABILITIES,
  WORKSPACE_POLICY_ROLES,
  evaluateWorkspaceRoleCapability,
  summarizeWorkspaceRolePolicy,
  type WorkspacePolicyCapability,
  type WorkspacePolicyRole,
} from "./workspace-role-policy";

const EXPECTED_ALLOWED = {
  owner: [...WORKSPACE_POLICY_CAPABILITIES],
  admin: WORKSPACE_POLICY_CAPABILITIES.filter(
    (capability) =>
      capability !== "billing_read" && capability !== "real_funds_manage",
  ),
  member: [
    "workspace_read",
    "own_key_manage",
    "inference_execute",
    "own_usage_read",
    "budgets_read",
    "membership_read",
    "workspace_settings_read",
    "observability_read",
  ],
  viewer: [
    "workspace_read",
    "own_key_manage",
    "inference_execute",
    "own_usage_read",
    "budgets_read",
    "membership_read",
    "workspace_settings_read",
    "observability_read",
  ],
  developer: [
    "workspace_read",
    "own_key_manage",
    "inference_execute",
    "own_usage_read",
    "workspace_aggregate_usage_read",
    "membership_read",
  ],
  billing: [
    "workspace_read",
    "workspace_aggregate_usage_read",
    "billing_read",
    "budgets_read",
    "membership_read",
  ],
} as const satisfies Readonly<
  Record<WorkspacePolicyRole, readonly WorkspacePolicyCapability[]>
>;

describe("workspace role policy", () => {
  it("covers every role and capability with the proposed matrix", () => {
    for (const role of WORKSPACE_POLICY_ROLES) {
      const allowed = new Set<WorkspacePolicyCapability>(EXPECTED_ALLOWED[role]);

      for (const capability of WORKSPACE_POLICY_CAPABILITIES) {
        expect(
          evaluateWorkspaceRoleCapability(role, capability),
          `${role}:${capability}`,
        ).toEqual({
          object: "workspace_role_policy_evaluation",
          role,
          capability,
          decision: allowed.has(capability) ? "allow" : "deny",
          reason: "policy_match",
        });
      }
    }
  });

  it("keeps developer access bounded to own keys and metadata-only usage", () => {
    const summary = summarizeWorkspaceRolePolicy("developer");

    expect(summary.allowed_capabilities).toEqual(EXPECTED_ALLOWED.developer);
    expect(summary.allowed_capabilities).not.toContain("shared_key_use");
    expect(summary.allowed_capabilities).not.toContain("byok_use");
    expect(summary.allowed_capabilities).not.toContain("observability_manage");
  });

  it("keeps billing access read-only and unable to move real funds", () => {
    const summary = summarizeWorkspaceRolePolicy("billing");

    expect(summary.allowed_capabilities).toEqual(EXPECTED_ALLOWED.billing);
    expect(summary.allowed_capabilities).not.toContain("budgets_manage");
    expect(summary.allowed_capabilities).not.toContain("real_funds_manage");
    expect(summary.allowed_capabilities).not.toContain("own_key_manage");
  });

  it("preserves the identical member and viewer baseline", () => {
    expect(summarizeWorkspaceRolePolicy("member").allowed_capabilities).toEqual(
      summarizeWorkspaceRolePolicy("viewer").allowed_capabilities,
    );
  });

  it("denies unknown roles without reflecting their values", () => {
    expect(
      evaluateWorkspaceRoleCapability("attacker-secret", "workspace_read"),
    ).toEqual({
      object: "workspace_role_policy_evaluation",
      role: null,
      capability: null,
      decision: "deny",
      reason: "unknown_role",
    });
    expect(summarizeWorkspaceRolePolicy("attacker-secret")).toEqual({
      object: "workspace_role_policy_summary",
      role: null,
      known_role: false,
      allow_count: 0,
      deny_count: WORKSPACE_POLICY_CAPABILITIES.length,
      allowed_capabilities: [],
    });
  });

  it("denies unknown capabilities without reflecting their values", () => {
    expect(
      evaluateWorkspaceRoleCapability("owner", "financial-secret"),
    ).toEqual({
      object: "workspace_role_policy_evaluation",
      role: "owner",
      capability: null,
      decision: "deny",
      reason: "unknown_capability",
    });
  });

  it("returns immutable evaluations and summaries", () => {
    const evaluation = evaluateWorkspaceRoleCapability(
      "developer",
      "workspace_read",
    );
    const summary = summarizeWorkspaceRolePolicy("developer");

    expect(Object.isFrozen(evaluation)).toBe(true);
    expect(Object.isFrozen(summary)).toBe(true);
    expect(Object.isFrozen(summary.allowed_capabilities)).toBe(true);
  });
});

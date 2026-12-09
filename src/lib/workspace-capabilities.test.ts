import { describe, expect, it } from "vitest";

import {
  WORKSPACE_CAPABILITIES,
  WORKSPACE_CAPABILITY_DECISIONS,
  WORKSPACE_ROLES,
  evaluateWorkspaceCapability,
  parseWorkspaceDeveloperBillingRolesEnabled,
  type WorkspaceCapability,
  type WorkspaceRole,
} from "./workspace-capabilities";

const EXPECTED_ALLOWED = {
  owner: [...WORKSPACE_CAPABILITIES],
  admin: WORKSPACE_CAPABILITIES.filter(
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
  Record<WorkspaceRole, readonly WorkspaceCapability[]>
>;

describe("workspace capabilities", () => {
  it("defines an exhaustive immutable decision for every role and capability", () => {
    expect(Object.keys(WORKSPACE_CAPABILITY_DECISIONS)).toEqual(
      WORKSPACE_ROLES,
    );
    expect(Object.isFrozen(WORKSPACE_CAPABILITY_DECISIONS)).toBe(true);

    for (const role of WORKSPACE_ROLES) {
      const expectedAllowed = new Set<WorkspaceCapability>(
        EXPECTED_ALLOWED[role],
      );
      const decisions = WORKSPACE_CAPABILITY_DECISIONS[role];

      expect(Object.keys(decisions)).toEqual(WORKSPACE_CAPABILITIES);
      expect(Object.isFrozen(decisions)).toBe(true);

      for (const capability of WORKSPACE_CAPABILITIES) {
        expect(decisions[capability], `${role}:${capability}`).toBe(
          expectedAllowed.has(capability) ? "allow" : "deny",
        );
      }
    }
  });

  it("keeps developer and billing disabled unless explicitly enabled", () => {
    for (const role of ["developer", "billing"] as const) {
      for (const capability of WORKSPACE_CAPABILITIES) {
        expect(evaluateWorkspaceCapability(role, capability)).toEqual({
          object: "workspace_capability_evaluation",
          role,
          capability,
          decision: "deny",
          reason: "role_disabled",
        });
      }
    }

    expect(
      evaluateWorkspaceCapability("developer", "inference_execute", {
        developerBillingRolesEnabled: true,
      }).decision,
    ).toBe("allow");
    expect(
      evaluateWorkspaceCapability("billing", "real_funds_manage", {
        developerBillingRolesEnabled: true,
      }).decision,
    ).toBe("deny");
  });

  it("keeps existing role decisions active independently of the feature flag", () => {
    expect(evaluateWorkspaceCapability("member", "own_key_manage")).toMatchObject(
      { decision: "allow", reason: "policy_match" },
    );
    expect(
      evaluateWorkspaceCapability("admin", "real_funds_manage", {
        developerBillingRolesEnabled: true,
      }),
    ).toMatchObject({ decision: "deny", reason: "policy_match" });
  });

  it("denies unknown or missing roles and capabilities", () => {
    for (const role of [undefined, null, "", "operator"]) {
      expect(evaluateWorkspaceCapability(role, "workspace_read")).toEqual({
        object: "workspace_capability_evaluation",
        role: null,
        capability: null,
        decision: "deny",
        reason: "unknown_role",
      });
    }

    for (const capability of [undefined, null, "", "unlisted_capability"]) {
      expect(evaluateWorkspaceCapability("owner", capability)).toEqual({
        object: "workspace_capability_evaluation",
        role: "owner",
        capability: null,
        decision: "deny",
        reason: "unknown_capability",
      });
    }
  });

  it("parses the feature flag strictly and defaults off", () => {
    expect(parseWorkspaceDeveloperBillingRolesEnabled("true")).toBe(true);

    for (const value of [
      undefined,
      null,
      false,
      true,
      "",
      "false",
      "TRUE",
      "1",
      " true",
      "true ",
    ]) {
      expect(parseWorkspaceDeveloperBillingRolesEnabled(value)).toBe(false);
    }
  });

  it("returns immutable evaluation results", () => {
    expect(
      Object.isFrozen(
        evaluateWorkspaceCapability("developer", "workspace_read", {
          developerBillingRolesEnabled: true,
        }),
      ),
    ).toBe(true);
  });
});

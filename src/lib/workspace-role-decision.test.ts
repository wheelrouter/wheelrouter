import { describe, expect, it } from "vitest";

import {
  createWorkspaceRoleDecisionPacket,
  parseWorkspaceRoleDecisionProposal,
  resolveWorkspaceRoleDecision,
  WORKSPACE_ROLE_CAPABILITIES,
} from "./workspace-role-decision";

function decisions(
  defaultDecision: "allow" | "deny" | "decision_required" = "deny",
) {
  return Object.fromEntries(
    WORKSPACE_ROLE_CAPABILITIES.map((capability) => [
      capability,
      defaultDecision,
    ]),
  );
}

describe("workspace role decision model", () => {
  it("creates a frozen, non-enforcing aggregate packet", () => {
    const proposed = decisions("deny");
    proposed.workspace_read = "allow";
    proposed.inference_execute = "allow";
    proposed.shared_key_use = "decision_required";

    const packet = createWorkspaceRoleDecisionPacket({
      role: "developer",
      decisions: proposed,
    });

    expect(packet).toMatchObject({
      object: "workspace_role_decision_packet",
      role: "developer",
      enforcement: "proposal_only",
      policy_effect: "none",
      summary: {
        allow: 2,
        deny: 8,
        decision_required: 1,
        effective_allow: 2,
        effective_deny: 9,
      },
    });
    expect(packet.decisions.shared_key_use).toEqual({
      proposed: "decision_required",
      effective: "deny",
    });
    expect(Object.isFrozen(packet)).toBe(true);
    expect(Object.isFrozen(packet.decisions)).toBe(true);
    expect(Object.isFrozen(packet.summary)).toBe(true);
  });

  it("resolves unresolved decisions fail-closed", () => {
    expect(resolveWorkspaceRoleDecision("allow")).toBe("allow");
    expect(resolveWorkspaceRoleDecision("deny")).toBe("deny");
    expect(resolveWorkspaceRoleDecision("decision_required")).toBe("deny");
  });

  it("supports the billing proposal without granting real-funds access", () => {
    const proposed = decisions("deny");
    proposed.workspace_read = "allow";
    proposed.billing_read = "allow";
    proposed.budgets_manage = "decision_required";
    proposed.real_funds_manage = "decision_required";

    const packet = createWorkspaceRoleDecisionPacket({
      role: "billing",
      decisions: proposed,
    });

    expect(packet.decisions.billing_read.effective).toBe("allow");
    expect(packet.decisions.budgets_manage.effective).toBe("deny");
    expect(packet.decisions.real_funds_manage.effective).toBe("deny");
  });

  it.each(["owner", "admin", "member", "developer "])(
    "rejects unknown role %s",
    (role) => {
      expect(() =>
        parseWorkspaceRoleDecisionProposal({ role, decisions: decisions() }),
      ).toThrow("invalid_workspace_role_decision");
    },
  );

  it("rejects missing and unknown capabilities", () => {
    const missing = decisions();
    delete missing.workspace_read;
    expect(() =>
      parseWorkspaceRoleDecisionProposal({ role: "developer", decisions: missing }),
    ).toThrow("invalid_workspace_role_decision");

    expect(() =>
      parseWorkspaceRoleDecisionProposal({
        role: "developer",
        decisions: { ...decisions(), production_deploy: "allow" },
      }),
    ).toThrow("invalid_workspace_role_decision");
  });

  it("rejects unknown decisions and top-level fields", () => {
    expect(() =>
      parseWorkspaceRoleDecisionProposal({
        role: "billing",
        decisions: { ...decisions(), billing_read: "inherit" },
      }),
    ).toThrow("invalid_workspace_role_decision");
    expect(() =>
      parseWorkspaceRoleDecisionProposal({
        role: "billing",
        decisions: decisions(),
        user_id: "user-secret",
      }),
    ).toThrow("invalid_workspace_role_decision");
  });

  it("rejects accessors and non-plain objects without invoking getters", () => {
    let getterCalls = 0;
    const accessor = Object.defineProperty(decisions(), "billing_read", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return "allow";
      },
    });

    expect(() =>
      parseWorkspaceRoleDecisionProposal({ role: "billing", decisions: accessor }),
    ).toThrow("invalid_workspace_role_decision");
    expect(getterCalls).toBe(0);
    expect(() =>
      parseWorkspaceRoleDecisionProposal({
        role: "developer",
        decisions: new Map(),
      }),
    ).toThrow("invalid_workspace_role_decision");
  });

  it("emits no user, key material, billing values, or arbitrary input", () => {
    const packet = createWorkspaceRoleDecisionPacket({
      role: "billing",
      decisions: decisions("decision_required"),
    });
    const serialized = JSON.stringify(packet);

    expect(serialized).not.toMatch(
      /user_id|email|api_key|secret|balance|amount|currency|payment/i,
    );
    expect(Object.keys(packet)).toEqual([
      "object",
      "role",
      "enforcement",
      "policy_effect",
      "decisions",
      "summary",
    ]);
  });
});

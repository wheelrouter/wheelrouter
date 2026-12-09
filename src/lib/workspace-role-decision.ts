export const WORKSPACE_ROLE_DECISION_ROLES = ["developer", "billing"] as const;

export const WORKSPACE_ROLE_CAPABILITIES = [
  "workspace_read",
  "inference_execute",
  "shared_key_read",
  "shared_key_use",
  "shared_key_manage",
  "byok_provider_settings",
  "billing_read",
  "budgets_manage",
  "real_funds_manage",
  "invitations_members_manage",
  "observability_read",
] as const;

export const WORKSPACE_ROLE_PROPOSED_DECISIONS = [
  "allow",
  "deny",
  "decision_required",
] as const;

export type WorkspaceRoleDecisionRole =
  (typeof WORKSPACE_ROLE_DECISION_ROLES)[number];
export type WorkspaceRoleCapability =
  (typeof WORKSPACE_ROLE_CAPABILITIES)[number];
export type WorkspaceRoleProposedDecision =
  (typeof WORKSPACE_ROLE_PROPOSED_DECISIONS)[number];
export type WorkspaceRoleEffectiveDecision = "allow" | "deny";

export type WorkspaceRoleDecisionProposal = Readonly<{
  role: WorkspaceRoleDecisionRole;
  decisions: Readonly<Record<WorkspaceRoleCapability, WorkspaceRoleProposedDecision>>;
}>;

export type WorkspaceRoleDecisionPacket = Readonly<{
  object: "workspace_role_decision_packet";
  role: WorkspaceRoleDecisionRole;
  enforcement: "proposal_only";
  policy_effect: "none";
  decisions: Readonly<
    Record<
      WorkspaceRoleCapability,
      Readonly<{
        proposed: WorkspaceRoleProposedDecision;
        effective: WorkspaceRoleEffectiveDecision;
      }>
    >
  >;
  summary: Readonly<{
    allow: number;
    deny: number;
    decision_required: number;
    effective_allow: number;
    effective_deny: number;
  }>;
}>;

const INVALID_DECISION = "invalid_workspace_role_decision";
const ROLE_SET = new Set<string>(WORKSPACE_ROLE_DECISION_ROLES);
const CAPABILITY_SET = new Set<string>(WORKSPACE_ROLE_CAPABILITIES);
const DECISION_SET = new Set<string>(WORKSPACE_ROLE_PROPOSED_DECISIONS);

function getExactDataProperties(
  value: unknown,
  expectedKeys: readonly string[],
): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(INVALID_DECISION);
  }

  try {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new Error(INVALID_DECISION);
    }

    const descriptors = Object.getOwnPropertyDescriptors(value);
    const keys = Reflect.ownKeys(descriptors);
    if (
      keys.length !== expectedKeys.length ||
      keys.some(
        (key) =>
          typeof key !== "string" || !expectedKeys.includes(key),
      )
    ) {
      throw new Error(INVALID_DECISION);
    }

    const result: Record<string, unknown> = Object.create(null);
    for (const key of expectedKeys) {
      const descriptor = descriptors[key];
      if (
        descriptor === undefined ||
        !("value" in descriptor) ||
        descriptor.get !== undefined ||
        descriptor.set !== undefined
      ) {
        throw new Error(INVALID_DECISION);
      }
      result[key] = descriptor.value;
    }
    return result;
  } catch {
    throw new Error(INVALID_DECISION);
  }
}

function parseRole(value: unknown): WorkspaceRoleDecisionRole {
  if (typeof value !== "string" || !ROLE_SET.has(value)) {
    throw new Error(INVALID_DECISION);
  }
  return value as WorkspaceRoleDecisionRole;
}

function parseDecision(value: unknown): WorkspaceRoleProposedDecision {
  if (typeof value !== "string" || !DECISION_SET.has(value)) {
    throw new Error(INVALID_DECISION);
  }
  return value as WorkspaceRoleProposedDecision;
}

export function resolveWorkspaceRoleDecision(
  decision: WorkspaceRoleProposedDecision,
): WorkspaceRoleEffectiveDecision {
  return decision === "allow" ? "allow" : "deny";
}

export function parseWorkspaceRoleDecisionProposal(
  input: unknown,
): WorkspaceRoleDecisionProposal {
  const proposal = getExactDataProperties(input, ["role", "decisions"]);
  const role = parseRole(proposal.role);
  const rawDecisions = getExactDataProperties(
    proposal.decisions,
    WORKSPACE_ROLE_CAPABILITIES,
  );

  const decisions = Object.create(null) as Record<
    WorkspaceRoleCapability,
    WorkspaceRoleProposedDecision
  >;
  for (const capability of WORKSPACE_ROLE_CAPABILITIES) {
    if (!CAPABILITY_SET.has(capability)) {
      throw new Error(INVALID_DECISION);
    }
    decisions[capability] = parseDecision(rawDecisions[capability]);
  }

  return Object.freeze({
    role,
    decisions: Object.freeze(decisions),
  });
}

export function createWorkspaceRoleDecisionPacket(
  input: unknown,
): WorkspaceRoleDecisionPacket {
  const proposal = parseWorkspaceRoleDecisionProposal(input);
  const decisions = Object.create(null) as WorkspaceRoleDecisionPacket["decisions"] &
    Record<WorkspaceRoleCapability, { proposed: WorkspaceRoleProposedDecision; effective: WorkspaceRoleEffectiveDecision }>;
  const summary = {
    allow: 0,
    deny: 0,
    decision_required: 0,
    effective_allow: 0,
    effective_deny: 0,
  };

  for (const capability of WORKSPACE_ROLE_CAPABILITIES) {
    const proposed = proposal.decisions[capability];
    const effective = resolveWorkspaceRoleDecision(proposed);
    summary[proposed] += 1;
    summary[effective === "allow" ? "effective_allow" : "effective_deny"] += 1;
    decisions[capability] = Object.freeze({ proposed, effective });
  }

  return Object.freeze({
    object: "workspace_role_decision_packet",
    role: proposal.role,
    enforcement: "proposal_only",
    policy_effect: "none",
    decisions: Object.freeze(decisions),
    summary: Object.freeze(summary),
  });
}

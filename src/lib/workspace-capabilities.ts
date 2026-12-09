export const WORKSPACE_ROLES = [
  "owner",
  "admin",
  "member",
  "viewer",
  "developer",
  "billing",
] as const;

export const WORKSPACE_CAPABILITIES = [
  "workspace_read",
  "own_key_manage",
  "inference_execute",
  "own_usage_read",
  "workspace_aggregate_usage_read",
  "shared_key_metadata_read",
  "shared_key_use",
  "shared_key_manage",
  "byok_metadata_read",
  "byok_use",
  "byok_manage",
  "billing_read",
  "budgets_read",
  "budgets_manage",
  "real_funds_manage",
  "membership_read",
  "membership_manage",
  "workspace_settings_read",
  "workspace_settings_manage",
  "observability_read",
  "observability_manage",
] as const;

export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];
export type WorkspaceCapability = (typeof WORKSPACE_CAPABILITIES)[number];
export type WorkspaceCapabilityDecision = "allow" | "deny";

export type WorkspaceCapabilityEvaluation = Readonly<{
  object: "workspace_capability_evaluation";
  role: WorkspaceRole | null;
  capability: WorkspaceCapability | null;
  decision: WorkspaceCapabilityDecision;
  reason:
    | "policy_match"
    | "role_disabled"
    | "unknown_role"
    | "unknown_capability";
}>;

export type WorkspaceCapabilityEvaluationOptions = Readonly<{
  developerBillingRolesEnabled?: boolean;
}>;

const ROLE_SET = new Set<string>(WORKSPACE_ROLES);
const CAPABILITY_SET = new Set<string>(WORKSPACE_CAPABILITIES);
const FEATURE_GATED_ROLES = new Set<WorkspaceRole>(["developer", "billing"]);

const ALLOWED_CAPABILITIES = {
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

function buildDecisionRow(
  allowedCapabilities: readonly WorkspaceCapability[],
): Readonly<Record<WorkspaceCapability, WorkspaceCapabilityDecision>> {
  const allowed = new Set<WorkspaceCapability>(allowedCapabilities);
  return Object.freeze(
    Object.fromEntries(
      WORKSPACE_CAPABILITIES.map((capability) => [
        capability,
        allowed.has(capability) ? "allow" : "deny",
      ]),
    ) as Record<WorkspaceCapability, WorkspaceCapabilityDecision>,
  );
}

export const WORKSPACE_CAPABILITY_DECISIONS = Object.freeze(
  Object.fromEntries(
    WORKSPACE_ROLES.map((role) => [
      role,
      buildDecisionRow(ALLOWED_CAPABILITIES[role]),
    ]),
  ) as Record<
    WorkspaceRole,
    Readonly<Record<WorkspaceCapability, WorkspaceCapabilityDecision>>
  >,
);

/** Only the exact environment value `true` enables the Phase 1 roles. */
export function parseWorkspaceDeveloperBillingRolesEnabled(
  value: unknown,
): boolean {
  return value === "true";
}

function parseRole(value: unknown): WorkspaceRole | null {
  return typeof value === "string" && ROLE_SET.has(value)
    ? (value as WorkspaceRole)
    : null;
}

function parseCapability(value: unknown): WorkspaceCapability | null {
  return typeof value === "string" && CAPABILITY_SET.has(value)
    ? (value as WorkspaceCapability)
    : null;
}

export function evaluateWorkspaceCapability(
  roleInput: unknown,
  capabilityInput: unknown,
  options: WorkspaceCapabilityEvaluationOptions = {},
): WorkspaceCapabilityEvaluation {
  const role = parseRole(roleInput);
  if (role === null) {
    return Object.freeze({
      object: "workspace_capability_evaluation",
      role: null,
      capability: null,
      decision: "deny",
      reason: "unknown_role",
    });
  }

  const capability = parseCapability(capabilityInput);
  if (capability === null) {
    return Object.freeze({
      object: "workspace_capability_evaluation",
      role,
      capability: null,
      decision: "deny",
      reason: "unknown_capability",
    });
  }

  if (
    FEATURE_GATED_ROLES.has(role) &&
    options.developerBillingRolesEnabled !== true
  ) {
    return Object.freeze({
      object: "workspace_capability_evaluation",
      role,
      capability,
      decision: "deny",
      reason: "role_disabled",
    });
  }

  return Object.freeze({
    object: "workspace_capability_evaluation",
    role,
    capability,
    decision: WORKSPACE_CAPABILITY_DECISIONS[role][capability],
    reason: "policy_match",
  });
}

export const WORKSPACE_POLICY_ROLES = [
  "owner",
  "admin",
  "member",
  "viewer",
  "developer",
  "billing",
] as const;

export const WORKSPACE_POLICY_CAPABILITIES = [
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

export type WorkspacePolicyRole = (typeof WORKSPACE_POLICY_ROLES)[number];
export type WorkspacePolicyCapability =
  (typeof WORKSPACE_POLICY_CAPABILITIES)[number];
export type WorkspacePolicyDecision = "allow" | "deny";

export type WorkspaceRolePolicyEvaluation = Readonly<{
  object: "workspace_role_policy_evaluation";
  role: WorkspacePolicyRole | null;
  capability: WorkspacePolicyCapability | null;
  decision: WorkspacePolicyDecision;
  reason: "policy_match" | "unknown_role" | "unknown_capability";
}>;

export type WorkspaceRolePolicySummary = Readonly<{
  object: "workspace_role_policy_summary";
  role: WorkspacePolicyRole | null;
  known_role: boolean;
  allow_count: number;
  deny_count: number;
  allowed_capabilities: readonly WorkspacePolicyCapability[];
}>;

const ROLE_SET = new Set<string>(WORKSPACE_POLICY_ROLES);
const CAPABILITY_SET = new Set<string>(WORKSPACE_POLICY_CAPABILITIES);

const MEMBER_BASELINE = [
  "workspace_read",
  "own_key_manage",
  "inference_execute",
  "own_usage_read",
  "budgets_read",
  "membership_read",
  "workspace_settings_read",
  "observability_read",
] as const satisfies readonly WorkspacePolicyCapability[];

const ADMIN_BASELINE = WORKSPACE_POLICY_CAPABILITIES.filter(
  (capability) =>
    capability !== "billing_read" && capability !== "real_funds_manage",
);

const ALLOWED_CAPABILITIES: Readonly<
  Record<WorkspacePolicyRole, readonly WorkspacePolicyCapability[]>
> = Object.freeze({
  owner: Object.freeze([...WORKSPACE_POLICY_CAPABILITIES]),
  admin: Object.freeze(ADMIN_BASELINE),
  member: Object.freeze([...MEMBER_BASELINE]),
  viewer: Object.freeze([...MEMBER_BASELINE]),
  developer: Object.freeze([
    "workspace_read",
    "own_key_manage",
    "inference_execute",
    "own_usage_read",
    "workspace_aggregate_usage_read",
    "membership_read",
  ] satisfies WorkspacePolicyCapability[]),
  billing: Object.freeze([
    "workspace_read",
    "workspace_aggregate_usage_read",
    "billing_read",
    "budgets_read",
    "membership_read",
  ] satisfies WorkspacePolicyCapability[]),
});

function parseRole(value: unknown): WorkspacePolicyRole | null {
  return typeof value === "string" && ROLE_SET.has(value)
    ? (value as WorkspacePolicyRole)
    : null;
}

function parseCapability(value: unknown): WorkspacePolicyCapability | null {
  return typeof value === "string" && CAPABILITY_SET.has(value)
    ? (value as WorkspacePolicyCapability)
    : null;
}

export function evaluateWorkspaceRoleCapability(
  roleInput: unknown,
  capabilityInput: unknown,
): WorkspaceRolePolicyEvaluation {
  const role = parseRole(roleInput);
  if (role === null) {
    return Object.freeze({
      object: "workspace_role_policy_evaluation",
      role: null,
      capability: null,
      decision: "deny",
      reason: "unknown_role",
    });
  }

  const capability = parseCapability(capabilityInput);
  if (capability === null) {
    return Object.freeze({
      object: "workspace_role_policy_evaluation",
      role,
      capability: null,
      decision: "deny",
      reason: "unknown_capability",
    });
  }

  return Object.freeze({
    object: "workspace_role_policy_evaluation",
    role,
    capability,
    decision: ALLOWED_CAPABILITIES[role].includes(capability)
      ? "allow"
      : "deny",
    reason: "policy_match",
  });
}

export function summarizeWorkspaceRolePolicy(
  roleInput: unknown,
): WorkspaceRolePolicySummary {
  const role = parseRole(roleInput);
  const allowedCapabilities = Object.freeze(
    role === null ? [] : [...ALLOWED_CAPABILITIES[role]],
  ) as readonly WorkspacePolicyCapability[];

  return Object.freeze({
    object: "workspace_role_policy_summary",
    role,
    known_role: role !== null,
    allow_count: allowedCapabilities.length,
    deny_count: WORKSPACE_POLICY_CAPABILITIES.length - allowedCapabilities.length,
    allowed_capabilities: allowedCapabilities,
  });
}

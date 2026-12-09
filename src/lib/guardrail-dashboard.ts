export type GuardrailPolicyDraft = {
  allowedModels: string;
  allowedProviders: string;
  ignoredModels: string;
  ignoredProviders: string;
  limitUsd: string;
};

export type GuardrailPolicyPayload = {
  allowed_models: Array<string> | null;
  allowed_providers: Array<string> | null;
  ignored_models: Array<string> | null;
  ignored_providers: Array<string> | null;
  limit_usd: number | null;
};

export function createGuardrailPolicyDraft(row: {
  allowed_models: Array<string> | null;
  allowed_providers: Array<string> | null;
  ignored_models: Array<string> | null;
  ignored_providers: Array<string> | null;
  limit_usd: number | null;
}): GuardrailPolicyDraft {
  return {
    allowedModels: (row.allowed_models ?? []).join(", "),
    allowedProviders: (row.allowed_providers ?? []).join(", "),
    ignoredModels: (row.ignored_models ?? []).join(", "),
    ignoredProviders: (row.ignored_providers ?? []).join(", "),
    limitUsd: row.limit_usd === null ? "" : String(row.limit_usd),
  };
}

export function buildGuardrailPolicyPayload(
  draft: GuardrailPolicyDraft,
):
  | { ok: true; value: GuardrailPolicyPayload }
  | { ok: false; error: "invalid_limit" } {
  const rawLimit = draft.limitUsd.trim();
  const limitUsd = rawLimit === "" ? null : Number(rawLimit);
  if (limitUsd !== null && (!Number.isFinite(limitUsd) || limitUsd < 0)) {
    return { error: "invalid_limit", ok: false };
  }

  return {
    ok: true,
    value: {
      allowed_models: parsePolicyList(draft.allowedModels),
      allowed_providers: parsePolicyList(draft.allowedProviders),
      ignored_models: parsePolicyList(draft.ignoredModels),
      ignored_providers: parsePolicyList(draft.ignoredProviders),
      limit_usd: limitUsd,
    },
  };
}

export function assignmentCountLabel(
  assignments: Array<string> | undefined,
  labels: { count: (value: number) => string; manage: string; none: string },
) {
  if (assignments === undefined) return labels.manage;
  if (assignments.length === 0) return labels.none;
  return labels.count(assignments.length);
}

function parsePolicyList(raw: string) {
  const values = raw
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const unique = [...new Set(values)];
  return unique.length > 0 ? unique : null;
}

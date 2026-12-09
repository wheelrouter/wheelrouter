import { sql, type SQL } from "drizzle-orm";

import { usageEvent } from "#/db/schema";

export type ActivityStatus = "success" | "error" | "guardrail";

const GUARDRAIL_REASONS = [
  "workspace_monthly_budget_exceeded",
  "key_monthly_budget_exceeded",
  "key_budget_exceeded",
  "rate_limit_exceeded",
  "quota_exceeded",
  "daily_request_limit",
  "monthly_cost_limit",
  "insufficient_credits",
] as const;

export function normalizeActivityStatus(
  input: string | null | undefined,
): ActivityStatus | undefined {
  return input === "success" || input === "error" || input === "guardrail"
    ? input
    : undefined;
}

export function buildActivityStatusCondition(
  input: string | null | undefined,
): SQL | undefined {
  const status = normalizeActivityStatus(input);

  if (status === "success") {
    return sql`${usageEvent.statusCode}::int >= 200 and ${usageEvent.statusCode}::int < 400`;
  }

  if (status === "error") {
    return sql`${usageEvent.statusCode}::int >= 400`;
  }

  if (status === "guardrail") {
    // Commercial guardrails are persisted as zero-cost usage rejections so
    // support can separate policy blocks from upstream/provider failures.
    return sql`${usageEvent.statusCode}::int >= 400 and coalesce(${usageEvent.errorMessage}, '') in (${sql.join(
      GUARDRAIL_REASONS.map((reason) => sql`${reason}`),
      sql`, `,
    )})`;
  }

  return undefined;
}

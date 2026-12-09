export type WorkspaceBudgetInterval =
  | "daily"
  | "weekly"
  | "monthly"
  | "lifetime";

export function getWorkspaceBudgetWindowStart(
  interval: WorkspaceBudgetInterval,
  now = new Date(),
) {
  if (interval === "lifetime") {
    return null;
  }

  const since = new Date(now);
  since.setUTCHours(0, 0, 0, 0);

  if (interval === "weekly") {
    since.setUTCDate(since.getUTCDate() - ((since.getUTCDay() + 6) % 7));
  } else if (interval === "monthly") {
    since.setUTCDate(1);
  }

  return since;
}

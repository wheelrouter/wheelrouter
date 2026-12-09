const PUBLIC_RANKING_WINDOW_DAYS = 30;

export function getLatestCompletedUtcDayWindow(now = new Date()) {
  const endExclusive = new Date(now);
  endExclusive.setUTCHours(0, 0, 0, 0);

  const start = new Date(endExclusive);
  start.setUTCDate(start.getUTCDate() - 1);

  return {
    endDate: formatUtcDate(start),
    endExclusive,
    start,
    startDate: formatUtcDate(start),
  };
}

export function getPublicCompletedUtcWindow(now = new Date()) {
  const endExclusive = new Date(now);
  endExclusive.setUTCHours(0, 0, 0, 0);

  const start = new Date(endExclusive);
  start.setUTCDate(start.getUTCDate() - PUBLIC_RANKING_WINDOW_DAYS);

  const endDate = new Date(endExclusive);
  endDate.setUTCDate(endDate.getUTCDate() - 1);

  return {
    endDate: formatUtcDate(endDate),
    endExclusive,
    start,
    startDate: formatUtcDate(start),
  };
}

// OpenRouter-style rankings time ranges. Each maps to a rolling number of
// completed UTC days, keeping the same "completed-day" philosophy as
// getPublicCompletedUtcWindow (never counts partial same-day traffic). `month`
// deliberately equals PUBLIC_RANKING_WINDOW_DAYS so the default range preserves
// the existing 30-day rankings behavior byte-for-byte.
export type PublicRankingRange = "today" | "week" | "month" | "year";

export const PUBLIC_RANKING_RANGES: ReadonlyArray<PublicRankingRange> = [
  "today",
  "week",
  "month",
  "year",
];

const PUBLIC_RANKING_RANGE_DAYS: Record<PublicRankingRange, number> = {
  today: 1,
  week: 7,
  month: PUBLIC_RANKING_WINDOW_DAYS,
  year: 365,
};

export function normalizePublicRankingRange(
  value: unknown,
): PublicRankingRange {
  return PUBLIC_RANKING_RANGES.includes(value as PublicRankingRange)
    ? (value as PublicRankingRange)
    : "month";
}

export function getPublicRankingUtcWindow(
  range: PublicRankingRange = "month",
  now = new Date(),
) {
  const endExclusive = new Date(now);
  endExclusive.setUTCHours(0, 0, 0, 0);

  const days = PUBLIC_RANKING_RANGE_DAYS[range] ?? PUBLIC_RANKING_WINDOW_DAYS;

  const start = new Date(endExclusive);
  start.setUTCDate(start.getUTCDate() - days);

  const endDate = new Date(endExclusive);
  endDate.setUTCDate(endDate.getUTCDate() - 1);

  return {
    endDate: formatUtcDate(endDate),
    endExclusive,
    range,
    start,
    startDate: formatUtcDate(start),
  };
}

function formatUtcDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

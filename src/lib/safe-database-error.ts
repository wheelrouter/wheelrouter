// Database errors can embed SQL, bind parameters and nested causes containing
// credentials or retained conversations. Only publish recognized SQLSTATEs.
const safeSqlStates = new Set([
  "08000",
  "08001",
  "08003",
  "08004",
  "08006",
  "08007",
  "08P01",
  "22001",
  "22003",
  "22007",
  "22023",
  "22P02",
  "23502",
  "23503",
  "23505",
  "23514",
  "40001",
  "40P01",
  "42501",
  "42601",
  "42703",
  "42P01",
  "53300",
  "53400",
  "55P03",
  "57014",
  "57P01",
  "57P02",
  "57P03",
  "58030",
]);

export function safeDatabaseError(error: unknown): {
  category: "database_error";
  sqlState?: string;
} {
  const visited = new Set<object>();
  let current = error;
  while (current && typeof current === "object" && !visited.has(current)) {
    visited.add(current);
    const code = "code" in current ? current.code : undefined;
    if (typeof code === "string" && safeSqlStates.has(code)) {
      return { category: "database_error", sqlState: code };
    }
    current = "cause" in current ? current.cause : undefined;
  }
  return { category: "database_error" };
}

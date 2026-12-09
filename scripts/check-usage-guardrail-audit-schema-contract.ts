import { existsSync, readFileSync } from "node:fs";

import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";

import { usageEvent } from "#/db/schema";

// Static declarations only. This script never opens a database and does not
// prove that PostgreSQL has applied migration 0103.
const filename = "0103_usage_guardrail_audit_counts.sql";
const previousFilename = "0102_observability_destination_audit_events.sql";
const migrationPath = `drizzle/${filename}`;
const expectedColumns = [
  "guardrail_flag_count",
  "guardrail_redaction_count",
] as const;
const expectedChecks = [
  {
    name: "usage_event_guardrail_flag_count_check",
    expression: '"guardrail_flag_count" >= 0',
  },
  {
    name: "usage_event_guardrail_redaction_count_check",
    expression: '"guardrail_redaction_count" >= 0',
  },
] as const;
const failures: string[] = [];
let total = 0;

check("0103 migration exists", existsSync(migrationPath));
const migration = existsSync(migrationPath)
  ? stripSqlComments(readFileSync(migrationPath, "utf8"))
  : "";
const statements = splitStatements(migration);
const unsafeStatements = findNonExpandOnlyStatements(migration);
check(
  `0103 is expand-only (unsafe statements: ${summarize(unsafeStatements)})`,
  statements.length === 3 && unsafeStatements.length === 0,
);

const sqlColumns = parseAddedColumns(statements);
check(
  `0103 adds only aggregate count columns (found: ${[...sqlColumns.keys()].sort().join(", ") || "none"})`,
  arraysEqual([...sqlColumns.keys()].sort(), [...expectedColumns].sort()),
);
for (const name of expectedColumns) {
  check(
    `${name} is integer NOT NULL DEFAULT 0`,
    JSON.stringify(sqlColumns.get(name)) ===
      JSON.stringify({ type: "integer", notNull: true, defaultValue: 0 }),
  );
}

const sqlChecks = parseAddedChecks(statements);
check(
  "0103 adds exactly the two nonnegative count constraints",
  JSON.stringify(sqlChecks.sort(compareJson)) ===
    JSON.stringify([...expectedChecks].sort(compareJson)),
);

const forbiddenAuditFields = findForbiddenAuditFields(sqlColumns.keys());
check(
  `aggregate audit shape excludes payload/rule/match/error fields (found: ${forbiddenAuditFields.join(", ") || "none"})`,
  forbiddenAuditFields.length === 0,
);

const config = getTableConfig(usageEvent);
const dialect = new PgDialect();
for (const name of expectedColumns) {
  const column = config.columns.find((candidate) => candidate.name === name);
  check(`${name} exists in Drizzle`, column !== undefined);
  check(
    `${name} Drizzle definition matches integer NOT NULL DEFAULT 0`,
    column?.getSQLType() === "integer" &&
      column.notNull === true &&
      column.default === 0,
  );
}
const drizzleChecks = config.checks
  .filter((constraint) => expectedChecks.some(({ name }) => name === constraint.name))
  .map((constraint) => ({
    name: constraint.name,
    expression: normalizeCheckExpression(
      dialect.sqlToQuery(constraint.value).sql,
      config.name,
    ),
  }))
  .sort(compareJson);
check(
  "Drizzle defines the same two nonnegative constraints",
  JSON.stringify(drizzleChecks) ===
    JSON.stringify([...expectedChecks].sort(compareJson)),
);

for (const runner of [
  "scripts/apply-sql-migrations.ts",
  "scripts/apply-sql-migrations.mjs",
]) {
  check(`${runner} exists`, existsSync(runner));
  const registration = inspectMigrationRunnerRegistration(
    existsSync(runner) ? readFileSync(runner, "utf8") : "",
    filename,
    previousFilename,
  );
  check(
    `${runner} registers ${filename} exactly once`,
    registration.occurrences === 1,
  );
  check(
    `${runner} registers ${previousFilename} exactly once`,
    registration.previousOccurrences === 1,
  );
  check(
    `${runner} orders ${filename} immediately after ${previousFilename}`,
    registration.immediatelyAfterPrevious,
  );
}

if (failures.length > 0) {
  console.error(
    `Usage guardrail audit schema contract failed (${failures.length}/${total}):`,
  );
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(
    `Usage guardrail audit schema contract passed (${total} checks). Static declarations only; database application and enforcement were not tested.`,
  );
}

function check(name: string, passed: boolean) {
  total += 1;
  if (!passed) failures.push(name);
}

function stripSqlComments(source: string) {
  return source.replace(/--(?!>)[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
}

function splitStatements(source: string) {
  return source
    .split(/\s*(?:-->\s*statement-breakpoint|;)\s*/)
    .map((statement) => statement.trim())
    .filter(Boolean);
}

export function findNonExpandOnlyStatements(source: string) {
  return splitStatements(stripSqlComments(source)).filter(
    (statement) =>
      !/^ALTER TABLE\s+(?:public\.)?"usage_event"\s+ADD COLUMN\s+/i.test(
        statement,
      ) &&
      !/^ALTER TABLE\s+(?:public\.)?"usage_event"\s+ADD CONSTRAINT\s+"[^"]+"\s+CHECK\s*\(/i.test(
        statement,
      ),
  );
}

function parseAddedColumns(statements: string[]) {
  const columns = new Map<
    string,
    { type: string; notNull: boolean; defaultValue?: number }
  >();
  for (const statement of statements) {
    if (!/^ALTER TABLE\s+(?:public\.)?"usage_event"\s+/i.test(statement)) {
      continue;
    }
    for (const match of statement.matchAll(
      /\bADD COLUMN\s+"([^"]+)"\s+([a-z]+)([\s\S]*?)(?=,\s*ADD COLUMN\s+|$)/gi,
    )) {
      const qualifiers = match[3];
      const defaultMatch = /\bDEFAULT\s+(-?\d+)\b/i.exec(qualifiers);
      columns.set(match[1], {
        type: match[2].toLowerCase(),
        notNull: /\bNOT NULL\b/i.test(qualifiers),
        defaultValue: defaultMatch ? Number(defaultMatch[1]) : undefined,
      });
    }
  }
  return columns;
}

function parseAddedChecks(statements: string[]) {
  return statements.flatMap((statement) => {
    const match =
      /^ALTER TABLE\s+(?:public\.)?"usage_event"\s+ADD CONSTRAINT\s+"([^"]+)"\s+CHECK\s*\(\s*([\s\S]*?)\s*\)$/i.exec(
        statement,
      );
    return match
      ? [{ name: match[1], expression: normalizeExpression(match[2]) }]
      : [];
  });
}

function normalizeCheckExpression(expression: string, tableName: string) {
  return normalizeExpression(
    expression.replace(new RegExp(`"${tableName}"\\.`, "g"), ""),
  );
}

function normalizeExpression(expression: string) {
  return expression.trim().replace(/\s+/g, " ").toLowerCase();
}

export function inspectMigrationRunnerRegistration(
  source: string,
  target: string,
  previous: string,
) {
  const files = Array.from(
    source.matchAll(/['"](\d{4}_[^'"\n]+\.sql)['"]/g),
    (match) => match[1],
  );
  const targetIndexes = files.flatMap((file, index) =>
    file === target ? [index] : [],
  );
  const targetIndex = targetIndexes.length === 1 ? targetIndexes[0] : -1;
  const previousOccurrences = files.filter((file) => file === previous).length;
  return {
    occurrences: targetIndexes.length,
    previousOccurrences,
    immediatelyAfterPrevious:
      previousOccurrences === 1 &&
      targetIndex > 0 &&
      files[targetIndex - 1] === previous,
  };
}

export function findForbiddenAuditFields(fields: Iterable<string>) {
  return [...fields]
    .filter((field) => /(?:payload|rule|match|error)/i.test(field))
    .sort();
}

function arraysEqual(left: string[], right: string[]) {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}

function compareJson(left: object, right: object) {
  return JSON.stringify(left).localeCompare(JSON.stringify(right));
}

function summarize(values: string[]) {
  return values.length === 0
    ? "none"
    : values
        .map((value) => value.slice(0, 64).replace(/\s+/g, " "))
        .join(" | ");
}

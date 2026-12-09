import { existsSync, readFileSync } from "node:fs";

import { getTableName, SQL } from "drizzle-orm";
import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";

import { fusionRun } from "#/db/schema";

// Static declarations only. This script never opens a database and does not
// prove that PostgreSQL has applied migration 0099.
const filename = "0099_fusion_runs.sql";
const migrationPath = `drizzle/${filename}`;
const failures: string[] = [];
let total = 0;

check("0099 migration exists", existsSync(migrationPath));
const migration = existsSync(migrationPath)
  ? stripSqlComments(readFileSync(migrationPath, "utf8"))
  : "";

for (const runner of [
  "scripts/apply-sql-migrations.ts",
  "scripts/apply-sql-migrations.mjs",
]) {
  const files = Array.from(
    readFileSync(runner, "utf8").matchAll(/['"](\d{4}_[^'"\n]+\.sql)['"]/g),
    (match) => match[1],
  );
  const occurrences = files.filter((file) => file === filename).length;
  check(
    `${runner} registers ${filename} exactly once (found ${occurrences})`,
    occurrences === 1,
  );
}

const statements = migration
  .split(/\s*(?:-->\s*statement-breakpoint|;)\s*/)
  .map((statement) => statement.trim())
  .filter(Boolean);
const unexpectedStatements = statements.filter(
  (statement) =>
    !/^CREATE TABLE IF NOT EXISTS\s+/i.test(statement) &&
    !/^CREATE (?:UNIQUE )?INDEX IF NOT EXISTS\s+/i.test(statement),
);
check(
  `0099 is expand-only (unexpected statements: ${summarize(unexpectedStatements)})`,
  statements.length > 0 && unexpectedStatements.length === 0,
);
check(
  "0099 does not create a table from query results",
  !/\bAS\s+(?:WITH\b|SELECT\b)/i.test(migration),
);

const config = getTableConfig(fusionRun);
const dialect = new PgDialect();
check("Drizzle table is fusion_run", config.name === "fusion_run");

const tableBody = extractCreateTableBody(migration, config.name);
check("0099 creates fusion_run", tableBody !== undefined);
const sqlColumns = tableBody ? parseColumns(tableBody) : new Map();
const schemaColumnNames = config.columns.map((column) => column.name).sort();
const sqlColumnNames = [...sqlColumns.keys()].sort();
check(
  `fusion_run column set matches schema (SQL: ${sqlColumnNames.join(", ")})`,
  arraysEqual(schemaColumnNames, sqlColumnNames),
);

for (const column of config.columns) {
  const sqlColumn = sqlColumns.get(column.name);
  check(
    `fusion_run.${column.name} type matches ${column.getSQLType()}`,
    sqlColumn?.type === normalizeType(column.getSQLType()),
  );
  check(
    `fusion_run.${column.name} nullability matches schema`,
    sqlColumn !== undefined && sqlColumn.notNull === column.notNull,
  );
  check(
    `fusion_run.${column.name} primary-key declaration matches schema`,
    sqlColumn !== undefined && sqlColumn.primaryKey === column.primary,
  );
  check(
    `fusion_run.${column.name} default declaration matches schema`,
    sqlColumn !== undefined &&
      sqlColumn.defaultExpression ===
        (column.default instanceof SQL
          ? normalizeExpression(dialect.sqlToQuery(column.default).sql)
          : undefined),
  );
}

const schemaForeignKeys = config.foreignKeys
  .map((foreignKey) => {
    const reference = foreignKey.reference();
    return {
      columns: reference.columns.map((column) => column.name),
      foreignTable: getTableName(reference.foreignTable),
      foreignColumns: reference.foreignColumns.map((column) => column.name),
      onDelete: foreignKey.onDelete ?? "no action",
    };
  })
  .sort(compareJson);
const sqlForeignKeys = [...sqlColumns.values()]
  .flatMap((column) =>
    column.reference
      ? [
          {
            columns: [column.name],
            foreignTable: column.reference.table,
            foreignColumns: [column.reference.column],
            onDelete: column.reference.onDelete,
          },
        ]
      : [],
  )
  .sort(compareJson);
check(
  `fusion_run foreign keys match schema (SQL: ${JSON.stringify(sqlForeignKeys)})`,
  JSON.stringify(sqlForeignKeys) === JSON.stringify(schemaForeignKeys),
);

const schemaIndexes = config.indexes
  .map((index) => ({
    name: index.config.name,
    columns: index.config.columns.flatMap((column) =>
      "name" in column && typeof column.name === "string" ? [column.name] : [],
    ),
    unique: index.config.unique,
  }))
  .sort(compareJson);
const sqlIndexes = parseIndexes(migration, config.name).sort(compareJson);
check(
  `fusion_run indexes match schema (SQL: ${JSON.stringify(sqlIndexes)})`,
  JSON.stringify(sqlIndexes) === JSON.stringify(schemaIndexes),
);

const packageJson = JSON.parse(readFileSync("package.json", "utf8"));
check(
  "package exposes the focused Fusion schema gate",
  packageJson.scripts?.["fusion-runs-schema:check"] ===
    "tsx scripts/check-fusion-runs-schema-contract.ts",
);

if (failures.length > 0) {
  console.error(
    `Fusion runs schema contract failed (${failures.length}/${total}):`,
  );
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(
    `Fusion runs schema contract passed (${total} checks). Static declarations only; database application and enforcement were not tested.`,
  );
}

function check(name: string, passed: boolean) {
  total += 1;
  if (!passed) failures.push(name);
}

function stripSqlComments(source: string) {
  return source.replace(/--(?!>)[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
}

function extractCreateTableBody(source: string, table: string) {
  const startPattern = new RegExp(
    `CREATE TABLE IF NOT EXISTS\\s+(?:public\\.)?"${table}"\\s*\\(`,
    "i",
  );
  const match = startPattern.exec(source);
  if (!match) return undefined;
  const bodyStart = match.index + match[0].length;
  let depth = 1;
  for (let index = bodyStart; index < source.length; index += 1) {
    if (source[index] === "(") depth += 1;
    if (source[index] === ")") depth -= 1;
    if (depth === 0) return source.slice(bodyStart, index);
  }
  return undefined;
}

type SqlColumn = {
  name: string;
  type: string;
  notNull: boolean;
  primaryKey: boolean;
  defaultExpression?: string;
  reference?: {
    table: string;
    column: string;
    onDelete: string;
  };
};

function parseColumns(body: string) {
  const columns = new Map<string, SqlColumn>();
  for (const rawLine of body.split("\n")) {
    const line = rawLine.trim().replace(/,$/, "");
    const match = /^"([^"]+)"\s+([a-z]+(?:\([^)]*\))?)(.*)$/i.exec(line);
    if (!match) continue;
    const [, name, type, qualifiers] = match;
    const reference = /REFERENCES\s+(?:public\.)?"([^"]+)"\s*\(\s*"([^"]+)"\s*\)(?:\s+ON DELETE\s+([A-Z ]+?))?(?=\s+(?:ON UPDATE|NOT NULL|DEFAULT|PRIMARY|UNIQUE|CHECK)\b|$)/i.exec(
      qualifiers,
    );
    columns.set(name, {
      name,
      type: normalizeType(type),
      notNull: /\bNOT NULL\b/i.test(qualifiers) || /\bPRIMARY KEY\b/i.test(qualifiers),
      primaryKey: /\bPRIMARY KEY\b/i.test(qualifiers),
      defaultExpression: parseDefaultExpression(qualifiers),
      reference: reference
        ? {
            table: reference[1],
            column: reference[2],
            onDelete: reference[3]?.trim().toLowerCase() ?? "no action",
          }
        : undefined,
    });
  }
  return columns;
}

function parseIndexes(source: string, table: string) {
  return Array.from(
    source.matchAll(
      new RegExp(
        `CREATE\\s+(UNIQUE\\s+)?INDEX IF NOT EXISTS\\s+"([^"]+)"\\s+ON\\s+(?:public\\.)?"${table}"(?:\\s+USING\\s+\\w+)?\\s*\\(([^)]+)\\)`,
        "gi",
      ),
    ),
    (match) => ({
      name: match[2],
      columns: Array.from(match[3].matchAll(/"([^"]+)"/g), (item) => item[1]),
      unique: Boolean(match[1]),
    }),
  );
}

function normalizeType(type: string) {
  return type.trim().replace(/\s+/g, " ").toLowerCase();
}

function parseDefaultExpression(qualifiers: string) {
  const match = /\bDEFAULT\s+(.+?)(?=\s+(?:NOT NULL|PRIMARY KEY|UNIQUE|CHECK|REFERENCES)\b|$)/i.exec(
    qualifiers,
  );
  return match ? normalizeExpression(match[1]) : undefined;
}

function normalizeExpression(expression: string) {
  return expression.trim().replace(/\s+/g, " ").toLowerCase();
}

function arraysEqual(left: string[], right: string[]) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function compareJson(left: object, right: object) {
  return JSON.stringify(left).localeCompare(JSON.stringify(right));
}

function summarize(values: string[]) {
  return values.length === 0
    ? "none"
    : values.map((value) => value.slice(0, 48).replace(/\s+/g, " ")).join(" | ");
}

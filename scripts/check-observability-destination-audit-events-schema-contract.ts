import { existsSync, readFileSync } from "node:fs";

import { getTableName, SQL } from "drizzle-orm";
import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";

import { observabilityDestinationAuditEvent } from "#/db/schema";

// Static declarations only. This script never opens a database and does not
// prove that PostgreSQL has applied migration 0102.
const filename = "0102_observability_destination_audit_events.sql";
const migrationPath = `drizzle/${filename}`;
const failures: string[] = [];
let total = 0;

check("0102 migration exists", existsSync(migrationPath));
const migration = existsSync(migrationPath)
  ? stripSqlComments(readFileSync(migrationPath, "utf8"))
  : "";

const statements = migration
  .split(/\s*(?:-->\s*statement-breakpoint|;)\s*/)
  .map((statement) => statement.trim())
  .filter(Boolean);
const unexpectedStatements = statements.filter(
  (statement) =>
    !/^CREATE TABLE IF NOT EXISTS\s+/i.test(statement) &&
    !/^CREATE INDEX IF NOT EXISTS\s+/i.test(statement),
);
check(
  `0102 is create-only (unexpected statements: ${summarize(unexpectedStatements)})`,
  statements.length > 0 && unexpectedStatements.length === 0,
);
check(
  "0102 contains no data mutation statements",
  !statements.some((statement) =>
    /^(?:INSERT|UPDATE|DELETE|TRUNCATE)\b/i.test(statement),
  ),
);
check(
  "0102 contains no destructive or trigger statements",
  !/\b(?:ALTER|DROP|TRIGGER|RULE)\b/i.test(migration),
);

const config = getTableConfig(observabilityDestinationAuditEvent);
const dialect = new PgDialect();
check(
  "Drizzle table is observability_destination_audit_event",
  config.name === "observability_destination_audit_event",
);

const tableBody = extractCreateTableBody(migration, config.name);
check(
  "0102 creates observability_destination_audit_event",
  tableBody !== undefined,
);
const tableItems = tableBody ? splitTopLevel(tableBody) : [];
const sqlColumns = parseColumns(tableItems);
const expectedColumns = [
  "action",
  "actor_user_id",
  "destination_id",
  "id",
  "occurred_at",
  "workspace_id",
];
check(
  "audit rows contain only identity, scope, action, actor, and time",
  arraysEqual([...sqlColumns.keys()].sort(), expectedColumns),
);
const schemaColumns = new Map(
  config.columns.map((column) => [
    column.name,
    {
      type: normalizeType(column.getSQLType()),
      notNull: column.notNull,
      primaryKey: column.primary,
      defaultExpression:
        column.default instanceof SQL
          ? normalizeExpression(dialect.sqlToQuery(column.default).sql)
          : undefined,
    },
  ]),
);
check(
  `column names align (SQL: ${[...sqlColumns.keys()].sort().join(", ")})`,
  arraysEqual([...schemaColumns.keys()].sort(), [...sqlColumns.keys()].sort()),
);
for (const [name, schemaColumn] of schemaColumns) {
  check(
    `${name} definition aligns`,
    JSON.stringify(sqlColumns.get(name)) === JSON.stringify(schemaColumn),
  );
}

const schemaForeignKeys = config.foreignKeys
  .map((foreignKey) => {
    const reference = foreignKey.reference();
    return {
      name: foreignKey.getName(),
      columns: reference.columns.map((column) => column.name),
      foreignTable: getTableName(reference.foreignTable),
      foreignColumns: reference.foreignColumns.map((column) => column.name),
      onDelete: foreignKey.onDelete ?? "no action",
      onUpdate: foreignKey.onUpdate ?? "no action",
    };
  })
  .sort(compareJson);
const sqlForeignKeys = parseForeignKeys(tableItems).sort(compareJson);
check(
  `foreign keys align (SQL: ${JSON.stringify(sqlForeignKeys)})`,
  JSON.stringify(sqlForeignKeys) === JSON.stringify(schemaForeignKeys),
);
check(
  "foreign-key deletion behavior preserves actor-nullability and scoped cleanup",
  JSON.stringify(sqlForeignKeys) ===
    JSON.stringify(
      [
        {
          name: "observability_destination_audit_event_actor_user_id_user_id_fk",
          columns: ["actor_user_id"],
          foreignTable: "user",
          foreignColumns: ["id"],
          onDelete: "set null",
          onUpdate: "no action",
        },
        {
          name: "observability_destination_audit_event_destination_scope_fk",
          columns: ["destination_id", "workspace_id"],
          foreignTable: "observability_destination",
          foreignColumns: ["id", "workspace_id"],
          onDelete: "cascade",
          onUpdate: "no action",
        },
      ].sort(compareJson),
    ),
);

const schemaIndexes = config.indexes
  .map((indexDefinition) => ({
    name: indexDefinition.config.name,
    columns: indexDefinition.config.columns.flatMap((column) =>
      "name" in column && typeof column.name === "string" ? [column.name] : [],
    ),
  }))
  .sort(compareJson);
const sqlIndexes = parseIndexes(migration, config.name).sort(compareJson);
check(
  `indexes align (SQL: ${JSON.stringify(sqlIndexes)})`,
  JSON.stringify(sqlIndexes) === JSON.stringify(schemaIndexes),
);

const schemaChecks = config.checks
  .map((constraint) => ({
    name: constraint.name,
    expression: normalizeCheckExpression(
      dialect.sqlToQuery(constraint.value).sql,
      config.name,
    ),
  }))
  .sort(compareJson);
const sqlChecks = parseChecks(tableItems, config.name).sort(compareJson);
check(
  `CHECK constraints align (SQL: ${JSON.stringify(sqlChecks)})`,
  JSON.stringify(sqlChecks) === JSON.stringify(schemaChecks),
);
check(
  "action is constrained to destination lifecycle transitions",
  sqlChecks.some(
    (constraint) =>
      constraint.name === "observability_destination_audit_action_check" &&
      constraint.expression ===
        `"action" in ('created', 'enabled', 'disabled', 'deleted')`,
  ),
);

if (failures.length > 0) {
  console.error(
    `Observability destination audit events schema contract failed (${failures.length}/${total}):`,
  );
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(
    `Observability destination audit events schema contract passed (${total} checks). Static declarations only; database application and enforcement were not tested.`,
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

function splitTopLevel(source: string) {
  const items: string[] = [];
  let start = 0;
  let depth = 0;
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (character === "'" && source[index - 1] !== "\\") quoted = !quoted;
    if (quoted) continue;
    if (character === "(") depth += 1;
    if (character === ")") depth -= 1;
    if (character === "," && depth === 0) {
      items.push(source.slice(start, index).trim());
      start = index + 1;
    }
  }
  items.push(source.slice(start).trim());
  return items.filter(Boolean);
}

function parseColumns(items: string[]) {
  const columns = new Map<
    string,
    {
      type: string;
      notNull: boolean;
      primaryKey: boolean;
      defaultExpression?: string;
    }
  >();
  for (const item of items) {
    const match = /^"([^"]+)"\s+([a-z]+(?:\([^)]*\))?)([\s\S]*)$/i.exec(item);
    if (!match) continue;
    const qualifiers = match[3];
    columns.set(match[1], {
      type: normalizeType(match[2]),
      notNull:
        /\bNOT NULL\b/i.test(qualifiers) || /\bPRIMARY KEY\b/i.test(qualifiers),
      primaryKey: /\bPRIMARY KEY\b/i.test(qualifiers),
      defaultExpression: parseDefaultExpression(qualifiers),
    });
  }
  return columns;
}

function parseForeignKeys(items: string[]) {
  return items.flatMap((item) => {
    const match =
      /^CONSTRAINT\s+"([^"]+)"\s+FOREIGN KEY\s*\(([^)]+)\)\s+REFERENCES\s+(?:"?public"?\.)?"([^"]+)"\s*\(([^)]+)\)\s+ON DELETE\s+([a-z ]+?)\s+ON UPDATE\s+([a-z ]+)$/i.exec(
        item.replace(/\s+/g, " ").trim(),
      );
    return match
      ? [
          {
            name: match[1],
            columns: quotedNames(match[2]),
            foreignTable: match[3],
            foreignColumns: quotedNames(match[4]),
            onDelete: match[5].trim().toLowerCase(),
            onUpdate: match[6].trim().toLowerCase(),
          },
        ]
      : [];
  });
}

function parseIndexes(source: string, table: string) {
  return Array.from(
    source.matchAll(
      new RegExp(
        `CREATE INDEX IF NOT EXISTS\\s+"([^"]+)"\\s+ON\\s+(?:public\\.)?"${table}"(?:\\s+USING\\s+\\w+)?\\s*\\(([^)]+)\\)`,
        "gi",
      ),
    ),
    (match) => ({ name: match[1], columns: quotedNames(match[2]) }),
  );
}

function parseChecks(items: string[], table: string) {
  return items.flatMap((item) => {
    const match = /^CONSTRAINT\s+"([^"]+)"\s+CHECK\s*\(([\s\S]*)\)$/i.exec(
      item,
    );
    return match
      ? [
          {
            name: match[1],
            expression: normalizeCheckExpression(match[2], table),
          },
        ]
      : [];
  });
}

function quotedNames(source: string) {
  return Array.from(source.matchAll(/"([^"]+)"/g), (match) => match[1]);
}

function parseDefaultExpression(qualifiers: string) {
  const match =
    /\bDEFAULT\s+(.+?)(?=\s+(?:NOT NULL|PRIMARY KEY|UNIQUE|CHECK|REFERENCES)\b|$)/i.exec(
      qualifiers,
    );
  return match ? normalizeExpression(match[1]) : undefined;
}

function normalizeCheckExpression(expression: string, table: string) {
  return normalizeExpression(
    expression.replaceAll(`"${table}".`, "").replace(/^\((.*)\)$/s, "$1"),
  );
}

function normalizeExpression(expression: string) {
  return expression.trim().replace(/\s+/g, " ").toLowerCase();
}

function normalizeType(type: string) {
  return type.trim().replace(/\s+/g, " ").toLowerCase();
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
        .map((value) => value.slice(0, 48).replace(/\s+/g, " "))
        .join(" | ");
}

import { existsSync, readFileSync } from "node:fs";

import { getTableName, SQL } from "drizzle-orm";
import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";

import {
  observabilityDeliveryEvent,
  observabilityDestination,
} from "#/db/schema";

// Static declarations only. This script never opens a database and does not
// prove that PostgreSQL has applied migration 0101.
const filename = "0101_observability_delivery_events.sql";
const previousFilename = "0100_provider_channel_billing_attribution.sql";
const nextFilename = "0102_observability_destination_audit_events.sql";
const migrationPath = `drizzle/${filename}`;
const failures: string[] = [];
let total = 0;

check("0101 migration exists", existsSync(migrationPath));
const migration = existsSync(migrationPath)
  ? stripSqlComments(readFileSync(migrationPath, "utf8"))
  : "";

for (const runner of [
  "scripts/apply-sql-migrations.ts",
  "scripts/apply-sql-migrations.mjs",
]) {
  check(`${runner} exists`, existsSync(runner));
  const registration = inspectMigrationRunnerRegistration(
    existsSync(runner) ? readFileSync(runner, "utf8") : "",
    filename,
    previousFilename,
    nextFilename,
  );
  check(
    `${runner} registers ${previousFilename} exactly once (found ${registration.previousOccurrences})`,
    registration.previousOccurrences === 1,
  );
  check(
    `${runner} registers ${filename} exactly once (found ${registration.occurrences})`,
    registration.occurrences === 1,
  );
  check(
    `${runner} registers ${nextFilename} exactly once (found ${registration.nextOccurrences})`,
    registration.nextOccurrences === 1,
  );
  check(
    `${runner} orders ${filename} immediately after ${previousFilename}`,
    registration.afterPrevious,
  );
  check(
    `${runner} orders ${filename} immediately before ${nextFilename}`,
    registration.beforeNext,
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
  `0101 is create-only (unexpected statements: ${summarize(unexpectedStatements)})`,
  statements.length > 0 && unexpectedStatements.length === 0,
);
const destructiveOperations = findDestructiveMigrationOperations(migration);
check(
  `0101 contains no destructive migration SQL (found: ${destructiveOperations.join(", ") || "none"})`,
  destructiveOperations.length === 0,
);

const config = getTableConfig(observabilityDeliveryEvent);
const destinationConfig = getTableConfig(observabilityDestination);
const dialect = new PgDialect();
check(
  "Drizzle table is observability_delivery_event",
  config.name === "observability_delivery_event",
);
for (const [name, columns] of [
  ["observability_destination_id_user_workspace_unique", ["id", "user_id", "workspace_id"]],
  ["observability_destination_id_workspace_unique", ["id", "workspace_id"]],
] as const) {
  const schemaIndex = destinationConfig.indexes.find(
    (indexDefinition) => indexDefinition.config.name === name,
  );
  const schemaColumns = schemaIndex?.config.columns.flatMap((column) =>
    "name" in column && typeof column.name === "string" ? [column.name] : [],
  );
  check(
    `${name} is unique in Drizzle with ordered scope columns`,
    schemaIndex?.config.unique === true && arraysEqual(schemaColumns ?? [], [...columns]),
  );
  check(
    `${name} is created by 0101 with ordered scope columns`,
    new RegExp(
      `CREATE UNIQUE INDEX IF NOT EXISTS\\s+"${name}"\\s+ON\\s+"observability_destination"(?:\\s+USING btree)?\\s*\\(\\s*${columns.map((column) => `"${column}"`).join("\\s*,\\s*")}\\s*\\)`,
      "i",
    ).test(migration),
  );
}

const tableBody = extractCreateTableBody(migration, config.name);
check("0101 creates observability_delivery_event", tableBody !== undefined);
const tableItems = tableBody ? splitTopLevel(tableBody) : [];
const sqlColumns = parseColumns(tableItems);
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

if (failures.length > 0) {
  console.error(
    `Observability delivery events schema contract failed (${failures.length}/${total}):`,
  );
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(
    `Observability delivery events schema contract passed (${total} checks). Static declarations only; database application and enforcement were not tested.`,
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

export function inspectMigrationRunnerRegistration(
  source: string,
  target: string,
  previous: string,
  next: string,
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
  const nextOccurrences = files.filter((file) => file === next).length;

  return {
    occurrences: targetIndexes.length,
    previousOccurrences,
    nextOccurrences,
    afterPrevious:
      previousOccurrences === 1 &&
      targetIndex > 0 &&
      files[targetIndex - 1] === previous,
    beforeNext:
      nextOccurrences === 1 &&
      targetIndex >= 0 &&
      targetIndex < files.length - 1 &&
      files[targetIndex + 1] === next,
  };
}

export function findDestructiveMigrationOperations(source: string) {
  const tokens = tokenizeSql(stripSqlComments(source));
  const operations = new Set<string>();

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    const previous = tokens[index - 1];
    if (token === "DROP" || token === "TRUNCATE") operations.add(token);
    if (token === "DELETE" && previous !== "ON") operations.add(token);
    if (token === "UPDATE" && previous !== "ON") operations.add(token);
  }

  return [...operations].sort();
}

function tokenizeSql(source: string) {
  const tokens: string[] = [];
  let index = 0;

  while (index < source.length) {
    const character = source[index];
    if (character === "'" || character === '"') {
      const quote = character;
      index += 1;
      while (index < source.length) {
        if (source[index] === quote && source[index + 1] === quote) {
          index += 2;
          continue;
        }
        if (source[index] === quote) {
          index += 1;
          break;
        }
        index += 1;
      }
      continue;
    }
    if (/[A-Za-z_]/.test(character)) {
      const start = index;
      index += 1;
      while (index < source.length && /[A-Za-z0-9_$]/.test(source[index])) {
        index += 1;
      }
      tokens.push(source.slice(start, index).toUpperCase());
      continue;
    }
    index += 1;
  }

  return tokens;
}

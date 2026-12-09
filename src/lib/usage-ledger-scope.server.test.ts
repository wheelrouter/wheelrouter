import { execFileSync } from 'node:child_process';
import { and, eq, sql } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usageEvent } from '#/db/schema';
import { buildUsageLedgerScope, currentUsageLedgerScope } from './usage-ledger-scope.server';

const dialect = new PgDialect();
const native = { instanceId: 'sandbox-ledger', environment: 'test', origin: 'http://127.0.0.1:8091' } as const;

afterEach(() => vi.unstubAllEnvs());

describe('usage ledger identity', () => {
  it('requires all native provenance fields to be null for the legacy ledger', () => {
    const query = dialect.sqlToQuery(buildUsageLedgerScope(null));
    expect(query.params).toEqual([]);
    for (const field of ['native_instance_id', 'native_environment', 'native_origin']) {
      expect(query.sql).toContain(`"${field}" is null`);
    }
    expect(query.sql).not.toContain(' or ');
  });

  it('matches all three native identity fields in addition to owner/key scope', () => {
    const query = dialect.sqlToQuery(and(
      eq(usageEvent.userId, 'owner'), eq(usageEvent.apiKeyId, 'key'), buildUsageLedgerScope(native),
    )!);
    expect(query.params).toEqual(['owner', 'key', native.instanceId, native.environment, native.origin]);
    expect(query.sql).toContain('"user_id" =');
    expect(query.sql).toContain('"api_key_id" =');
    expect(query.sql).not.toContain(' or ');
  });

  it('fails closed when managed mode is enabled but configuration is incomplete', () => {
    vi.stubEnv('SUB2API_MANAGED_ENABLED', 'true');
    vi.stubEnv('SUB2API_MANAGED_API_BASE_URL', '');
    expect(() => currentUsageLedgerScope()).toThrow('managed_core_not_configured');
  });

  it('uses the legacy scope only when managed mode is disabled', () => {
    vi.stubEnv('SUB2API_MANAGED_ENABLED', 'false');
    expect(dialect.sqlToQuery(currentUsageLedgerScope())).toEqual(dialect.sqlToQuery(buildUsageLedgerScope(null)));
  });
});

// Explicit local acceptance only. The connection creates TEMP tables inside a
// rolled-back transaction; it never changes application tables or balances.
it.runIf(process.env.USAGE_LEDGER_POSTGRES_CHECK === 'true')('executes isolation against PostgreSQL', () => {
  const selectIds = (scope: Parameters<typeof buildUsageLedgerScope>[0]) => {
    const predicate = and(eq(usageEvent.userId, 'owner'), eq(usageEvent.apiKeyId, 'key'), buildUsageLedgerScope(scope));
    const query = dialect.sqlToQuery(sql`select coalesce(string_agg(id, ',' order by id), 'empty') from ${usageEvent} where ${predicate}`);
    // Only synthetic values from this test are interpolated into the SQL input.
    return query.sql.replace(/\$(\d+)/g, (_, index: string) => `'${String(query.params[Number(index) - 1]).replaceAll("'", "''")}'`) + ';';
  };
  const output = execFileSync('docker', ['exec', '-i', 'agw-p1-postgres', 'psql', '-X', '-qAt', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], {
    encoding: 'utf8',
    input: `BEGIN;
      CREATE TEMP TABLE usage_event (id text, user_id text, api_key_id text, native_instance_id text, native_environment text, native_origin text);
      INSERT INTO usage_event VALUES
        ('legacy','owner','key',null,null,null),
        ('native','owner','key','sandbox-ledger','test','http://127.0.0.1:8091'),
        ('live','owner','key','sandbox-ledger','live','http://127.0.0.1:8091'),
        ('instance','owner','key','another-instance','test','http://127.0.0.1:8091'),
        ('origin','owner','key','sandbox-ledger','test','http://127.0.0.1:8092'),
        ('partial','owner','key',null,'test',null),
        ('other-owner','other','key','sandbox-ledger','test','http://127.0.0.1:8091'),
        ('other-key','owner','other','sandbox-ledger','test','http://127.0.0.1:8091');
      ${selectIds(null)}
      ${selectIds(native)}
      ${selectIds({ ...native, environment: 'live' })}
      ROLLBACK;`,
  });
  expect(output.trim().split('\n')).toEqual(['legacy', 'native', 'live']);
});

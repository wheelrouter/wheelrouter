import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const captured = vi.hoisted(() => ({ filters: [] as SQL[], joins: [] as SQL[], orders: [] as SQL[][] }));
vi.mock('#/db', async (importOriginal) => ({
  ...await importOriginal<typeof import('#/db')>(),
  db: {
    select: () => {
      const chain = {
        from: () => chain,
        leftJoin: () => chain,
        innerJoin: (_table: unknown, condition: SQL) => { captured.joins.push(condition); return chain; },
        where: (condition: SQL) => { captured.filters.push(condition); return chain; },
        groupBy: () => chain,
        orderBy: (...order: SQL[]) => { captured.orders.push(order); return chain; },
        limit: () => chain,
        then: (resolve: (rows: never[]) => unknown) => Promise.resolve([]).then(resolve),
      };
      return chain;
    },
  },
}));

import { getGenerationForApiKey, getGenerationForUser } from './usage.server';
import { getActivityAnalyticsForUser } from './activity-analytics.server';
import { getGenerationContentForUser } from './generation-content.server';
import { createGenerationFeedbackForUser, listGenerationFeedbackForUser } from './generation-feedback.server';
import { auditOldPendingStreamingUsage } from './stream-accounting-audit.server';

const dialect = new PgDialect();
beforeEach(() => {
  captured.filters.length = 0;
  captured.joins.length = 0;
  captured.orders.length = 0;
  vi.stubEnv('SUB2API_MANAGED_ENABLED', 'true');
  vi.stubEnv('SUB2API_MANAGED_ENVIRONMENT', 'test');
  vi.stubEnv('SUB2API_MANAGED_INSTANCE_ID', 'sandbox-queries');
  vi.stubEnv('SUB2API_MANAGED_API_BASE_URL', 'http://127.0.0.1:8091/api/v1');
  vi.stubEnv('SUB2API_MANAGED_ADMIN_KEY', 'synthetic-test-only');
  vi.stubEnv('SUB2API_MANAGED_SECRET', 'synthetic-test-secret-not-a-real-key-123');
  vi.stubEnv('SUB2API_MANAGED_GROUP_ID', '1');
  vi.stubEnv('SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD', '1000000');
  vi.stubEnv('SUB2API_MANAGED_SANDBOX', 'isolated');
});
afterEach(() => vi.unstubAllEnvs());

function expectScopedQueries(count: number) {
  expect(captured.filters).toHaveLength(count);
  for (const filter of captured.filters) {
    const query = dialect.sqlToQuery(filter);
    expect(query.params).toEqual(expect.arrayContaining(['owner', 'sandbox-queries', 'test', 'http://127.0.0.1:8091']));
    for (const field of ['user_id', 'native_instance_id', 'native_environment', 'native_origin']) {
      expect(query.sql).toContain(`"${field}" =`);
    }
  }
}

describe('account usage query boundaries', () => {
  it('keeps generation ID, owner and key authorization alongside the ledger filter', async () => {
    expect(await getGenerationForApiKey({ generationId: 'generation', userId: 'owner', apiKeyId: 'key' })).toBeNull();
    expectScopedQueries(1);
    expect(dialect.sqlToQuery(captured.filters[0]).params).toEqual(expect.arrayContaining(['generation', 'key']));
    expect(dialect.sqlToQuery(captured.filters[0]).sql).toContain('"api_key_id" =');
  });

  it('scopes management-key generation metadata by owner and ledger', async () => {
    expect(await getGenerationForUser({ generationId: 'generation', userId: 'owner' })).toBeNull();
    expectScopedQueries(1);
  });

  it('scopes every Activity chart and model/provider/key/app aggregate', async () => {
    await getActivityAnalyticsForUser('owner', '7d', new Date('2026-09-21T00:00:00Z'), 'workspace', 'openai', 'guardrail', 'tokens');
    expectScopedQueries(5);
    for (const filter of captured.filters) {
      expect(dialect.sqlToQuery(filter).params).toContain('workspace');
      expect(dialect.sqlToQuery(filter).params).toContain('openai');
      expect(dialect.sqlToQuery(filter).params).toEqual(expect.arrayContaining([
        'workspace_monthly_budget_exceeded',
        'insufficient_credits',
      ]));
      expect(dialect.sqlToQuery(filter).sql).toContain('"status_code"::int >= 400');
    }
    expect(captured.orders).toHaveLength(5);
    for (const order of captured.orders.slice(1)) {
      expect(dialect.sqlToQuery(order[0]).sql).toContain('sum("usage_event"."total_tokens")')
      expect(dialect.sqlToQuery(order[0]).sql).toContain('desc')
      expect(dialect.sqlToQuery(order[1]).sql).toContain('asc')
    }
  });

  it('orders the default rollup cohort by requests with stable label ties', async () => {
    await getActivityAnalyticsForUser(
      'owner',
      '7d',
      new Date('2026-09-21T00:00:00Z'),
    );

    expectScopedQueries(5);
    expect(captured.orders).toHaveLength(5);
    for (const order of captured.orders.slice(1)) {
      expect(dialect.sqlToQuery(order[0]).sql).toContain('count(*) desc');
      expect(dialect.sqlToQuery(order[1]).sql).toContain('asc');
    }
  });

  it.each([
    ['cost', 'sum("usage_event"."cost_micro_usd")'],
    ['latency', 'avg("usage_event"."latency_ms") desc nulls last'],
  ] as const)('orders all four rollups by %s with stable label ties', async (metric, expression) => {
    await getActivityAnalyticsForUser(
      'owner',
      '7d',
      new Date('2026-09-21T00:00:00Z'),
      'workspace',
      'openai',
      'success',
      metric,
    );

    expectScopedQueries(5);
    for (const order of captured.orders.slice(1)) {
      expect(dialect.sqlToQuery(order[0]).sql).toContain(expression);
      expect(dialect.sqlToQuery(order[0]).sql).toContain('desc');
      expect(dialect.sqlToQuery(order[1]).sql).toContain('asc');
    }
  });

  it('joins retained content to the same owned generation and its ledger', async () => {
    expect(await getGenerationContentForUser({ generationId: 'generation', userId: 'owner' })).toBeNull();
    expectScopedQueries(1);
    const join = dialect.sqlToQuery(captured.joins[0]).sql;
    expect(join).toContain('"usage_event"."id" = "generation_content"."generation_id"');
    expect(join).toContain('"usage_event"."user_id" = "generation_content"."user_id"');
    expect(dialect.sqlToQuery(captured.filters[0]).sql).toContain('"expires_at" > now()');
  });

  it('checks the owned generation ledger before feedback writes and reads', async () => {
    expect(await createGenerationFeedbackForUser({ generationId: 'generation', userId: 'owner', category: 'other' })).toBeNull();
    expect(await listGenerationFeedbackForUser({ generationId: 'generation', userId: 'owner' })).toEqual([]);
    expectScopedQueries(2);
  });

  it('keeps the pending stream accounting audit inside the active ledger', async () => {
    await expect(auditOldPendingStreamingUsage({
      before: new Date('2026-09-21T00:00:00Z'),
      limit: 25,
    })).resolves.toEqual({ candidates: [], scanned: 0 });

    expect(captured.filters).toHaveLength(1);
    const query = dialect.sqlToQuery(captured.filters[0]);
    expect(query.params).toEqual(expect.arrayContaining([
      'sandbox-queries',
      'test',
      'http://127.0.0.1:8091',
    ]));
    for (const field of ['native_instance_id', 'native_environment', 'native_origin']) {
      expect(query.sql).toContain(`"${field}" =`);
    }
    expect(query.sql).toContain('"streamed" =');
    expect(query.sql).toContain('"created_at" <=');
  });
});

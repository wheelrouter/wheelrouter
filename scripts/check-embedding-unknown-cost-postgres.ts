import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { eq } from 'drizzle-orm';
import pg from 'pg';

// Run only against an explicitly selected, already-migrated local test database.
const connection = process.env.TEST_DATABASE_URL?.trim();
if (!connection) throw new Error('TEST_DATABASE_URL is required; DATABASE_URL and .env are not read.');
const target = new URL(connection);
if (!['postgres:', 'postgresql:'].includes(target.protocol) ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) ||
    !/^\/agw_embedding_unknown_test(?:_[a-z0-9_-]+)?$/i.test(target.pathname) ||
    target.search || target.hash) {
  throw new Error('Use the dedicated agw_embedding_unknown_test database on loopback without URL overrides.');
}
process.env.DATABASE_URL = connection;
process.env.HTTP_PROXY = '';
process.env.HTTPS_PROXY = '';
process.env.ALL_PROXY = '';
process.env.NO_PROXY = '*';
process.env.OPENAI_API_KEY = '';
process.env.BYOK_ENCRYPTION_KEY = 'local-embedding-test-encryption-secret';

const client = new pg.Client({ connectionString: connection });
await client.connect();
const users: string[] = [];
let server: ReturnType<typeof createServer> | undefined;
try {
  const schema = await client.query<{ is_nullable: string }>(
    "SELECT is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='usage_event' AND column_name='cost_micro_usd'",
  );
  assert.equal(schema.rows[0]?.is_nullable, 'YES', 'Apply migrations through 0080 before this test.');

  const calls: string[] = [];
  server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const body: { input?: string; model?: string } = JSON.parse(Buffer.concat(chunks).toString());
    assert.equal(req.url, '/v1/embeddings');
    assert.equal(req.headers.authorization, 'Bearer fixture-embedding-provider-key');
    const name = body.input ?? '';
    calls.push(name);
    const usage = name === 'positive'
      ? { prompt_tokens: 1000, total_tokens: 1000 }
      : name === 'zero'
        ? { prompt_tokens: 0, total_tokens: 0 }
        : name === 'partial'
          ? { prompt_tokens: 12 }
          : undefined;
    res.writeHead(200, { 'content-type': 'application/json', 'x-request-id': `upstream-${name}` });
    res.end(JSON.stringify({ object: 'list', model: body.model, data: [{ object: 'embedding', index: 0, embedding: [0.1, 0.2] }], ...(usage ? { usage } : {}) }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${address.port}/v1`;

  const { handleEmbeddingsApiPost } = await import('../src/lib/ai/embeddings-api.server');
  const { createProviderCredentialForUser, findByokCredentialsForRoute } = await import('../src/lib/byok.server');
  const { db, runWithRequestDatabase } = await import('../src/db/index');
  const { usageEvent } = await import('../src/db/schema');
  const {
    formatUsageCsvRows, getGenerationForApiKey, getGenerationForUser,
    getApiKeySpendLimit, getUsageQuotaForUser, getUsageSummaryForUser,
    listActivitySummaryForApiKey,
  } = await import('../src/lib/usage.server');
  const { getActivityAnalyticsForUser } = await import('../src/lib/activity-analytics.server');
  const { toOpenRouterManagedApiKey } = await import('../src/lib/api-key-management-api.server');
  const { getPublicModelInsights } = await import('../src/lib/public-model-insights.server');

  async function createFixture(name: string) {
    const userId = randomUUID();
    users.push(userId);
    const workspaceId = randomUUID();
    const keyId = randomUUID();
    const plaintextKey = `sk-agw_${randomUUID()}`;
    const keyHash = createHash('sha256').update(plaintextKey).digest('hex');
    await client.query('INSERT INTO "user"(id,name,email,email_verified,created_at,updated_at) VALUES($1,$2,$3,true,now(),now())', [userId, name, `${userId}@example.test`]);
    await client.query('INSERT INTO workspace(id,user_id,name,slug,created_by) VALUES($1,$2,$3,$4,$2)', [workspaceId, userId, name, randomUUID()]);
    await client.query('INSERT INTO workspace_member(id,workspace_id,user_id,role) VALUES($1,$2,$3,$4)', [randomUUID(), workspaceId, userId, 'owner']);
    await client.query('INSERT INTO api_key(id,name,key_hash,key_prefix,key_last4,user_id,workspace_id,tokens_per_minute) VALUES($1,$2,$3,$4,$5,$6,$7,100000)', [keyId, name, keyHash, 'sk-agw_', 'test', userId, workspaceId]);
    await client.query('INSERT INTO credit_wallet(id,user_id,balance_micro_usd) VALUES($1,$2,1000000)', [randomUUID(), userId]);
    await client.query('INSERT INTO credit_ledger(id,user_id,type,amount_micro_usd,balance_after_micro_usd,billing_environment) VALUES($1,$2,$3,1000000,1000000,$4)', [randomUUID(), userId, 'grant', 'live']);
    await client.query('INSERT INTO user_data_policy(id,user_id,paid_train) VALUES($1,$2,true)', [randomUUID(), userId]);
    const credential = await createProviderCredentialForUser(userId, {
      provider: 'openai', providerKey: 'fixture-embedding-provider-key', workspaceId,
      allowedApiKeyHashes: [keyHash],
    });
    assert.ok(!('error' in credential), JSON.stringify(credential));
    return { userId, workspaceId, keyId, plaintextKey, keyHash };
  }
  type Fixture = Awaited<ReturnType<typeof createFixture>>;
  async function request(fixture: Fixture, name: string) {
    const response = await runWithRequestDatabase(connection!, () => handleEmbeddingsApiPost(new Request('http://gateway.test/v1/embeddings', {
      method: 'POST', headers: { authorization: `Bearer ${fixture.plaintextKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'openai/text-embedding-3-small', input: name }),
    })));
    const body: { usage?: { cost_micro_usd?: number; cost_details?: { estimated_upstream_cost_micro_usd?: number | null } } } = await response.json();
    assert.equal(response.status, 200, `${name}: ${JSON.stringify(body)}`);
    assert.equal(response.headers.get('x-gateway-byok'), 'true');
    assert.equal(body.usage?.cost_micro_usd, 0, 'BYOK has no platform charge');
    const generationId = response.headers.get('x-generation-id');
    assert.ok(generationId);
    const [row] = await db.select().from(usageEvent).where(eq(usageEvent.id, generationId));
    assert.ok(row, `${name}: durable generation missing`);
    assert.equal(row.userId, fixture.userId);
    assert.equal(row.workspaceId, fixture.workspaceId);
    assert.equal(row.apiKeyId, fixture.keyId);
    assert.equal(row.providerRequestId, `upstream-${name}`);
    assert.equal(row.isByok, true);
    assert.equal(row.costMicroUsd, body.usage?.cost_details?.estimated_upstream_cost_micro_usd);
    return row;
  }

  const main = await createFixture('mixed-usage');
  const partial = await createFixture('partial-usage');
  const positive = await request(main, 'positive');
  assert.equal(positive.costMicroUsd, 20);
  const zero = await request(main, 'zero');
  assert.equal(zero.costMicroUsd, 0);
  const missing = await request(main, 'missing');
  assert.equal(missing.costMicroUsd, null);
  const incomplete = await request(partial, 'partial');
  assert.equal(incomplete.costMicroUsd, null);
  assert.equal(incomplete.promptTokens, 12);
  assert.equal(incomplete.totalTokens, 12);

  for (const [fixture, row] of [[main, missing], [partial, incomplete]] as const) {
    const generation = await getGenerationForApiKey({ userId: fixture.userId, apiKeyId: fixture.keyId, generationId: row.id });
    assert.equal(generation?.data.total_cost, null);
    assert.equal(generation.data.total_cost_micro_usd, null);
    assert.equal(generation.data.usage, null);
    assert.equal(generation.data.upstream_id, row.providerRequestId);
    assert.equal(generation.data.tokens_prompt, row.promptTokens);
    const csv = formatUsageCsvRows([{ ...row, workspaceName: 'fixture', workspaceSlug: 'fixture' }]);
    const [header, values] = csv.split('\n').map(line => line.split(','));
    assert.equal(values[header.indexOf('cost_micro_usd')], '');
    assert.equal(values[header.indexOf('prompt_tokens')], String(row.promptTokens));
    assert.equal(values[header.indexOf('provider_request_id')], row.providerRequestId);
    const pendingTokens = await client.query<{ state: string; actual_tokens: number | null }>(
      "SELECT state,actual_tokens FROM api_key_token_reservation WHERE api_key_id=$1 AND state='pending_reconciliation'", [fixture.keyId],
    );
    assert.equal(pendingTokens.rowCount, 1);
    assert.equal(pendingTokens.rows[0].actual_tokens, null);
    const wallet = await client.query<{ balance_micro_usd: number }>('SELECT balance_micro_usd FROM credit_wallet WHERE user_id=$1', [fixture.userId]);
    assert.equal(wallet.rows[0].balance_micro_usd, 1000000);
    const ledger = await client.query<{ type: string }>('SELECT type FROM credit_ledger WHERE user_id=$1', [fixture.userId]);
    assert.deepEqual(ledger.rows.map(entry => entry.type), ['grant']);
  }
  assert.equal(await getGenerationForApiKey({ userId: main.userId, apiKeyId: partial.keyId, generationId: missing.id }), null);
  assert.equal(await getGenerationForUser({ userId: partial.userId, generationId: missing.id }), null);
  const otherWorkspace = randomUUID();
  const otherKey = randomUUID();
  await client.query('INSERT INTO workspace(id,user_id,name,slug,created_by) VALUES($1,$2,$3,$4,$2)', [otherWorkspace, main.userId, 'other workspace', randomUUID()]);
  await client.query('INSERT INTO api_key(id,name,key_hash,key_prefix,key_last4,user_id,workspace_id) VALUES($1,$2,$3,$4,$5,$6,$7)', [otherKey, 'other key', createHash('sha256').update(randomUUID()).digest('hex'), 'sk-agw_', 'test', main.userId, otherWorkspace]);
  assert.equal(await getGenerationForApiKey({ userId: main.userId, apiKeyId: otherKey, generationId: missing.id }), null);
  const otherSummary = await listActivitySummaryForApiKey({ userId: main.userId, apiKeyId: otherKey });
  assert.equal(otherSummary.data.length, 0);
  assert.equal((await listActivitySummaryForApiKey({ userId: partial.userId, apiKeyId: main.keyId })).data.length, 0);
  const route = { userId: main.userId, workspaceId: main.workspaceId, apiKeyHash: main.keyHash, modelId: positive.model, provider: 'openai' as const };
  assert.equal((await findByokCredentialsForRoute(route)).length, 1);
  assert.equal((await findByokCredentialsForRoute({ ...route, workspaceId: otherWorkspace })).length, 0);
  assert.equal((await findByokCredentialsForRoute({ ...route, apiKeyHash: partial.keyHash })).length, 0);
  const partialAnalytics = await getActivityAnalyticsForUser(partial.userId, '24h');
  assert.equal(partialAnalytics.totals.requests, 1);
  assert.equal(partialAnalytics.totals.totalTokens, 12);
  assert.equal(partialAnalytics.totals.unknownCostRequests, 1);

  const activity = await listActivitySummaryForApiKey({ userId: main.userId, apiKeyId: main.keyId });
  assert.equal(activity.data.length, 1);
  assert.equal(activity.data[0].requests, 3);
  assert.equal(activity.data[0].usage, null);
  assert.equal(activity.data[0].byok_usage_inference, null);
  assert.equal(activity.data[0].unknown_cost_requests, 1);
  const analytics = await getActivityAnalyticsForUser(main.userId, '24h');
  assert.equal(analytics.totals.requests, 3);
  assert.equal(analytics.totals.costMicroUsd, 20);
  assert.equal(analytics.totals.unknownCostRequests, 1);
  assert.equal(analytics.totals.unknownByokCostRequests, 1);
  assert.equal(analytics.totals.unknownSpendCostRequests, 0);
  assert.equal(analytics.totals.spendMicroUsd, 0);
  assert.equal(analytics.byKey[0].unknownCostRequests, 1);
  const summary = await getUsageSummaryForUser(main.userId);
  assert.equal(summary.totalCostMicroUsd30d, 20);
  assert.equal(summary.unknownCostRequests, 1);
  const included = await getApiKeySpendLimit(main.keyId, 1000000, 'monthly', true);
  assert.equal(included.allowed, false);
  assert.equal(included.remainingMicroUsd, 0);
  assert.equal(included.unknownCostRequests, 1);
  const excluded = await getApiKeySpendLimit(main.keyId, 1000000, 'monthly', false);
  assert.equal(excluded.allowed, true);
  assert.equal(excluded.remainingMicroUsd, 1000000);
  assert.equal(excluded.unknownCostRequests, 0);
  assert.equal((await getUsageQuotaForUser(main.userId)).allowed, false);
  const managedIncluded = await toOpenRouterManagedApiKey({ id: main.keyId, monthlyBudgetMicroUsd: 1000000, includeByokUsageInLimits: true });
  assert.equal(managedIncluded.usage, null);
  assert.equal(managedIncluded.limit_remaining_micro_usd, 0);
  assert.equal(managedIncluded.limit_exhausted, true);
  const managedExcluded = await toOpenRouterManagedApiKey({ id: main.keyId, monthlyBudgetMicroUsd: 1000000, includeByokUsageInLimits: false });
  assert.equal(managedExcluded.usage, null);
  assert.equal(managedExcluded.limit_remaining_micro_usd, 1000000);
  assert.equal(managedExcluded.limit_exhausted, false);
  // Read the completed window tomorrow so today's UUID-owned samples are included.
  const insights = await getPublicModelInsights(positive.model, new Date(Date.now() + 86400000));
  assert.equal(insights.status, 'available');
  assert.equal(insights.effectivePricing.status, 'cost_unavailable');

  await assert.rejects(client.query(
    'INSERT INTO usage_event(id,user_id,model,provider,status_code,cost_micro_usd,is_byok,api_type) VALUES($1,$2,$3,$4,$5,NULL,false,$6)',
    [randomUUID(), main.userId, 'test', 'openai', '200', 'embeddings'],
  ), (error: unknown) => error instanceof Error && 'code' in error && error.code === '23514');
  assert.equal(calls.length, 4);
  console.log(JSON.stringify({ passed: true, providerCalls: calls.length, checked: [
    'real authentication and workspace BYOK credential', 'known zero and positive cost',
    'missing and partial usage retained with null cost', 'generation ownership and workspace/key isolation',
    'generation metadata and CSV', 'mixed API summary and activity analytics',
    'BYOK include/exclude budget behavior', 'unknown TPM retained', 'wallet and ledger unchanged',
    'non-BYOK null rejected by database', 'managed-key unknown budget metadata', 'public effective pricing unavailable',
  ] }, null, 2));
} finally {
  if (server) {
    server.closeAllConnections();
    const localServer = server;
    await new Promise<void>(resolve => localServer.close(() => resolve()));
  }
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM inference_billing_attempt WHERE billing_request_id IN (SELECT id FROM inference_billing_request WHERE user_id=ANY($1::text[]))', [users]);
    await client.query('DELETE FROM inference_billing_request WHERE user_id=ANY($1::text[])', [users]);
    await client.query('DELETE FROM credit_ledger WHERE user_id=ANY($1::text[])', [users]);
    await client.query('DELETE FROM usage_event WHERE user_id=ANY($1::text[])', [users]);
    await client.query('DELETE FROM credit_wallet WHERE user_id=ANY($1::text[])', [users]);
    await client.query('DELETE FROM "user" WHERE id=ANY($1::text[])', [users]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
    await (globalThis as { pool?: pg.Pool }).pool?.end();
  }
}

import { PgDialect } from 'drizzle-orm/pg-core'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  from: vi.fn(),
  innerJoin: vi.fn(),
  limit: vi.fn(),
  returning: vi.fn(),
  select: vi.fn(),
  selectWhere: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
  updateWhere: vi.fn(),
}))

vi.mock('#/db', () => ({
  db: {
    select: state.select,
    update: state.update,
  },
}))

const {
  getOpenRouterObservabilityDestinationForUser,
  listEnabledDatadogHttpDestinationsForRuntime,
  listEnabledGrafanaHttpDestinationsForRuntime,
  listEnabledNewRelicHttpDestinationsForRuntime,
  listEnabledOtlpHttpDestinationsForRuntime,
  listEnabledPosthogHttpDestinationsForRuntime,
  listEnabledWebhookDestinationsForRuntime,
  maskObservabilityConfigForTest,
  normalizeDestinationCreateInputForTest,
  normalizeDestinationConfigForTest,
  recordObservabilityDestinationDelivery,
} = await import('#/lib/observability-destinations.server')

beforeEach(() => {
  vi.clearAllMocks()
  state.returning.mockResolvedValue([{ id: 'destination_123' }])
  state.update.mockReturnValue({ set: state.set })
  state.set.mockReturnValue({ where: state.updateWhere })
  state.updateWhere.mockReturnValue({ returning: state.returning })
  state.select.mockReturnValue({ from: state.from })
  state.from.mockReturnValue({
    innerJoin: state.innerJoin,
    where: state.selectWhere,
  })
  state.innerJoin.mockReturnValue({ where: state.selectWhere })
  state.selectWhere.mockReturnValue({ limit: state.limit })
  state.limit.mockResolvedValue([])
})

describe('observability destination safety helpers', () => {
  it('accepts JSON object config and rejects non-object payloads', () => {
    expect(
      normalizeDestinationConfigForTest({
        baseUrl: 'https://cloud.langfuse.com',
        publicKey: 'pk-live-1234',
      }),
    ).toEqual({
      value: {
        baseUrl: 'https://cloud.langfuse.com',
        publicKey: 'pk-live-1234',
      },
    })

    expect(normalizeDestinationConfigForTest(['not', 'object'])).toEqual({
      error: 'config must be an object.',
    })
  })

  it('masks secret-like config fields before API responses', () => {
    expect(
      maskObservabilityConfigForTest({
        baseUrl: 'https://cloud.langfuse.com',
        headers: {
          Authorization: 'Bearer must-not-leak',
          'x-tenant': 'also-private',
        },
        nested: { token: 'tok_1234567890' },
      publicKey: 'pk-l-abcdefgh',
      projectKey: 'phc_this-must-never-be-returned',
        secretKey: 'sk-l-1234567890',
        signing_secret: 'a-super-secret-signing-value-that-must-not-leak',
      }),
    ).toEqual({
      baseUrl: 'https://cloud.langfuse.com',
      headers: { Authorization: '****', 'x-tenant': '****' },
      nested: { token: 'tok_...7890' },
      publicKey: 'pk-l...efgh',
      projectKey: '****',
      secretKey: 'sk-l...7890',
      signing_secret: '****',
    })
  })

  it('validates webhook signing secrets before encrypting config', async () => {
    await expect(
      normalizeDestinationCreateInputForTest({
        config: {
          signing_secret: `  ${'s'.repeat(32)}  `,
          url: 'https://events.example.com/webhook',
        },
        name: 'Signed webhook',
        type: 'webhook',
        workspace_id: 'workspace_123',
      }),
    ).resolves.toMatchObject({ value: { encryptedConfig: expect.any(String) } })

    for (const signingSecret of [
      123,
      'too-short',
      'placeholder-secret-that-is-definitely-long-enough',
      's'.repeat(513),
    ]) {
      await expect(
        normalizeDestinationCreateInputForTest({
          config: {
            signing_secret: signingSecret,
            url: 'https://events.example.com/webhook',
          },
          name: 'Invalid webhook',
          type: 'webhook',
          workspace_id: 'workspace_123',
        }),
      ).resolves.toEqual({
        error:
          'Webhook signing_secret must be a non-placeholder string between 32 and 512 characters.',
      })
    }
  })

  it('strictly validates OTLP HTTP logs endpoints and headers', async () => {
    await expect(
      normalizeDestinationCreateInputForTest({
        config: {
          endpoint: '  https://telemetry.example.com/otlp/v1/logs  ',
          headers: { Authorization: 'Bearer test-token', 'x-tenant': 'tenant' },
        },
        name: 'OTLP logs',
        type: 'otel-collector',
        workspace_id: 'workspace_123',
      }),
    ).resolves.toMatchObject({ value: { encryptedConfig: expect.any(String) } })

    for (const endpoint of [
      'http://telemetry.example.com/v1/logs',
      'https://user:pass@telemetry.example.com/v1/logs',
      'https://localhost/v1/logs',
      'https://telemetry.example.com/v1/traces',
      'https://telemetry.example.com/v1/logs/',
      'https://telemetry.example.com/v1/logs?api_key=secret',
      'https://telemetry.example.com/v1/logs#secret',
    ]) {
      await expect(
        normalizeDestinationCreateInputForTest({
          config: { endpoint, headers: {} },
          name: 'Invalid OTLP endpoint',
          type: 'otel-collector',
          workspace_id: 'workspace_123',
        }),
      ).resolves.toEqual({
        error:
          'OTLP HTTP endpoint must be a public HTTPS endpoint on port 443 without embedded credentials and ending in /v1/logs.',
      })
    }

    for (const headers of [
      null,
      { Authorization: 123 },
      { Host: 'attacker.example' },
      { 'Content-Length': '1' },
      { 'proxy-authorization': 'secret' },
      { TE: 'trailers' },
      { Trailer: 'x-checksum' },
      { Expect: '100-continue' },
      { 'bad header': 'value' },
      { Authorization: 'Bearer safe\r\ninjected: value' },
    ]) {
      await expect(
        normalizeDestinationCreateInputForTest({
          config: {
            endpoint: 'https://telemetry.example.com/v1/logs',
            headers,
          },
          name: 'Invalid OTLP headers',
          type: 'otel-collector',
          workspace_id: 'workspace_123',
        }),
      ).resolves.toEqual({
        error:
          'OTLP HTTP headers must be an object with string values and no forbidden transport headers.',
      })
    }
  })

  it('strictly validates Datadog HTTP intake endpoints and API keys', async () => {
    await expect(
      normalizeDestinationCreateInputForTest({
        config: {
          endpoint: 'https://http-intake.logs.datadoghq.com/api/v2/logs',
          headers: { 'DD-API-KEY': '0123456789abcdef0123456789abcdef' },
        },
        name: 'Datadog logs',
        type: 'datadog',
        workspace_id: 'workspace_123',
      }),
    ).resolves.toMatchObject({ value: { encryptedConfig: expect.any(String) } })

    for (const config of [
      {
        endpoint: 'http://http-intake.logs.datadoghq.com/api/v2/logs',
        headers: { 'DD-API-KEY': '0123456789abcdef0123456789abcdef' },
      },
      {
        endpoint: 'https://http-intake.logs.datadoghq.com/api/v1/input',
        headers: { 'DD-API-KEY': '0123456789abcdef0123456789abcdef' },
      },
      {
        endpoint: 'https://http-intake.logs.datadoghq.com.evil.example/api/v2/logs',
        headers: { 'DD-API-KEY': '0123456789abcdef0123456789abcdef' },
      },
      {
        endpoint: 'https://http-intake.logs.datadoghq.com/api/v2/logs',
        headers: {},
      },
      {
        endpoint: 'https://http-intake.logs.datadoghq.com/api/v2/logs',
        headers: { 'DD-API-KEY': 'placeholder-api-key' },
      },
    ]) {
      const result = await normalizeDestinationCreateInputForTest({
        config,
        name: 'Invalid Datadog',
        type: 'datadog',
        workspace_id: 'workspace_123',
      })
      expect(result).toHaveProperty('error')
    }
  })

  it('strictly validates New Relic HTTP Logs endpoints and API keys', async () => {
    for (const endpoint of [
      'https://log-api.newrelic.com/log/v1',
      'https://log-api.eu.newrelic.com:443/log/v1',
    ]) {
      await expect(
        normalizeDestinationCreateInputForTest({
          config: {
            endpoint,
            headers: { 'Api-Key': 'NRAK-0123456789abcdef0123456789' },
          },
          name: 'New Relic logs',
          type: 'newrelic',
          workspace_id: 'workspace_123',
        }),
      ).resolves.toMatchObject({
        value: { encryptedConfig: expect.any(String) },
      })
    }

    for (const config of [
      {
        endpoint: 'http://log-api.newrelic.com/log/v1',
        headers: { 'Api-Key': 'NRAK-0123456789abcdef0123456789' },
      },
      {
        endpoint: 'https://log-api.newrelic.com:8443/log/v1',
        headers: { 'Api-Key': 'NRAK-0123456789abcdef0123456789' },
      },
      {
        endpoint: 'https://log-api.newrelic.com.evil.example/log/v1',
        headers: { 'Api-Key': 'NRAK-0123456789abcdef0123456789' },
      },
      {
        endpoint: 'https://log-api.newrelic.com/log/v1/',
        headers: { 'Api-Key': 'NRAK-0123456789abcdef0123456789' },
      },
      {
        endpoint: 'https://log-api.newrelic.com/log/v1?Api-Key=secret',
        headers: { 'Api-Key': 'NRAK-0123456789abcdef0123456789' },
      },
      {
        endpoint: 'https://log-api.newrelic.com/log/v1',
        headers: {},
      },
      {
        endpoint: 'https://log-api.newrelic.com/log/v1',
        headers: { 'Api-Key': 'placeholder-api-key-value' },
      },
      {
        endpoint: 'https://log-api.newrelic.com/log/v1',
        headers: {
          'Api-Key': 'NRAK-0123456789abcdef0123456789',
          Host: 'attacker.example',
        },
      },
    ]) {
      const result = await normalizeDestinationCreateInputForTest({
        config,
        name: 'Invalid New Relic',
        type: 'newrelic',
        workspace_id: 'workspace_123',
      })
      expect(result).toHaveProperty('error')
    }
  })

  it('requires a human-readable destination name on creation', async () => {
    await expect(
      normalizeDestinationCreateInputForTest({
        config: { baseUrl: 'https://cloud.langfuse.com' },
        type: 'langfuse',
        workspace_id: 'workspace_123',
      }),
    ).resolves.toEqual({ error: 'name is required.' })

    await expect(
      normalizeDestinationCreateInputForTest({
        config: { baseUrl: 'https://cloud.langfuse.com' },
        name: 'Production Langfuse',
        type: 'langfuse',
        workspace_id: 'workspace_123',
      }),
    ).resolves.toMatchObject({
      value: {
        name: 'Production Langfuse',
        type: 'langfuse',
        workspaceId: 'workspace_123',
      },
    })
  })
})

describe('observability destination delivery health', () => {
  it('records a successful delivery within the full tenant scope and clears stale errors', async () => {
    await expect(
      recordObservabilityDestinationDelivery({
        destinationId: 'destination_123',
        status: 'delivered',
        userId: 'user_123',
        workspaceId: 'workspace_123',
      }),
    ).resolves.toBe(true)

    expect(state.set).toHaveBeenCalledWith({
      lastDeliveryAt: expect.any(Date),
      lastDeliveryErrorCode: null,
      lastDeliveryStatus: 'delivered',
    })
    const query = new PgDialect().sqlToQuery(state.updateWhere.mock.calls[0][0])
    expect(query.params).toEqual([
      'destination_123',
      'user_123',
      'workspace_123',
    ])
    expect(query.sql).toContain('is null')
    expect(query.sql.match(/ and /g)).toHaveLength(3)
  })

  it('stores only allowlisted failure codes and safely defaults omitted codes', async () => {
    await recordObservabilityDestinationDelivery({
      destinationId: 'destination_123',
      status: 'failed',
      userId: 'user_123',
      workspaceId: 'workspace_123',
    })

    expect(state.set).toHaveBeenCalledWith({
      lastDeliveryAt: expect.any(Date),
      lastDeliveryErrorCode: 'unknown',
      lastDeliveryStatus: 'failed',
    })

    await expect(
      recordObservabilityDestinationDelivery({
        destinationId: 'destination_123',
        errorCode: 'contains-secret-detail',
        status: 'failed',
        userId: 'user_123',
        workspaceId: 'workspace_123',
      } as unknown as Parameters<typeof recordObservabilityDestinationDelivery>[0]),
    ).rejects.toThrow('Unsupported observability delivery error code.')
    expect(state.update).toHaveBeenCalledTimes(1)
  })

  it('rejects inconsistent success metadata before writing', async () => {
    await expect(
      recordObservabilityDestinationDelivery({
        destinationId: 'destination_123',
        errorCode: 'timeout',
        status: 'delivered',
        userId: 'user_123',
        workspaceId: 'workspace_123',
      }),
    ).rejects.toThrow('Successful delivery cannot include an error code.')
    expect(state.update).not.toHaveBeenCalled()
  })

  it('returns false when no active scoped destination was updated', async () => {
    state.returning.mockResolvedValue([])

    await expect(
      recordObservabilityDestinationDelivery({
        destinationId: 'destination_missing',
        errorCode: 'network',
        status: 'failed',
        userId: 'user_123',
        workspaceId: 'workspace_123',
      }),
    ).resolves.toBe(false)
  })

  it('projects delivery health while preserving existing config masking', async () => {
    const normalized = await normalizeDestinationCreateInputForTest({
      config: {
        apiToken: 'destination-secret-token',
        url: 'https://events.example.com/v1/traces',
      },
      name: 'Production webhook',
      type: 'webhook',
      workspace_id: 'workspace_123',
    })
    expect(normalized).toHaveProperty('value')
    if (!('value' in normalized)) throw new Error('Expected normalized destination')

    state.limit.mockResolvedValue([
      {
        ...normalized.value,
        apiKeyHashes: ['hash_private'],
        createdAt: new Date('2026-09-24T09:00:00.000Z'),
        deletedAt: null,
        filterRules: null,
        id: 'destination_123',
        lastDeliveryAt: new Date('2026-09-24T09:01:00.000Z'),
        lastDeliveryErrorCode: 'timeout',
        lastDeliveryStatus: 'failed',
        name: 'Production webhook',
        updatedAt: new Date('2026-09-24T09:00:00.000Z'),
        userId: 'user_123',
      },
    ])

    await expect(
      getOpenRouterObservabilityDestinationForUser(
        'user_123',
        'destination_123',
      ),
    ).resolves.toMatchObject({
      data: {
        config: {
          apiToken: 'dest...oken',
          url: 'https://events.example.com/v1/traces',
        },
        last_delivery_at: '2026-09-24T09:01:00.000Z',
        last_delivery_error_code: 'timeout',
        last_delivery_status: 'failed',
      },
    })
  })

  it('keeps signing secrets encrypted and projects only valid runtime values', async () => {
    const signingSecret = 'runtime-signing-secret-value-123456789'
    const valid = await normalizeDestinationCreateInputForTest({
      config: {
        signing_secret: `  ${signingSecret}  `,
        url: 'https://events.example.com/v1/traces',
      },
      name: 'Signed webhook',
      type: 'webhook',
      workspace_id: 'workspace_123',
    })
    const legacy = await normalizeDestinationCreateInputForTest({
      config: { url: 'https://legacy.example.com/v1/traces' },
      name: 'Legacy webhook',
      type: 'webhook',
      workspace_id: 'workspace_123',
    })
    const invalidLegacy = await normalizeDestinationCreateInputForTest({
      config: {
        signing_secret: 'short-legacy-secret',
        url: 'https://invalid-legacy.example.com/v1/traces',
      },
      name: 'Invalid legacy webhook',
      type: 'langfuse',
      workspace_id: 'workspace_123',
    })
    if (
      !('value' in valid) ||
      !('value' in legacy) ||
      !('value' in invalidLegacy)
    ) {
      throw new Error('Expected normalized destinations')
    }
    expect(valid.value.encryptedConfig).not.toContain(signingSecret)

    state.selectWhere.mockResolvedValue([
      { destination: destinationRow(valid.value) },
      { destination: destinationRow(legacy.value, 'destination_legacy') },
      {
        destination: destinationRow(
          invalidLegacy.value,
          'destination_invalid_legacy',
        ),
      },
    ])

    await expect(
      listEnabledWebhookDestinationsForRuntime({
        userId: 'user_123',
        workspaceId: 'workspace_123',
      }),
    ).resolves.toEqual([
      expect.objectContaining({ signingSecret }),
      expect.objectContaining({ signingSecret: null }),
      expect.objectContaining({ signingSecret: null }),
    ])

    state.selectWhere.mockReturnValue({ limit: state.limit })
    state.limit.mockResolvedValue([destinationRow(valid.value)])
    await expect(
      getOpenRouterObservabilityDestinationForUser(
        'user_123',
        'destination_123',
      ),
    ).resolves.toMatchObject({
      data: { config: { signing_secret: '****' } },
    })
  })

  it('loads only safe OTLP HTTP logs runtime targets and skips unsafe config', async () => {
    const valid = await normalizeDestinationCreateInputForTest({
      api_key_hashes: ['hash_123'],
      config: {
        endpoint: 'https://telemetry.example.com/otlp/v1/logs',
        headers: { Authorization: 'Bearer runtime-token', 'x-tenant': 'tenant' },
      },
      name: 'OTLP logs',
      privacy_mode: true,
      sampling_rate: 0.25,
      type: 'otel-collector',
      workspace_id: 'workspace_123',
    })
    const unsafe = await normalizeDestinationCreateInputForTest({
      config: {
        endpoint: 'https://telemetry.example.com/v1/traces',
        headers: { Host: 'attacker.example' },
      },
      name: 'Legacy unsafe config',
      type: 'langfuse',
      workspace_id: 'workspace_123',
    })
    if (!('value' in valid) || !('value' in unsafe)) {
      throw new Error('Expected normalized destinations')
    }

    state.selectWhere.mockResolvedValue([
      {
        destination: {
          ...destinationRow(valid.value, 'destination_otlp'),
          apiKeyHashes: valid.value.apiKeyHashes,
          name: 'OTLP logs',
        },
      },
      {
        destination: {
          ...destinationRow(unsafe.value, 'destination_unsafe'),
          type: 'otel-collector',
        },
      },
      {
        destination: {
          ...destinationRow(valid.value, 'destination_corrupt'),
          encryptedConfig: 'not-valid-ciphertext',
        },
      },
    ])

    const targets = await listEnabledOtlpHttpDestinationsForRuntime({
      userId: 'user_123',
      workspaceId: 'workspace_123',
    })
    expect(targets).toEqual([
      {
        apiKeyHashes: ['hash_123'],
        endpoint: 'https://telemetry.example.com/otlp/v1/logs',
        headers: {
          Authorization: 'Bearer runtime-token',
          'x-tenant': 'tenant',
        },
        id: 'destination_otlp',
        name: 'OTLP logs',
        privacyMode: true,
        samplingRatePpm: 250_000,
      },
    ])

    targets[0].headers.Authorization = 'mutated'
    expect(valid.value.encryptedConfig).not.toContain('runtime-token')

    const query = new PgDialect().sqlToQuery(state.selectWhere.mock.calls[0][0])
    expect(query.params).toEqual([
      'user_123',
      'workspace_123',
      'otel-collector',
      true,
      true,
    ])
    expect(query.sql).toContain('is null')
  })

  it('loads only validated Datadog HTTP runtime targets', async () => {
    const valid = await normalizeDestinationCreateInputForTest({
      config: {
        endpoint: 'https://http-intake.logs.datadoghq.com/api/v2/logs',
        headers: { 'DD-API-KEY': '0123456789abcdef0123456789abcdef' },
      },
      name: 'Datadog logs',
      type: 'datadog',
      workspace_id: 'workspace_123',
    })
    if (!('value' in valid)) throw new Error('Expected normalized destination')
    state.selectWhere.mockResolvedValue([
      { destination: destinationRow(valid.value, 'destination_datadog') },
    ])

    await expect(
      listEnabledDatadogHttpDestinationsForRuntime({
        userId: 'user_123',
        workspaceId: 'workspace_123',
      }),
    ).resolves.toEqual([
      expect.objectContaining({
        endpoint: 'https://http-intake.logs.datadoghq.com/api/v2/logs',
        id: 'destination_datadog',
      }),
    ])

    const query = new PgDialect().sqlToQuery(state.selectWhere.mock.calls[0][0])
    expect(query.params).toEqual([
      'user_123',
      'workspace_123',
      'datadog',
      true,
      true,
    ])
  })

  it('loads only validated New Relic runtime targets and removes API key identity in privacy mode', async () => {
    const privateTarget = await normalizeDestinationCreateInputForTest({
      api_key_hashes: ['hash_private'],
      config: {
        endpoint: 'https://log-api.newrelic.com/log/v1',
        headers: { 'Api-Key': 'NRAK-0123456789abcdef0123456789' },
      },
      name: 'Private New Relic logs',
      privacy_mode: true,
      sampling_rate: 0.5,
      type: 'newrelic',
      workspace_id: 'workspace_123',
    })
    const identifiedTarget = await normalizeDestinationCreateInputForTest({
      api_key_hashes: ['hash_visible'],
      config: {
        endpoint: 'https://log-api.eu.newrelic.com/log/v1',
        headers: { 'api-key': 'NRAK-abcdef0123456789abcdef012345' },
      },
      name: 'EU New Relic logs',
      type: 'newrelic',
      workspace_id: 'workspace_123',
    })
    const unsafe = await normalizeDestinationCreateInputForTest({
      config: {
        endpoint: 'https://legacy.example.com/log/v1',
        headers: { 'Api-Key': 'NRAK-0123456789abcdef0123456789' },
      },
      name: 'Legacy unsafe config',
      type: 'langfuse',
      workspace_id: 'workspace_123',
    })
    if (
      !('value' in privateTarget) ||
      !('value' in identifiedTarget) ||
      !('value' in unsafe)
    ) {
      throw new Error('Expected normalized destinations')
    }

    state.selectWhere.mockResolvedValue([
      {
        destination: {
          ...destinationRow(privateTarget.value, 'destination_newrelic_private'),
          apiKeyHashes: privateTarget.value.apiKeyHashes,
          name: 'Private New Relic logs',
          privacyMode: true,
        },
      },
      {
        destination: {
          ...destinationRow(identifiedTarget.value, 'destination_newrelic_eu'),
          apiKeyHashes: identifiedTarget.value.apiKeyHashes,
          name: 'EU New Relic logs',
        },
      },
      {
        destination: {
          ...destinationRow(unsafe.value, 'destination_unsafe_newrelic'),
          type: 'newrelic',
        },
      },
      {
        destination: {
          ...destinationRow(privateTarget.value, 'destination_corrupt_newrelic'),
          encryptedConfig: 'not-valid-ciphertext',
        },
      },
    ])

    const targets = await listEnabledNewRelicHttpDestinationsForRuntime({
      userId: 'user_123',
      workspaceId: 'workspace_123',
    })
    expect(targets).toEqual([
      {
        apiKeyHashes: ['hash_private'],
        endpoint: 'https://log-api.newrelic.com/log/v1',
        headers: { 'Api-Key': 'NRAK-0123456789abcdef0123456789' },
        id: 'destination_newrelic_private',
        name: 'Private New Relic logs',
        privacyMode: true,
        samplingRatePpm: 500_000,
      },
      {
        apiKeyHashes: ['hash_visible'],
        endpoint: 'https://log-api.eu.newrelic.com/log/v1',
        headers: { 'api-key': 'NRAK-abcdef0123456789abcdef012345' },
        id: 'destination_newrelic_eu',
        name: 'EU New Relic logs',
        privacyMode: false,
        samplingRatePpm: 1_000_000,
      },
    ])

    targets[0].headers['Api-Key'] = 'mutated'
    expect(privateTarget.value.encryptedConfig).not.toContain('NRAK-')

    const query = new PgDialect().sqlToQuery(state.selectWhere.mock.calls[0][0])
    expect(query.params).toEqual([
      'user_123',
      'workspace_123',
      'newrelic',
      true,
      true,
    ])
    expect(query.sql).toContain('is null')

    state.selectWhere.mockReturnValue({ limit: state.limit })
    state.limit.mockResolvedValue([
      destinationRow(privateTarget.value, 'destination_newrelic_private'),
    ])
    await expect(
      getOpenRouterObservabilityDestinationForUser(
        'user_123',
        'destination_newrelic_private',
      ),
    ).resolves.toMatchObject({
      data: { config: { headers: { 'Api-Key': '****' } } },
    })
  })

  it('validates and loads scoped Grafana Cloud runtime targets', async () => {
    const auth = Buffer.from('123456:fixture-token').toString('base64')
    const normalized = await normalizeDestinationCreateInputForTest({
      api_key_hashes: ['hash_private'],
      config: {
        endpoint: 'https://otlp-gateway-prod-us-east-0.grafana.net/otlp/v1/logs',
        headers: { authorization: `Basic ${auth}` },
      },
      name: 'Grafana Cloud',
      privacy_mode: true,
      type: 'grafana',
      workspace_id: 'workspace_123',
    })
    if (!('value' in normalized)) throw new Error('Expected normalized Grafana destination')

    state.selectWhere.mockResolvedValue([
      {
        destination: {
          ...destinationRow(normalized.value, 'destination_grafana'),
          apiKeyHashes: normalized.value.apiKeyHashes,
          privacyMode: true,
        },
      },
    ])

    await expect(
      listEnabledGrafanaHttpDestinationsForRuntime({
        userId: 'user_123',
        workspaceId: 'workspace_123',
      }),
    ).resolves.toEqual([
      {
        apiKeyHashes: ['hash_private'],
        endpoint: 'https://otlp-gateway-prod-us-east-0.grafana.net/otlp/v1/logs',
        headers: { Authorization: `Basic ${auth}` },
        id: 'destination_grafana',
        name: 'Signed webhook',
        privacyMode: true,
        samplingRatePpm: 1_000_000,
      },
    ])

    const query = new PgDialect().sqlToQuery(state.selectWhere.mock.calls[0][0])
    expect(query.params).toEqual(['user_123', 'workspace_123', 'grafana', true, true])
  })

  it('rejects non-official Grafana endpoints and unsafe Basic auth configs', async () => {
    const validAuth = Buffer.from('123456:fixture-token').toString('base64')
    for (const config of [
      {
        endpoint: 'https://evil.example/otlp/v1/logs',
        headers: { Authorization: `Basic ${validAuth}` },
      },
      {
        endpoint: 'https://OTLP-gateway-prod-us.grafana.net/otlp/v1/logs',
        headers: { Authorization: `Basic ${validAuth}` },
      },
      {
        endpoint: 'https://otlp-gateway-prod-us.grafana.net/otlp/v1/logs',
        headers: { Authorization: 'Bearer fixture' },
      },
      {
        endpoint: 'https://otlp-gateway-prod-us.grafana.net/otlp/v1/logs',
        headers: { Authorization: `Basic ${validAuth}`, 'x-extra': 'nope' },
      },
      {
        endpoint: 'https://otlp-gateway-prod-us.grafana.net/otlp/v1/logs',
        headers: {
          Authorization: `Basic ${Buffer.from('123456:change-me-token').toString('base64')}`,
        },
      },
    ]) {
      await expect(
        normalizeDestinationCreateInputForTest({
          config,
          name: 'Unsafe Grafana',
          type: 'grafana',
          workspace_id: 'workspace_123',
        }),
      ).resolves.toHaveProperty('error')
    }
  })

  it('validates and loads encrypted PostHog Cloud runtime targets', async () => {
    const projectKey = 'phc_0123456789abcdef0123456789'
    const normalized = await normalizeDestinationCreateInputForTest({
      api_key_hashes: ['hash_private'],
      config: {
        endpoint: 'https://eu.i.posthog.com/batch/',
        projectKey,
      },
      name: 'PostHog Cloud',
      privacy_mode: true,
      sampling_rate: 0.25,
      type: 'posthog',
      workspace_id: 'workspace_123',
    })
    if (!('value' in normalized)) throw new Error('Expected normalized PostHog destination')

    state.selectWhere.mockResolvedValue([
      {
        destination: {
          ...destinationRow(normalized.value, 'destination_posthog'),
          apiKeyHashes: normalized.value.apiKeyHashes,
          name: 'PostHog Cloud',
          privacyMode: true,
          samplingRatePpm: 250_000,
        },
      },
      {
        destination: {
          ...destinationRow(normalized.value, 'destination_posthog_corrupt'),
          encryptedConfig: 'not-valid-ciphertext',
        },
      },
    ])

    const targets = await listEnabledPosthogHttpDestinationsForRuntime({
      userId: 'user_123',
      workspaceId: 'workspace_123',
    })
    expect(targets).toEqual([
      {
        apiKeyHashes: ['hash_private'],
        endpoint: 'https://eu.i.posthog.com/batch/',
        id: 'destination_posthog',
        name: 'PostHog Cloud',
        privacyMode: true,
        projectKey,
        samplingRatePpm: 250_000,
      },
    ])

    const query = new PgDialect().sqlToQuery(state.selectWhere.mock.calls[0][0])
    expect(query.params).toEqual(['user_123', 'workspace_123', 'posthog', true, true])

    state.selectWhere.mockReturnValue({ limit: state.limit })
    state.limit.mockResolvedValue([
      destinationRow(normalized.value, 'destination_posthog'),
    ])
    const response = await getOpenRouterObservabilityDestinationForUser(
      'user_123',
      'destination_posthog',
    )
    expect(response).toMatchObject({ data: { config: { projectKey: '****' } } })
    expect(JSON.stringify(response)).not.toContain(projectKey)
  })

  it('rejects unsafe PostHog endpoints, project keys, and extra config fields', async () => {
    const validKey = 'phc_0123456789abcdef0123456789'
    for (const config of [
      { endpoint: 'https://app.posthog.com/batch/', projectKey: validKey },
      { endpoint: 'https://us.i.posthog.com/batch', projectKey: validKey },
      { endpoint: 'https://us.i.posthog.com:444/batch/', projectKey: validKey },
      { endpoint: 'https://us.i.posthog.com/batch/?x=1', projectKey: validKey },
      { endpoint: 'https://us.i.posthog.com/batch/', projectKey: 'phc_too-short' },
      { endpoint: 'https://us.i.posthog.com/batch/', projectKey: 'phc_0123456789abcdef!0123456789' },
      { endpoint: 'https://us.i.posthog.com/batch/', projectKey: 'phc_change-me-placeholder-token' },
      { endpoint: 'https://us.i.posthog.com/batch/', projectKey: validKey, headers: {} },
    ]) {
      await expect(
        normalizeDestinationCreateInputForTest({
          config,
          name: 'Unsafe PostHog',
          type: 'posthog',
          workspace_id: 'workspace_123',
        }),
      ).resolves.toHaveProperty('error')
    }
  })
})

function destinationRow(
  normalized: Record<string, unknown>,
  id = 'destination_123',
) {
  return {
    ...normalized,
    apiKeyHashes: null,
    createdAt: new Date('2026-09-24T09:00:00.000Z'),
    deletedAt: null,
    filterRules: null,
    id,
    lastDeliveryAt: null,
    lastDeliveryErrorCode: null,
    lastDeliveryStatus: null,
    name: 'Signed webhook',
    updatedAt: new Date('2026-09-24T09:00:00.000Z'),
    userId: 'user_123',
  }
}

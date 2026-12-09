import { describe, expect, it } from 'vitest'
import {
  REQUIRED_MANAGED_MIGRATIONS,
  SANDBOX_INGRESS_NETWORK,
  SANDBOX_NETWORK,
  fixtureSourceReadiness,
  inspectSandboxDatabaseTarget,
  inspectSandboxTopology,
  migrationReadiness,
} from '../../scripts/managed-sandbox-readiness'

describe('managed sandbox readiness', () => {
  it('accepts only an isolated loopback test database without leaking credentials', () => {
    const result = inspectSandboxDatabaseTarget(
      'postgres://private:secret@127.0.0.1:5433/agw_stripe_image_test',
      ['postgres://runtime:secret@127.0.0.1:5432/preview'],
    )
    expect(result.target?.databaseName).toBe('agw_stripe_image_test')
    expect(result.check).toEqual({
      id: 'database_target',
      ready: true,
      detail: 'isolated loopback database agw_stripe_image_test',
    })
    expect(JSON.stringify(result.check)).not.toContain('secret')
  })

  it.each([
    ['postgres://x:y@localhost/agw_stripe_image_test', 'non-literal loopback'],
    ['postgres://x:y@example.com/agw_stripe_image_test', 'remote host'],
    ['postgres://x:y@127.0.0.1/preview', 'unsafe database name'],
    ['postgres://x:y@127.0.0.1/agw_stripe_image_test?sslmode=disable', 'query'],
  ])('rejects unsafe database target: %s (%s)', (url) => {
    const result = inspectSandboxDatabaseTarget(url)
    expect(result.target).toBeUndefined()
    expect(result.check.ready).toBe(false)
    expect(result.check.detail).not.toContain('x:y')
  })

  it('rejects a target that matches the configured runtime database', () => {
    const url = 'postgres://test:secret@127.0.0.1/agw_stripe_image_test'
    expect(
      inspectSandboxDatabaseTarget(url, [
        'postgresql://runtime:other@127.0.0.1/agw_stripe_image_test',
      ]).check,
    ).toEqual({
      id: 'database_target',
      ready: false,
      detail: 'acceptance database matches a configured runtime database',
    })
  })

  it('accepts the exact no-egress runtime topology', () => {
    const sandboxOnly = Object.fromEntries(
      ['sub2api', 'fixture', 'postgres', 'redis'].map((service) => [
        service,
        {
          State: { Running: true },
          Config: {
            Image:
              service === 'sub2api'
                ? 'ai-gateway/sub2api:881f3202694c6bc932446931a30c27d9675178b9'
                : 'fixture',
          },
          NetworkSettings: {
            Networks: { [SANDBOX_NETWORK]: {} },
            Ports: { '8080/tcp': null },
          },
        },
      ]),
    )
    const checks = inspectSandboxTopology({
      sandboxInternal: true,
      ingressInternal: false,
      sandboxMembers: [
        'wheelrouter-core-sandbox-sub2api-1',
        'wheelrouter-core-sandbox-fixture-1',
        'wheelrouter-core-sandbox-ingress-1',
        'wheelrouter-core-sandbox-postgres-1',
        'wheelrouter-core-sandbox-redis-1',
      ],
      ingressMembers: ['wheelrouter-core-sandbox-ingress-1'],
      containers: {
        ...sandboxOnly,
        ingress: {
          State: { Running: true },
          NetworkSettings: {
            Networks: {
              [SANDBOX_NETWORK]: {},
              [SANDBOX_INGRESS_NETWORK]: {},
            },
            Ports: {
              '8080/tcp': [{ HostIp: '127.0.0.1', HostPort: '8091' }],
            },
          },
        },
      },
    })
    expect(checks.every((check) => check.ready)).toBe(true)
  })

  it('blocks a provider-facing publication and a non-internal sandbox', () => {
    const checks = inspectSandboxTopology({
      sandboxInternal: false,
      ingressInternal: false,
      sandboxMembers: ['unexpected-bridge'],
      ingressMembers: [],
      containers: {
        sub2api: {
          State: { Running: true },
          Config: {
            Image:
              'ai-gateway/sub2api:881f3202694c6bc932446931a30c27d9675178b9',
          },
          NetworkSettings: {
            Networks: { [SANDBOX_NETWORK]: {} },
            Ports: {
              '8080/tcp': [{ HostIp: '0.0.0.0', HostPort: '8088' }],
            },
          },
        },
      },
    })
    expect(checks.find((check) => check.id === 'docker_internal_network')?.ready).toBe(false)
    expect(checks.find((check) => check.id === 'docker_sub2api')?.ready).toBe(false)
  })

  it('requires every managed migration with its current checksum', () => {
    const expected = new Map(
      REQUIRED_MANAGED_MIGRATIONS.map((filename) => [filename, `sum-${filename}`]),
    )
    expect(migrationReadiness(expected, expected).ready).toBe(true)
    const incomplete = new Map(expected)
    incomplete.delete('0098_observability_delivery_health.sql')
    expect(migrationReadiness(incomplete, expected)).toMatchObject({
      ready: false,
      detail: expect.stringContaining(
        'missing 0098_observability_delivery_health.sql',
      ),
    })
    const changed = new Map(expected)
    changed.set('0093_native_financial_adjustments.sql', 'changed')
    expect(migrationReadiness(changed, expected)).toMatchObject({
      ready: false,
      detail: expect.stringContaining(
        'checksum mismatch 0093_native_financial_adjustments.sql',
      ),
    })
  })

  it('requires the synthetic image endpoint and managed image harness config', () => {
    const valid = {
      compose: 'sandbox: { internal: true }\n127.0.0.1:8091:8080',
      upstream:
        "{ id: 'gpt-image-2' }\n'/v1/images/generations'",
      harness:
        'SUB2API_MANAGED_IMAGE_MODELS_JSON handleImageGenerationApiPost',
    }
    expect(fixtureSourceReadiness(valid).ready).toBe(true)
    expect(
      fixtureSourceReadiness({ ...valid, upstream: 'text-only' }),
    ).toMatchObject({ ready: false, id: 'sandbox_image_fixture_config' })
  })
})

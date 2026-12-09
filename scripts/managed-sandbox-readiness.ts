export const SANDBOX_DATABASE_NAME = /^agw_stripe_[a-z0-9_]*test$/
export const SANDBOX_NETWORK = 'wheelrouter-core-sandbox_sandbox'
export const SANDBOX_INGRESS_NETWORK = 'wheelrouter-core-sandbox_ingress'
export const SANDBOX_ORIGIN = 'http://127.0.0.1:8091'
export const REQUIRED_MANAGED_MIGRATIONS = [
  '0088_sub2api_user_link.sql',
  '0089_billing_credit_order.sql',
  '0090_sub2api_managed_identity.sql',
  '0091_native_usage_reconciliation.sql',
  '0092_native_cost_precision.sql',
  '0093_native_financial_adjustments.sql',
  '0094_chat_runtime_settings.sql',
  '0095_chat_server_tool_settings.sql',
  '0096_native_media_receipts.sql',
  '0097_workspace_viewer_roles.sql',
  '0098_observability_delivery_health.sql',
] as const

export type ReadinessCheck = {
  id: string
  ready: boolean
  detail: string
}

export type SafeDatabaseTarget = {
  connectionString: string
  databaseName: string
}

export function inspectSandboxDatabaseTarget(
  rawValue: string | undefined,
  runtimeDatabaseUrls: Array<string | undefined> = [],
): { target?: SafeDatabaseTarget; check: ReadinessCheck } {
  if (!rawValue?.trim()) {
    return {
      check: {
        id: 'database_target',
        ready: false,
        detail: 'STRIPE_ACCEPTANCE_TEST_DATABASE_URL is not configured',
      },
    }
  }

  let target: URL
  try {
    target = new URL(rawValue.trim())
  } catch {
    return {
      check: {
        id: 'database_target',
        ready: false,
        detail: 'acceptance database URL is invalid',
      },
    }
  }

  const databaseName = decodeURIComponent(target.pathname.replace(/^\//, ''))
  const protocolAllowed = ['postgres:', 'postgresql:'].includes(target.protocol)
  const loopbackOnly = target.hostname === '127.0.0.1'
  const queryFree = target.search === '' && target.hash === ''
  const isolatedName = SANDBOX_DATABASE_NAME.test(databaseName)
  const collidesWithRuntime = runtimeDatabaseUrls.some((candidate) => {
    if (!candidate?.trim()) return false
    try {
      const runtime = new URL(candidate.trim())
      return (
        ['postgres:', 'postgresql:'].includes(runtime.protocol) &&
        runtime.hostname === target.hostname &&
        (runtime.port || '5432') === (target.port || '5432') &&
        decodeURIComponent(runtime.pathname) === decodeURIComponent(target.pathname)
      )
    } catch {
      return false
    }
  })

  if (!protocolAllowed || !loopbackOnly || !queryFree || !isolatedName) {
    return {
      check: {
        id: 'database_target',
        ready: false,
        detail:
          'database must be query-free PostgreSQL on 127.0.0.1 named agw_stripe_*test',
      },
    }
  }
  if (collidesWithRuntime) {
    return {
      check: {
        id: 'database_target',
        ready: false,
        detail: 'acceptance database matches a configured runtime database',
      },
    }
  }

  return {
    target: { connectionString: target.toString(), databaseName },
    check: {
      id: 'database_target',
      ready: true,
      detail: `isolated loopback database ${databaseName}`,
    },
  }
}

export type DockerContainer = {
  Name?: string
  State?: { Running?: boolean }
  Config?: { Image?: string }
  NetworkSettings?: {
    Networks?: Record<string, unknown>
    Ports?: Record<string, Array<{ HostIp?: string; HostPort?: string }> | null>
  }
}

export function inspectSandboxTopology(input: {
  sandboxInternal: boolean
  ingressInternal: boolean
  sandboxMembers?: string[]
  ingressMembers?: string[]
  containers: Record<string, DockerContainer | undefined>
}): ReadinessCheck[] {
  const checks: ReadinessCheck[] = [
    {
      id: 'docker_internal_network',
      ready: input.sandboxInternal,
      detail: input.sandboxInternal
        ? 'sandbox network is internal'
        : 'sandbox network is not internal',
    },
    {
      id: 'docker_ingress_network',
      ready: !input.ingressInternal,
      detail: !input.ingressInternal
        ? 'ingress bridge is non-internal as expected'
        : 'ingress bridge is unexpectedly internal',
    },
  ]

  const expectedSandboxMembers = [
    'wheelrouter-core-sandbox-fixture-1',
    'wheelrouter-core-sandbox-ingress-1',
    'wheelrouter-core-sandbox-postgres-1',
    'wheelrouter-core-sandbox-redis-1',
    'wheelrouter-core-sandbox-sub2api-1',
  ]
  const expectedIngressMembers = ['wheelrouter-core-sandbox-ingress-1']
  const membershipReady =
    JSON.stringify([...(input.sandboxMembers ?? [])].sort()) ===
      JSON.stringify(expectedSandboxMembers) &&
    JSON.stringify([...(input.ingressMembers ?? [])].sort()) ===
      JSON.stringify(expectedIngressMembers)
  checks.push({
    id: 'docker_network_membership',
    ready: membershipReady,
    detail: membershipReady
      ? 'sandbox networks contain only the five expected containers'
      : 'sandbox network membership differs from the five-container fixture topology',
  })

  const sandboxOnly = ['sub2api', 'fixture', 'postgres', 'redis']
  for (const service of sandboxOnly) {
    const container = input.containers[service]
    const networks = Object.keys(container?.NetworkSettings?.Networks ?? {}).sort()
    const ports = container?.NetworkSettings?.Ports ?? {}
    const published = Object.values(ports).some((bindings) =>
      Boolean(bindings?.length),
    )
    const ready =
      container?.State?.Running === true &&
      networks.length === 1 &&
      networks[0] === SANDBOX_NETWORK &&
      !published
    checks.push({
      id: `docker_${service}`,
      ready,
      detail: ready
        ? `${service} is running only on the internal network with no published port`
        : `${service} must run only on the internal network with no published port`,
    })
  }

  const ingress = input.containers.ingress
  const ingressNetworks = Object.keys(
    ingress?.NetworkSettings?.Networks ?? {},
  ).sort()
  const bindings = ingress?.NetworkSettings?.Ports?.['8080/tcp'] ?? []
  const ingressReady =
    ingress?.State?.Running === true &&
    ingressNetworks.length === 2 &&
    ingressNetworks.includes(SANDBOX_NETWORK) &&
    ingressNetworks.includes(SANDBOX_INGRESS_NETWORK) &&
    bindings.length === 1 &&
    bindings[0]?.HostIp === '127.0.0.1' &&
    bindings[0]?.HostPort === '8091'
  checks.push({
    id: 'docker_ingress',
    ready: ingressReady,
    detail: ingressReady
      ? 'ingress is the sole loopback publication at 127.0.0.1:8091'
      : 'ingress must publish only 127.0.0.1:8091 and bridge both sandbox networks',
  })

  const nativeImageReady =
    input.containers.sub2api?.Config?.Image ===
    'ai-gateway/sub2api:881f3202694c6bc932446931a30c27d9675178b9'
  checks.push({
    id: 'docker_native_image',
    ready: nativeImageReady,
    detail: nativeImageReady
      ? 'native image matches the locked sandbox build'
      : 'native image does not match the locked sandbox build',
  })
  return checks
}

export function migrationReadiness(
  applied: ReadonlyMap<string, string>,
  expected: ReadonlyMap<string, string>,
): ReadinessCheck {
  const missing = REQUIRED_MANAGED_MIGRATIONS.filter(
    (filename) => !applied.has(filename),
  )
  const changed = REQUIRED_MANAGED_MIGRATIONS.filter(
    (filename) =>
      applied.has(filename) && applied.get(filename) !== expected.get(filename),
  )
  if (missing.length || changed.length) {
    return {
      id: 'database_migrations',
      ready: false,
      detail: [
        missing.length ? `missing ${missing.join(', ')}` : '',
        changed.length ? `checksum mismatch ${changed.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('; '),
    }
  }
  return {
    id: 'database_migrations',
    ready: true,
    detail: `managed migrations through ${REQUIRED_MANAGED_MIGRATIONS.at(-1)} are current`,
  }
}

export function fixtureSourceReadiness(input: {
  compose: string
  upstream: string
  harness: string
}): ReadinessCheck {
  const requiredFragments = [
    [input.compose, 'sandbox: { internal: true }'],
    [input.compose, '127.0.0.1:8091:8080'],
    [input.upstream, "{ id: 'gpt-image-2'"],
    [input.upstream, "'/v1/images/generations'"],
    [input.harness, 'SUB2API_MANAGED_IMAGE_MODELS_JSON'],
    [input.harness, 'handleImageGenerationApiPost'],
  ] as const
  const ready = requiredFragments.every(([source, fragment]) =>
    source.includes(fragment),
  )
  return {
    id: 'sandbox_image_fixture_config',
    ready,
    detail: ready
      ? 'synthetic image endpoint and managed image acceptance case are configured'
      : 'synthetic image endpoint or managed image acceptance configuration is incomplete',
  }
}

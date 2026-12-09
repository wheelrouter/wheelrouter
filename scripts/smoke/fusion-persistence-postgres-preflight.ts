export type FusionPersistencePreflight =
  | {
      app: 'loopback'
      database: 'explicit_loopback_test_or_preview'
      databaseUrl: string
      source: 'DATABASE_URL' | 'FUSION_PERSISTENCE_DATABASE_URL'
      status: 'ready_to_attempt_local_acceptance'
    }
  | {
      app: 'loopback' | 'unsafe'
      blocker: {
        code: 'missing_explicit_database_url' | 'unsafe_local_target'
        target?: 'application' | 'database'
      }
      database: 'explicit_loopback_test_or_preview' | 'unconfigured' | 'unsafe'
      status: 'blocked'
    }

type PreflightEnvironment = Partial<Record<
  'DATABASE_URL' | 'FUSION_PERSISTENCE_DATABASE_URL' | 'SMOKE_BASE_URL',
  string | undefined
>>

export function evaluateFusionPersistencePreflight(
  environment: PreflightEnvironment,
): FusionPersistencePreflight {
  const explicitDatabase = readExplicitDatabaseUrl(environment)
  if (!explicitDatabase) {
    return {
      app: isSafeLoopbackApp(environment.SMOKE_BASE_URL?.trim() || 'http://127.0.0.1:3000')
        ? 'loopback'
        : 'unsafe',
      blocker: { code: 'missing_explicit_database_url' },
      database: 'unconfigured',
      status: 'blocked',
    }
  }

  if (!isSafeLoopbackDatabase(explicitDatabase.value)) {
    return {
      app: 'loopback',
      blocker: { code: 'unsafe_local_target', target: 'database' },
      database: 'unsafe',
      status: 'blocked',
    }
  }

  const appUrl = environment.SMOKE_BASE_URL?.trim() || 'http://127.0.0.1:3000'
  if (!isSafeLoopbackApp(appUrl)) {
    return {
      app: 'unsafe',
      blocker: { code: 'unsafe_local_target', target: 'application' },
      database: 'explicit_loopback_test_or_preview',
      status: 'blocked',
    }
  }

  return {
    app: 'loopback',
    database: 'explicit_loopback_test_or_preview',
    databaseUrl: explicitDatabase.value,
    source: explicitDatabase.source,
    status: 'ready_to_attempt_local_acceptance',
  }
}

export function serializeFusionPersistencePreflight(result: FusionPersistencePreflight) {
  const ready = result.status === 'ready_to_attempt_local_acceptance'
  return {
    ...(ready ? {} : { blocker: result.blocker }),
    database: result.database,
    database_connections: 0,
    mode: 'preflight',
    object: 'fusion_persistence_postgres_smoke',
    provider_requests: 0,
    ready,
    status: result.status,
    target: {
      application: result.app,
      ...(ready ? { database_configuration_source: result.source } : {}),
    },
  }
}

function readExplicitDatabaseUrl(environment: PreflightEnvironment) {
  const fusionUrl = environment.FUSION_PERSISTENCE_DATABASE_URL?.trim()
  if (fusionUrl) {
    return { source: 'FUSION_PERSISTENCE_DATABASE_URL' as const, value: fusionUrl }
  }
  const databaseUrl = environment.DATABASE_URL?.trim()
  if (databaseUrl) return { source: 'DATABASE_URL' as const, value: databaseUrl }
  return null
}

function isSafeLoopbackDatabase(value: string) {
  try {
    const parsed = new URL(value)
    const database = parsed.pathname.replace(/^\//, '')
    return (
      ['postgres:', 'postgresql:'].includes(parsed.protocol)
      && isLoopback(parsed.hostname)
      && (database === 'wheelrouter_local_preview' || /(?:^|[_-])(?:test|preview)(?:$|[_-])/i.test(database))
      && !parsed.search
      && !parsed.hash
    )
  } catch {
    return false
  }
}

function isSafeLoopbackApp(value: string) {
  try {
    const parsed = new URL(value)
    return (
      ['http:', 'https:'].includes(parsed.protocol)
      && isLoopback(parsed.hostname)
      && !parsed.username
      && !parsed.password
    )
  } catch {
    return false
  }
}

function isLoopback(hostname: string) {
  return ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(hostname)
}

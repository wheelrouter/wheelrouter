import { inspectSandboxDatabaseTarget } from './managed-sandbox-readiness'

export type ManagedAuthenticatedAcceptanceConfig = {
  appBaseUrl: string
  databaseUrl: string
  sessionCookie: string
}

export function readManagedAuthenticatedAcceptanceConfig(
  environment: NodeJS.ProcessEnv,
): ManagedAuthenticatedAcceptanceConfig {
  const database = inspectSandboxDatabaseTarget(
    environment.STRIPE_ACCEPTANCE_TEST_DATABASE_URL,
  )
  if (!database.target) throw new Error(database.check.detail)

  const rawBaseUrl = environment.MANAGED_AUTHENTICATED_ACCEPTANCE_BASE_URL?.trim()
  let app: URL
  try {
    app = new URL(rawBaseUrl ?? '')
  } catch {
    throw new Error('MANAGED_AUTHENTICATED_ACCEPTANCE_BASE_URL is invalid')
  }
  const port = Number(app.port)
  if (
    app.protocol !== 'http:' ||
    app.hostname !== '127.0.0.1' ||
    app.pathname !== '/' ||
    app.search ||
    app.hash ||
    !Number.isSafeInteger(port) ||
    port < 1024 ||
    port > 65535 ||
    [3000, 8088, 8091].includes(port)
  ) {
    throw new Error(
      'authenticated acceptance must use an explicit unused http://127.0.0.1 port other than 3000, 8088, or 8091',
    )
  }

  if (
    environment.SUB2API_MANAGED_SANDBOX !== 'isolated' ||
    environment.SUB2API_MANAGED_ENABLED !== 'true' ||
    environment.SUB2API_MANAGED_ENVIRONMENT !== 'test' ||
    environment.SUB2API_MANAGED_INSTANCE_ID !== 'sandbox-local' ||
    environment.SUB2API_MANAGED_API_BASE_URL !==
      'http://127.0.0.1:8091/api/v1'
  ) {
    throw new Error(
      'authenticated acceptance requires the isolated test managed core at 127.0.0.1:8091',
    )
  }

  const groupId = Number(environment.SUB2API_MANAGED_GROUP_ID)
  if (
    !environment.SUB2API_MANAGED_ADMIN_KEY?.trim() ||
    (environment.SUB2API_MANAGED_SECRET?.trim().length ?? 0) < 32 ||
    !Number.isSafeInteger(groupId) ||
    groupId < 1
  ) {
    throw new Error(
      'authenticated acceptance requires the sandbox admin key, encryption secret, and positive group id',
    )
  }

  const sessionCookie =
    environment.MANAGED_AUTHENTICATED_ACCEPTANCE_SESSION_COOKIE?.trim() ?? ''
  if (
    !/^(__Secure-)?better-auth\.session_token=[^;\s]+$/.test(sessionCookie)
  ) {
    throw new Error(
      'MANAGED_AUTHENTICATED_ACCEPTANCE_SESSION_COOKIE must contain only one Better Auth session cookie',
    )
  }

  return {
    appBaseUrl: app.origin,
    databaseUrl: database.target.connectionString,
    sessionCookie,
  }
}

export function safeManagedAuthenticatedAcceptanceReadiness(
  environment: NodeJS.ProcessEnv,
) {
  try {
    const config = readManagedAuthenticatedAcceptanceConfig(environment)
    return {
      object: 'managed_authenticated_acceptance_readiness' as const,
      ready: true,
      app_origin: config.appBaseUrl,
      database_name: new URL(config.databaseUrl).pathname.slice(1),
      session_cookie_configured: true,
    }
  } catch (error) {
    return {
      object: 'managed_authenticated_acceptance_readiness' as const,
      ready: false,
      error:
        error instanceof Error
          ? error.message
          : 'invalid authenticated acceptance configuration',
      session_cookie_configured: Boolean(
        environment.MANAGED_AUTHENTICATED_ACCEPTANCE_SESSION_COOKIE,
      ),
    }
  }
}

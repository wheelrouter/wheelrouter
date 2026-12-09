import { execFile } from 'node:child_process'
import { createHash, X509Certificate } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import net from 'node:net'
import { promisify } from 'node:util'
import pg from 'pg'
import {
  REQUIRED_MANAGED_MIGRATIONS,
  SANDBOX_INGRESS_NETWORK,
  SANDBOX_NETWORK,
  fixtureSourceReadiness,
  inspectSandboxDatabaseTarget,
  inspectSandboxTopology,
  migrationReadiness,
  type DockerContainer,
  type ReadinessCheck,
} from './managed-sandbox-readiness'

const execFileAsync = promisify(execFile)
const checks: ReadinessCheck[] = []
const databaseInspection = inspectSandboxDatabaseTarget(
  process.env.STRIPE_ACCEPTANCE_TEST_DATABASE_URL,
  [process.env.DATABASE_URL, process.env.MIGRATION_DATABASE_URL],
)
checks.push(databaseInspection.check)

async function inspectDocker(): Promise<void> {
  try {
    const [{ stdout: sandboxRaw }, { stdout: ingressRaw }] = await Promise.all([
      execFileAsync('docker', ['network', 'inspect', SANDBOX_NETWORK], {
        encoding: 'utf8',
      }),
      execFileAsync('docker', ['network', 'inspect', SANDBOX_INGRESS_NETWORK], {
        encoding: 'utf8',
      }),
    ])
    const sandbox = JSON.parse(sandboxRaw) as Array<{
      Internal?: boolean
      Containers?: Record<string, { Name?: string }>
    }>
    const ingress = JSON.parse(ingressRaw) as Array<{
      Internal?: boolean
      Containers?: Record<string, { Name?: string }>
    }>
    const services = ['sub2api', 'fixture', 'ingress', 'postgres', 'redis']
    const entries = await Promise.all(
      services.map(async (service) => {
        const { stdout } = await execFileAsync(
          'docker',
          ['inspect', `wheelrouter-core-sandbox-${service}-1`],
          { encoding: 'utf8' },
        )
        const parsed = JSON.parse(stdout) as Array<DockerContainer>
        return [service, parsed[0]] as const
      }),
    )
    checks.push(
      ...inspectSandboxTopology({
        sandboxInternal: sandbox[0]?.Internal === true,
        ingressInternal: ingress[0]?.Internal === true,
        sandboxMembers: Object.values(sandbox[0]?.Containers ?? {})
          .map((container) => container.Name)
          .filter((name): name is string => Boolean(name)),
        ingressMembers: Object.values(ingress[0]?.Containers ?? {})
          .map((container) => container.Name)
          .filter((name): name is string => Boolean(name)),
        containers: Object.fromEntries(entries),
      }),
    )
  } catch {
    checks.push({
      id: 'docker_topology',
      ready: false,
      detail: 'sandbox Docker networks or containers are unavailable',
    })
  }
}

async function inspectCertificate(): Promise<void> {
  try {
    const certificatePath = 'integrations/sub2api/.sandbox-tls/cert.pem'
    const keyPath = 'integrations/sub2api/.sandbox-tls/key.pem'
    const [certificatePem, keyStat] = await Promise.all([
      readFile(certificatePath, 'utf8'),
      stat(keyPath),
    ])
    const certificate = new X509Certificate(certificatePem)
    const validNow =
      Date.parse(certificate.validFrom) <= Date.now() &&
      Date.parse(certificate.validTo) > Date.now()
    const privateKeyRestricted = (keyStat.mode & 0o077) === 0
    checks.push({
      id: 'sandbox_tls_certificate',
      ready: validNow,
      detail: validNow
        ? 'sandbox fixture certificate is currently valid'
        : 'sandbox fixture certificate is absent, invalid, or expired',
    })
    checks.push({
      id: 'sandbox_tls_private_key_permissions',
      ready: privateKeyRestricted,
      detail: privateKeyRestricted
        ? 'sandbox private key permissions exclude group and other access'
        : 'sandbox private key permissions must be restricted to its owner',
    })
  } catch {
    checks.push({
      id: 'sandbox_tls_certificate',
      ready: false,
      detail: 'sandbox fixture certificate or private key is unavailable',
    })
  }
}

async function inspectFixtureSources(): Promise<void> {
  try {
    const [compose, upstream, harness] = await Promise.all([
      readFile('integrations/sub2api/sandbox.compose.yaml', 'utf8'),
      readFile('integrations/sub2api/sandbox-upstream.mjs', 'utf8'),
      readFile('scripts/check-managed-core-postgres.ts', 'utf8'),
    ])
    checks.push(fixtureSourceReadiness({ compose, upstream, harness }))
  } catch {
    checks.push({
      id: 'sandbox_image_fixture_config',
      ready: false,
      detail: 'sandbox image fixture source files are unavailable',
    })
  }
}

async function inspectIngress(): Promise<void> {
  const reachable = await new Promise<boolean>((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port: 8091 })
    const finish = (result: boolean) => {
      socket.destroy()
      resolve(result)
    }
    socket.setTimeout(1_500)
    socket.once('connect', () => finish(true))
    socket.once('timeout', () => finish(false))
    socket.once('error', () => finish(false))
  })
  checks.push({
    id: 'sandbox_ingress_reachable',
    ready: reachable,
    detail: reachable
      ? 'TCP ingress is reachable at 127.0.0.1:8091'
      : 'TCP ingress is not reachable at 127.0.0.1:8091',
  })
}

async function inspectDatabase(): Promise<void> {
  const target = databaseInspection.target
  if (!target) return

  const client = new pg.Client({
    connectionString: target.connectionString,
    application_name: 'wheelrouter-managed-sandbox-readiness',
    connectionTimeoutMillis: 2_000,
  })
  try {
    await client.connect()
    await client.query('begin read only')
    const identity = await client.query<{
      database_name: string
      read_only: string
    }>(
      `select current_database() as database_name,
              current_setting('transaction_read_only') as read_only`,
    )
    const identityReady =
      identity.rows[0]?.database_name === target.databaseName &&
      identity.rows[0]?.read_only === 'on'
    checks.push({
      id: 'database_read_only_connection',
      ready: identityReady,
      detail: identityReady
        ? `read-only transaction confirmed for ${target.databaseName}`
        : 'database identity or read-only transaction verification failed',
    })

    const table = await client.query<{ migration_table: string | null }>(
      `select to_regclass('public."_ai_gateway_migrations"')::text as migration_table`,
    )
    if (!table.rows[0]?.migration_table) {
      checks.push({
        id: 'database_migrations',
        ready: false,
        detail: 'migration ledger table is missing',
      })
      return
    }

    const appliedRows = await client.query<{
      filename: string
      checksum: string
    }>(
      `select filename, checksum
         from "_ai_gateway_migrations"
        where filename = any($1::text[])`,
      [[...REQUIRED_MANAGED_MIGRATIONS]],
    )
    const applied = new Map(
      appliedRows.rows.map((row) => [row.filename, row.checksum]),
    )
    const expected = new Map<string, string>()
    for (const filename of REQUIRED_MANAGED_MIGRATIONS) {
      const source = await readFile(`drizzle/${filename}`, 'utf8')
      expected.set(filename, createHash('sha256').update(source).digest('hex'))
    }
    checks.push(migrationReadiness(applied, expected))
  } catch {
    checks.push({
      id: 'database_read_only_connection',
      ready: false,
      detail: 'acceptance database could not be inspected read-only',
    })
  } finally {
    try {
      await client.query('rollback')
    } catch {
      // Connection failure may occur before the read-only transaction begins.
    }
    await client.end().catch(() => undefined)
  }
}

await Promise.all([
  inspectDocker(),
  inspectCertificate(),
  inspectFixtureSources(),
  inspectIngress(),
  inspectDatabase(),
])

const blockers = checks.filter((check) => !check.ready).map((check) => check.id)
const report = {
  object: 'managed_sandbox_acceptance_readiness',
  ready: blockers.length === 0,
  mode: 'read_only_preflight',
  endpoint: '127.0.0.1:8091',
  database: {
    configured: Boolean(databaseInspection.target),
    name: databaseInspection.target?.databaseName ?? null,
  },
  checks,
  blockers,
  side_effects: {
    creates_users: false,
    creates_keys: false,
    creates_orders: false,
    rotates_secrets: false,
    calls_inference: false,
    starts_or_stops_containers: false,
  },
  next_command:
    blockers.length === 0 ? 'pnpm managed-sandbox:acceptance' : null,
  manual_gate:
    'The full acceptance harness separately verifies native compliance acknowledgement; this preflight never signs in or accepts it.',
}

process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
if (blockers.length) process.exitCode = 1

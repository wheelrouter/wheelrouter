import { sql } from 'drizzle-orm'

import { db } from '#/db'

export const requiredSchemaMigration =
  '0087_responses_unknown_cost.sql'

export function handleLivenessRequest() {
  const commit = resolveDeploymentCommit()

  return Response.json(
    {
      checked_at: new Date().toISOString(),
      commit,
      object: 'deployment_liveness',
      status: 'ok',
    },
    {
      headers: {
        'cache-control': 'no-store',
      },
    },
  )
}

export async function handleReadinessRequest() {
  const commit = resolveDeploymentCommit()

  try {
    const result = await db.execute(sql`
      select exists(
        select 1
        from "_ai_gateway_migrations"
        where "filename" = ${requiredSchemaMigration}
      ) as "schema_ready"
    `)
    const schemaReady = result.rows[0]?.schema_ready === true

    if (!schemaReady) {
      throw new Error(
        `Required schema migration ${requiredSchemaMigration} is not applied.`,
      )
    }

    return Response.json(
      {
        checked_at: new Date().toISOString(),
        checks: {
          database: 'ready',
          server: 'ready',
        },
        commit,
        object: 'deployment_readiness',
        status: 'ready',
      },
      {
        headers: {
          'cache-control': 'no-store',
        },
      },
    )
  } catch (error) {
    console.error('Deployment readiness check failed', error)

    return Response.json(
      {
        checked_at: new Date().toISOString(),
        checks: {
          database: 'unavailable',
          server: 'ready',
        },
        commit,
        object: 'deployment_readiness',
        status: 'unavailable',
      },
      {
        headers: {
          'cache-control': 'no-store',
        },
        status: 503,
      },
    )
  }
}

export function resolveDeploymentCommit(
  env: Readonly<Record<string, string | undefined>> = process.env,
) {
  return (
    readNonEmpty(env.DEPLOYMENT_GIT_COMMIT) ??
    readNonEmpty(env.RENDER_GIT_COMMIT) ??
    readNonEmpty(env.RAILWAY_GIT_COMMIT_SHA) ??
    null
  )
}

function readNonEmpty(value: string | undefined) {
  const normalized = value?.trim()
  return normalized ? normalized : null
}

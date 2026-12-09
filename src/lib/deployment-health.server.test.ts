import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
}))

vi.mock('#/db', () => ({
  db: {
    execute: mocks.execute,
  },
}))

import {
  handleReadinessRequest,
  requiredSchemaMigration,
  resolveDeploymentCommit,
} from '#/lib/deployment-health.server'

beforeEach(() => {
  mocks.execute.mockReset()
})

describe('resolveDeploymentCommit', () => {
  it('prefers the explicit deployment commit used by Cloudflare', () => {
    expect(
      resolveDeploymentCommit({
        DEPLOYMENT_GIT_COMMIT: 'cloudflare-sha',
        RAILWAY_GIT_COMMIT_SHA: 'railway-sha',
        RENDER_GIT_COMMIT: 'render-sha',
      }),
    ).toBe('cloudflare-sha')
  })

  it('prefers the Render runtime commit when both platforms are present', () => {
    expect(
      resolveDeploymentCommit({
        RAILWAY_GIT_COMMIT_SHA: 'railway-sha',
        RENDER_GIT_COMMIT: 'render-sha',
      }),
    ).toBe('render-sha')
  })

  it('falls back to Railway and ignores blank deployment metadata', () => {
    expect(
      resolveDeploymentCommit({
        RAILWAY_GIT_COMMIT_SHA: ' railway-sha ',
        RENDER_GIT_COMMIT: ' ',
      }),
    ).toBe('railway-sha')
    expect(resolveDeploymentCommit({})).toBeNull()
  })
})

describe('handleReadinessRequest', () => {
  it('returns ready only when the required schema migration is applied', async () => {
    mocks.execute.mockResolvedValueOnce({
      rows: [{ schema_ready: true }],
    })

    const response = await handleReadinessRequest()
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body).toMatchObject({
      checks: {
        database: 'ready',
        server: 'ready',
      },
      object: 'deployment_readiness',
      status: 'ready',
    })
    expect(requiredSchemaMigration).toBe(
      '0087_responses_unknown_cost.sql',
    )
  })

  it('fails closed when the database is reachable but the schema is stale', async () => {
    mocks.execute.mockResolvedValueOnce({
      rows: [{ schema_ready: false }],
    })
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const response = await handleReadinessRequest()
    const body = await response.json()

    expect(response.status).toBe(503)
    expect(body).toMatchObject({
      checks: {
        database: 'unavailable',
        server: 'ready',
      },
      object: 'deployment_readiness',
      status: 'unavailable',
    })
    expect(errorSpy).toHaveBeenCalledWith(
      'Deployment readiness check failed',
      expect.objectContaining({
        message: expect.stringContaining(requiredSchemaMigration),
      }),
    )
    errorSpy.mockRestore()
  })

  it('fails closed when the migration ledger cannot be queried', async () => {
    mocks.execute.mockRejectedValueOnce(new Error('database unavailable'))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const response = await handleReadinessRequest()

    expect(response.status).toBe(503)
    expect(errorSpy).toHaveBeenCalled()
    errorSpy.mockRestore()
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const database = {
    select: vi.fn(() => 'selected'),
  }

  return {
    database,
    drizzle: vi.fn(() => database),
    pool: vi.fn(),
  }
})

vi.mock('drizzle-orm/node-postgres', () => ({
  drizzle: mocks.drizzle,
}))

vi.mock('pg', () => ({
  default: {
    Client: vi.fn(),
    Pool: mocks.pool,
  },
}))

describe('Node database pool lifecycle', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    delete (globalThis as { db?: unknown }).db
    delete (globalThis as { pool?: unknown }).pool
    process.env.DATABASE_URL = 'postgresql://localhost/wheelrouter'
    process.env.NODE_ENV = 'production'
  })

  afterEach(() => {
    delete (globalThis as { db?: unknown }).db
    delete (globalThis as { pool?: unknown }).pool
  })

  it('reuses one pool and database across production accesses', async () => {
    const { db } = await import('./index')

    expect(db.select()).toBe('selected')
    expect(db.select()).toBe('selected')
    expect(mocks.database.select).toHaveBeenCalledTimes(2)
    expect(mocks.pool).toHaveBeenCalledTimes(1)
    expect(mocks.drizzle).toHaveBeenCalledTimes(1)
  })
})

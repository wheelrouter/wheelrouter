import { describe, expect, it, vi } from 'vitest'

import {
  handleSub2ApiUserLinkRequest,
  handleSub2ApiUserLinkStatusRequest,
} from './sub2api-user-link.server'

const request = () =>
  new Request('http://localhost:3000/api/product/auth/link', {
    method: 'POST',
    headers: { origin: 'http://localhost:3000' },
  })

const localSession = {
  user: { id: 'local-user', email: 'Person@Example.com', name: 'Person' },
}
const coreSession = {
  ok: true as const,
  user: {
    id: 41,
    email: 'person@example.com',
    username: 'person',
    role: 'user' as const,
    balance: 0,
    concurrency: 5,
    status: 'active' as const,
    allowedGroups: null,
  },
}
const link = {
  id: 'link-id',
  localUserId: 'local-user',
  coreUserId: 41,
  coreEmailSnapshot: 'person@example.com',
  createdAt: new Date('2026-09-16T00:00:00Z'),
  lastVerifiedAt: new Date('2026-09-16T00:00:00Z'),
}

describe('sub2api explicit identity link', () => {
  it('requires a valid Better Auth session before checking core identity', async () => {
    const resolveCoreSession = vi.fn()
    const response = await handleSub2ApiUserLinkRequest(request(), {
      readLocalSession: async () => null,
      resolveCoreSession,
    })

    expect(response.status).toBe(401)
    expect(resolveCoreSession).not.toHaveBeenCalled()
  })

  it('requires independently authenticated accounts with the same normalized email', async () => {
    const store = { link: vi.fn() }
    const response = await handleSub2ApiUserLinkRequest(request(), {
      readLocalSession: async () => localSession,
      resolveCoreSession: async () => ({
        ...coreSession,
        user: { ...coreSession.user, email: 'someone-else@example.com' },
      }),
      store,
    })

    expect(response.status).toBe(409)
    expect(store.link).not.toHaveBeenCalled()
  })

  it('creates an explicit one-to-one link without accepting ids from the browser body', async () => {
    const store = { link: vi.fn(async () => ({ status: 'linked' as const, link })) }
    const response = await handleSub2ApiUserLinkRequest(request(), {
      readLocalSession: async () => localSession,
      resolveCoreSession: async () => coreSession,
      store,
    })

    expect(response.status).toBe(200)
    expect(store.link).toHaveBeenCalledWith({
      localUserId: 'local-user',
      coreUserId: 41,
      coreEmail: 'person@example.com',
    })
    expect(await response.json()).toEqual({
      linked: true,
      alreadyLinked: false,
      coreUser: { id: 41, email: 'person@example.com' },
    })
  })

  it('does not overwrite an existing identity conflict', async () => {
    const response = await handleSub2ApiUserLinkRequest(request(), {
      readLocalSession: async () => localSession,
      resolveCoreSession: async () => coreSession,
      store: { link: async () => ({ status: 'core_conflict' }) },
    })

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ code: 'identity_link_conflict' })
  })

  it('rejects cross-origin linking before reading either session', async () => {
    const readLocalSession = vi.fn()
    const incoming = request()
    incoming.headers.set('origin', 'https://attacker.example')
    const response = await handleSub2ApiUserLinkRequest(incoming, { readLocalSession })

    expect(response.status).toBe(403)
    expect(readLocalSession).not.toHaveBeenCalled()
  })

  it('reads the durable link status from the authenticated local identity', async () => {
    const findByLocalUserId = vi.fn(async () => link)
    const response = await handleSub2ApiUserLinkStatusRequest(request(), {
      readLocalSession: async () => localSession,
      store: { findByLocalUserId, link: vi.fn() },
    })

    expect(response.status).toBe(200)
    expect(findByLocalUserId).toHaveBeenCalledWith('local-user')
    expect(await response.json()).toMatchObject({
      linked: true,
      coreUser: { id: 41, email: 'person@example.com' },
    })
  })
})

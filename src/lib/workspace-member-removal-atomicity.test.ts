import { readFileSync } from 'node:fs'

import { beforeEach, describe, expect, it, vi } from 'vitest'

const harness = vi.hoisted(() => ({
  auditFailure: null as Error | null,
  commits: 0,
  deletes: [] as Array<unknown>,
  events: [] as Array<string>,
  inArrays: [] as Array<{ column: unknown; values: Array<unknown> }>,
  inserts: [] as Array<{ table: unknown; values: unknown }>,
  rollbacks: 0,
  selectResults: [] as Array<Array<Record<string, unknown>>>,
  txSelects: [] as Array<{
    forModes: Array<unknown>
    orderBy: Array<unknown>
    selection: unknown
  }>,
  updates: [] as Array<{ set: unknown; where?: unknown }>,
  updateResult: [] as Array<Record<string, unknown>>,
  updateResults: [] as Array<Array<Record<string, unknown>>>,
}))

function table(name: string): Record<string, string> {
  return new Proxy(
    { __table: name } as Record<string, string>,
    {
      get: (target, key) =>
        key in target ? target[String(key)] : `${name}.${String(key)}`,
    },
  )
}

const schema = vi.hoisted(() => ({
  apiKey: table('apiKey'),
  apiKeyAuditEvent: table('apiKeyAuditEvent'),
  user: table('user'),
  workspace: table('workspace'),
  workspaceInvite: table('workspaceInvite'),
  workspaceInviteAuditEvent: table('workspaceInviteAuditEvent'),
  workspaceInviteOutbox: table('workspaceInviteOutbox'),
  workspaceMember: table('workspaceMember'),
}))

vi.mock('drizzle-orm', () => {
  const expression = (op: string) => (...args: Array<unknown>) => ({ args, op })
  return {
    and: expression('and'),
    asc: expression('asc'),
    count: vi.fn(() => ({ op: 'count' })),
    eq: expression('eq'),
    gt: expression('gt'),
    inArray: vi.fn((column: unknown, values: Array<unknown>) => {
      harness.inArrays.push({ column, values: [...values] })
      return { column, op: 'inArray', values }
    }),
    isNull: expression('isNull'),
    lt: expression('lt'),
    lte: expression('lte'),
    or: expression('or'),
    sql: Object.assign(
      (strings: TemplateStringsArray, ...values: Array<unknown>) => ({ strings, values }),
      { raw: vi.fn() },
    ),
  }
})

vi.mock('#/db/schema', () => schema)

function selectable(
  result: Array<Record<string, unknown>>,
  observation?: {
    forModes: Array<unknown>
    orderBy: Array<unknown>
    selection: unknown
  },
) {
  const query = {
    for: vi.fn((mode: unknown) => {
      observation?.forModes.push(mode)
      return query
    }),
    from: vi.fn(() => query),
    innerJoin: vi.fn(() => query),
    limit: vi.fn(async () => result),
    orderBy: vi.fn((...values: Array<unknown>) => {
      observation?.orderBy.push(...values)
      return query
    }),
    then: (
      resolve: (value: Array<Record<string, unknown>>) => unknown,
      reject: (reason: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
    where: vi.fn(() => query),
  }
  return query
}

const tx = {
  delete: vi.fn((target: unknown) => {
    const query = {
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve(undefined).then(resolve, reject),
      where: vi.fn((where: unknown) => {
        harness.events.push('member-delete')
        harness.deletes.push({ target, where })
        return query
      }),
    }
    return query
  }),
  insert: vi.fn((target: unknown) => ({
    values: vi.fn(async (values: unknown) => {
      harness.events.push('audit-insert')
      harness.inserts.push({ table: target, values })
      if (harness.auditFailure) throw harness.auditFailure
    }),
  })),
  select: vi.fn((selection?: unknown) => {
    const observation = {
      forModes: [] as Array<unknown>,
      orderBy: [] as Array<unknown>,
      selection,
    }
    harness.txSelects.push(observation)
    return selectable(harness.selectResults.shift() ?? [], observation)
  }),
  update: vi.fn((target: unknown) => {
    const update: { set: unknown; where?: unknown } = { set: undefined }
    const query = {
      returning: vi.fn(async () => {
        harness.events.push(
          target === schema.apiKey ? 'key-revoke' : 'member-role-update',
        )
        return harness.updateResults.shift() ?? harness.updateResult
      }),
      set: vi.fn((values: unknown) => {
        update.set = values
        harness.updates.push(update)
        return query
      }),
      where: vi.fn((where: unknown) => {
        update.where = where
        return query
      }),
    }
    return query
  }),
}

const db = {
  select: vi.fn(() => selectable(harness.selectResults.shift() ?? [])),
  transaction: vi.fn(async (callback: (executor: typeof tx) => unknown) => {
    harness.events.push('transaction-start')
    try {
      const result = await callback(tx)
      harness.commits += 1
      harness.events.push('transaction-commit')
      return result
    } catch (error) {
      harness.rollbacks += 1
      harness.events.push('transaction-rollback')
      throw error
    }
  }),
}

vi.mock('#/db', () => ({ db }))
vi.mock('#/lib/workspace-invite-delivery', () => ({
  canClaimWorkspaceInviteDelivery: vi.fn(),
}))

const {
  removeOpenRouterWorkspaceMembersForUser,
  updateOpenRouterWorkspaceMemberRoleForUser,
} = await import('#/lib/workspaces.server')

const workspaceRow = {
  id: 'workspace-1',
  slug: 'workspace-one',
  userId: 'owner-1',
}

function queueOwnerRemoval(
  members: Array<Record<string, unknown>>,
  activeKeys: Array<Record<string, unknown>> = [],
) {
  harness.selectResults.push(
    [workspaceRow],
    [workspaceRow],
    [{ id: workspaceRow.id, userId: workspaceRow.userId }],
    members,
    activeKeys,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  harness.auditFailure = null
  harness.commits = 0
  harness.deletes.length = 0
  harness.events.length = 0
  harness.inArrays.length = 0
  harness.inserts.length = 0
  harness.rollbacks = 0
  harness.selectResults.length = 0
  harness.txSelects.length = 0
  harness.updates.length = 0
  harness.updateResult = []
  harness.updateResults.length = 0
})

describe('workspace member removal transaction', () => {
  it('denies a stale admin after locking and rereading membership', async () => {
    harness.selectResults.push(
      [],
      [{ row: workspaceRow }],
      [{ role: 'admin' }],
      [workspaceRow],
      [{ id: workspaceRow.id, userId: workspaceRow.userId }],
      [
        { role: 'member', userId: 'member-1' },
        { role: 'member', userId: 'stale-admin' },
      ],
    )

    await expect(
      removeOpenRouterWorkspaceMembersForUser(
        'stale-admin',
        workspaceRow.id,
        ['member-1'],
        { actorApiKeyId: 'management-key-1' },
      ),
    ).resolves.toEqual({
      error: 'Only workspace admins can manage members.',
      status: 403,
    })

    expect(tx.update).not.toHaveBeenCalled()
    expect(tx.insert).not.toHaveBeenCalled()
    expect(tx.delete).not.toHaveBeenCalled()

    const memberLocks = harness.txSelects.filter(
      ({ selection }) =>
        (selection as Record<string, unknown> | undefined)?.userId ===
        schema.workspaceMember.userId,
    )
    expect(memberLocks).toHaveLength(1)
    expect(memberLocks[0]).toMatchObject({
      forModes: ['update'],
      orderBy: [schema.workspaceMember.userId],
    })
    expect(
      harness.inArrays.find(
        ({ column }) => column === schema.workspaceMember.userId,
      )?.values,
    ).toEqual(['member-1', 'stale-admin'])
  })

  it('locks the actor and all requested targets once in deterministic order', async () => {
    harness.selectResults.push(
      [],
      [{ row: workspaceRow }],
      [{ role: 'admin' }],
      [workspaceRow],
      [{ id: workspaceRow.id, userId: workspaceRow.userId }],
      [
        { role: 'admin', userId: 'admin-1' },
        { role: 'member', userId: 'member-a' },
        { role: 'member', userId: 'member-z' },
      ],
      [],
    )

    await expect(
      removeOpenRouterWorkspaceMembersForUser(
        'admin-1',
        workspaceRow.id,
        ['member-z', 'member-a'],
        { actorApiKeyId: 'management-key-1' },
      ),
    ).resolves.toEqual({ removed_count: 2 })

    const memberLocks = harness.txSelects.filter(
      ({ selection }) =>
        (selection as Record<string, unknown> | undefined)?.userId ===
        schema.workspaceMember.userId,
    )
    expect(memberLocks).toHaveLength(1)
    expect(memberLocks[0]).toMatchObject({
      forModes: ['update'],
      orderBy: [schema.workspaceMember.userId],
    })
    expect(
      harness.inArrays.find(
        ({ column }) => column === schema.workspaceMember.userId,
      )?.values,
    ).toEqual(['admin-1', 'member-a', 'member-z'])
  })

  it('narrows key revocation and member deletion to actual locked members', async () => {
    queueOwnerRemoval([{ userId: 'member-1' }])
    harness.updateResult = [{ id: 'key-disabled-1' }]

    await expect(
      removeOpenRouterWorkspaceMembersForUser(
        'owner-1',
        workspaceRow.id,
        ['member-1', 'not-a-member'],
        { actorApiKeyId: null },
      ),
    ).resolves.toEqual({ removed_count: 1 })

    const narrowedMembershipPredicates = harness.inArrays.filter(
      ({ column }) =>
        column === schema.apiKey.creatorUserId ||
        column === schema.apiKey.userId ||
        column === schema.workspaceMember.userId,
    )
    expect(narrowedMembershipPredicates.slice(-3)).toEqual([
      { column: schema.apiKey.creatorUserId, values: ['member-1'] },
      { column: schema.apiKey.userId, values: ['member-1'] },
      { column: schema.workspaceMember.userId, values: ['member-1'] },
    ])
    expect(
      harness.inArrays.filter(({ values }) => values.includes('not-a-member')),
    ).toHaveLength(1)
  })

  it('blocks removal while an actual member still has an active key', async () => {
    queueOwnerRemoval(
      [{ userId: 'member-1' }],
      [{ creatorUserId: 'member-1', id: 'key-active-1', userId: 'member-1' }],
    )

    await expect(
      removeOpenRouterWorkspaceMembersForUser(
        'owner-1',
        workspaceRow.id,
        ['member-1'],
        { actorApiKeyId: null },
      ),
    ).resolves.toEqual({
      error:
        'Workspace members with active API keys cannot be removed. Delete or disable their active workspace API keys first.',
    })

    expect(tx.update).not.toHaveBeenCalled()
    expect(tx.insert).not.toHaveBeenCalled()
    expect(tx.delete).not.toHaveBeenCalled()
  })

  it('audits each exact revoked key before deleting members', async () => {
    queueOwnerRemoval([{ userId: 'member-1' }, { userId: 'member-2' }])
    harness.updateResult = [{ id: 'key-disabled-1' }, { id: 'key-expired-2' }]

    await expect(
      removeOpenRouterWorkspaceMembersForUser(
        'owner-1',
        workspaceRow.id,
        ['member-2', 'member-1'],
        { actorApiKeyId: 'management-key-1' },
      ),
    ).resolves.toEqual({ removed_count: 2 })

    expect(harness.inserts).toHaveLength(1)
    expect(harness.inserts[0].table).toBe(schema.apiKeyAuditEvent)
    const events = harness.inserts[0].values as Array<Record<string, unknown>>
    expect(events).toHaveLength(2)
    expect(events.map(({ targetApiKeyId }) => targetApiKeyId)).toEqual([
      'key-disabled-1',
      'key-expired-2',
    ])
    for (const event of events) {
      expect(event).toMatchObject({
        action: 'revoke',
        actorApiKeyId: 'management-key-1',
        userId: 'owner-1',
      })
      expect(JSON.parse(String(event.metadata))).toEqual({
        reason: 'workspace_member_removed',
        workspaceId: workspaceRow.id,
      })
    }
    expect(harness.events.indexOf('key-revoke')).toBeLessThan(
      harness.events.indexOf('audit-insert'),
    )
    expect(harness.events.indexOf('audit-insert')).toBeLessThan(
      harness.events.indexOf('member-delete'),
    )
  })

  it('rolls back an audit failure before member deletion', async () => {
    queueOwnerRemoval([{ userId: 'member-1' }])
    harness.updateResult = [{ id: 'key-disabled-1' }]
    harness.auditFailure = new Error('audit insert failed')

    await expect(
      removeOpenRouterWorkspaceMembersForUser(
        'owner-1',
        workspaceRow.id,
        ['member-1'],
        { actorApiKeyId: null },
      ),
    ).rejects.toThrow('audit insert failed')

    expect(harness.commits).toBe(0)
    expect(harness.rollbacks).toBe(1)
    expect(tx.delete).not.toHaveBeenCalled()
    expect(harness.events).not.toContain('member-delete')
  })
})

describe('workspace member removal caller audit identity', () => {
  it('pins Dashboard and Management callers to their respective actor descriptors', () => {
    const dashboard = readFileSync('src/lib/workspaces.ts', 'utf8')
    const management = readFileSync('src/lib/workspaces-api.server.ts', 'utf8')

    expect(dashboard).toMatch(
      /removeOpenRouterWorkspaceMembersForUser\([\s\S]*?\{ actorApiKeyId: null \},[\s\S]*?\)/,
    )
    expect(management).toMatch(
      /removeOpenRouterWorkspaceMembersForUser\([\s\S]*?\{ actorApiKeyId: authResult\.apiKeyId \},[\s\S]*?\)/,
    )
  })
})

describe('workspace member role downgrade transaction', () => {
  const memberRow = {
    createdAt: new Date('2026-09-26T00:00:00.000Z'),
    id: 'workspace-member-1',
    role: 'admin',
    userId: 'member-1',
    workspaceId: workspaceRow.id,
  }
  const downgradedMemberRow = { ...memberRow, role: 'member' }

  function queueOwnerDowngrade(
    activeManagementKeys: Array<Record<string, unknown>> = [],
  ) {
    harness.selectResults.push(
      [workspaceRow],
      [workspaceRow],
      [{ id: workspaceRow.id }],
      [memberRow],
      activeManagementKeys,
    )
  }

  it('blocks downgrade while the member has an active management key', async () => {
    queueOwnerDowngrade([{ id: 'management-key-active' }])

    await expect(
      updateOpenRouterWorkspaceMemberRoleForUser(
        'owner-1',
        workspaceRow.id,
        memberRow.userId,
        'member',
        { actorApiKeyId: null },
      ),
    ).resolves.toEqual({
      error:
        'Workspace admins with active management keys cannot be downgraded. Delete or disable their active management keys first.',
      status: 400,
    })

    expect(tx.update).not.toHaveBeenCalled()
    expect(tx.insert).not.toHaveBeenCalled()
  })

  it('audits each exact disabled or expired management key before updating the role', async () => {
    queueOwnerDowngrade()
    harness.updateResults.push(
      [{ id: 'management-key-disabled' }, { id: 'management-key-expired' }],
      [downgradedMemberRow],
    )

    await expect(
      updateOpenRouterWorkspaceMemberRoleForUser(
        'owner-1',
        workspaceRow.id,
        memberRow.userId,
        'member',
        { actorApiKeyId: null },
      ),
    ).resolves.toEqual({
      data: {
        created_at: '2026-09-26T00:00:00.000Z',
        id: memberRow.id,
        role: 'member',
        user_id: memberRow.userId,
        workspace_id: workspaceRow.id,
      },
    })

    expect(harness.inserts).toHaveLength(1)
    expect(harness.inserts[0].table).toBe(schema.apiKeyAuditEvent)
    const events = harness.inserts[0].values as Array<Record<string, unknown>>
    expect(events).toHaveLength(2)
    expect(events.map(({ targetApiKeyId }) => targetApiKeyId)).toEqual([
      'management-key-disabled',
      'management-key-expired',
    ])
    for (const event of events) {
      expect(event).toMatchObject({
        action: 'revoke',
        actorApiKeyId: null,
        userId: 'owner-1',
      })
      expect(JSON.parse(String(event.metadata))).toEqual({
        newRole: 'member',
        reason: 'workspace_member_role_downgraded',
        workspaceId: workspaceRow.id,
      })
    }
    expect(harness.events.indexOf('key-revoke')).toBeLessThan(
      harness.events.indexOf('audit-insert'),
    )
    expect(harness.events.indexOf('audit-insert')).toBeLessThan(
      harness.events.indexOf('member-role-update'),
    )
  })

  it('rolls back an audit failure before updating the member role', async () => {
    queueOwnerDowngrade()
    harness.updateResults.push([{ id: 'management-key-disabled' }])
    harness.auditFailure = new Error('audit insert failed')

    await expect(
      updateOpenRouterWorkspaceMemberRoleForUser(
        'owner-1',
        workspaceRow.id,
        memberRow.userId,
        'member',
        { actorApiKeyId: null },
      ),
    ).rejects.toThrow('audit insert failed')

    expect(harness.commits).toBe(0)
    expect(harness.rollbacks).toBe(1)
    expect(harness.events).not.toContain('member-role-update')
  })

  it('does not write an audit when no management key is revoked', async () => {
    queueOwnerDowngrade()
    harness.updateResults.push([], [downgradedMemberRow])

    await expect(
      updateOpenRouterWorkspaceMemberRoleForUser(
        'owner-1',
        workspaceRow.id,
        memberRow.userId,
        'member',
        { actorApiKeyId: null },
      ),
    ).resolves.toMatchObject({ data: { role: 'member' } })

    expect(tx.insert).not.toHaveBeenCalled()
    expect(harness.events).toContain('member-role-update')
  })

  it('denies a stale admin before checking or revoking management keys', async () => {
    harness.selectResults.push(
      [],
      [{ row: workspaceRow }],
      [{ role: 'admin' }],
      [workspaceRow],
      [{ id: workspaceRow.id }],
      [
        { ...memberRow, userId: 'member-1' },
        {
          ...memberRow,
          id: 'stale-admin-member',
          role: 'member',
          userId: 'stale-admin',
        },
      ],
    )

    await expect(
      updateOpenRouterWorkspaceMemberRoleForUser(
        'stale-admin',
        workspaceRow.id,
        memberRow.userId,
        'member',
        { actorApiKeyId: null },
      ),
    ).resolves.toEqual({
      error: 'Only workspace admins can update member roles.',
      status: 403,
    })

    expect(tx.update).not.toHaveBeenCalled()
    expect(tx.insert).not.toHaveBeenCalled()
  })
})

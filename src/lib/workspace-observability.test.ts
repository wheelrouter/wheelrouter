import {beforeEach, describe, expect, it, vi} from 'vitest'

import {
  deleteWorkspaceDestinationWithDependencies,
  listWorkspaceDestinationAuditEventsWithDependencies,
  listWorkspaceDestinationDeliveriesWithDependencies,
  saveWorkspaceDatadogHttpWithDependencies,
  saveWorkspaceGrafanaHttpWithDependencies,
  saveWorkspaceNewRelicHttpWithDependencies,
  saveWorkspaceOtlpHttpWithDependencies,
  saveWorkspacePostHogHttpWithDependencies,
  saveWorkspaceWebhookWithDependencies,
  setWorkspaceDestinationEnabledWithDependencies,
  validateListWorkspaceDestinationDeliveriesInput,
  validateSaveWorkspaceDatadogHttpInput,
  validateSaveWorkspaceGrafanaHttpInput,
  validateSaveWorkspaceNewRelicHttpInput,
  validateListWorkspaceDestinationAuditEventsInput,
  validateSaveWorkspaceOtlpHttpInput,
  validateSaveWorkspacePostHogHttpInput,
  validateSaveWorkspaceWebhookInput,
} from './workspace-observability'

const dependencies = {
  getOpenRouterWorkspaceForUser: vi.fn(),
  listObservabilityDeliveryHistoryForUser: vi.fn(),
  readCurrentSession: vi.fn(),
}

const input = {
  destinationId: 'destination-1',
  limit: 20,
  offset: 5,
  workspaceId: 'workspace-1',
}

async function expectResponseStatus(operation: Promise<unknown>, status: number) {
  await expect(operation).rejects.toMatchObject({status})
}

beforeEach(() => {
  vi.clearAllMocks()
  dependencies.readCurrentSession.mockResolvedValue({user: {id: 'user-1'}})
  dependencies.getOpenRouterWorkspaceForUser.mockResolvedValue({id: 'workspace-1'})
  dependencies.listObservabilityDeliveryHistoryForUser.mockResolvedValue({
    data: [],
    has_more: false,
    limit: 20,
    offset: 5,
    total_count: 0,
  })
})

describe('listWorkspaceDestinationDeliveries', () => {
  it('accepts the pagination boundaries and trims scope identifiers', () => {
    expect(validateListWorkspaceDestinationDeliveriesInput({
      destinationId: '  destination-1  ',
      limit: 100,
      offset: Number.MAX_SAFE_INTEGER,
      workspaceId: '  workspace-1  ',
    })).toEqual({
      destinationId: 'destination-1',
      limit: 100,
      offset: Number.MAX_SAFE_INTEGER,
      workspaceId: 'workspace-1',
    })
  })

  it.each([
    [null, 'Invalid delivery history input.'],
    [[], 'Invalid delivery history input.'],
    [{...input, unexpected: true}, 'Invalid delivery history input.'],
    [{...input, workspaceId: '   '}, 'Workspace and destination are required.'],
    [{...input, destinationId: '   '}, 'Workspace and destination are required.'],
    [{...input, limit: 0}, 'Limit must be an integer between 1 and 100.'],
    [{...input, limit: 101}, 'Limit must be an integer between 1 and 100.'],
    [{...input, limit: 1.5}, 'Limit must be an integer between 1 and 100.'],
    [{...input, limit: Number.MAX_VALUE}, 'Limit must be an integer between 1 and 100.'],
    [{...input, offset: -1}, 'Offset must be a non-negative integer.'],
    [{...input, offset: 1.5}, 'Offset must be a non-negative integer.'],
    [{...input, offset: Number.MAX_VALUE}, 'Offset must be a non-negative integer.'],
  ])('rejects invalid boundary input with a fixed error', (value, message) => {
    expect(() =>
      validateListWorkspaceDestinationDeliveriesInput(
        value as typeof input,
      ),
    ).toThrow(message)
  })

  it('returns 401 before workspace or history access when signed out', async () => {
    dependencies.readCurrentSession.mockResolvedValue(null)

    await expectResponseStatus(
      listWorkspaceDestinationDeliveriesWithDependencies(input, dependencies),
      401,
    )
    expect(dependencies.getOpenRouterWorkspaceForUser).not.toHaveBeenCalled()
    expect(dependencies.listObservabilityDeliveryHistoryForUser).not.toHaveBeenCalled()
  })

  it('returns 404 before history access when the workspace is inaccessible', async () => {
    dependencies.getOpenRouterWorkspaceForUser.mockResolvedValue(null)

    await expectResponseStatus(
      listWorkspaceDestinationDeliveriesWithDependencies(input, dependencies),
      404,
    )
    expect(dependencies.getOpenRouterWorkspaceForUser).toHaveBeenCalledWith(
      'user-1',
      'workspace-1',
    )
    expect(dependencies.listObservabilityDeliveryHistoryForUser).not.toHaveBeenCalled()
  })

  it('returns 404 when the destination is outside the active scope', async () => {
    dependencies.listObservabilityDeliveryHistoryForUser.mockResolvedValue(null)

    await expectResponseStatus(
      listWorkspaceDestinationDeliveriesWithDependencies(input, dependencies),
      404,
    )
  })

  it('forwards the exact scope and pagination and returns only safe camelCase fields', async () => {
    dependencies.listObservabilityDeliveryHistoryForUser.mockResolvedValue({
      data: [{
        attempt_count: 3,
        error_code: 'timeout',
        occurred_at: '2026-09-24T12:00:00.000Z',
        status: 'failed',
        url: 'https://secret.example',
        headers: {authorization: 'Bearer private'},
        secret: 'signing-secret',
        payload: 'private',
        model: 'private-model',
        generation: 'private-generation',
        raw_error: 'credential leaked',
      }],
      has_more: true,
      limit: 20,
      offset: 5,
      total_count: 42,
    })

    const result = await listWorkspaceDestinationDeliveriesWithDependencies(
      input,
      dependencies,
    )

    expect(dependencies.listObservabilityDeliveryHistoryForUser).toHaveBeenCalledWith(
      'user-1',
      input,
    )
    expect(result).toEqual({
      data: [{
        attemptCount: 3,
        errorCode: 'timeout',
        occurredAt: '2026-09-24T12:00:00.000Z',
        status: 'failed',
      }],
      hasMore: true,
      limit: 20,
      offset: 5,
      totalCount: 42,
    })
    expect(JSON.stringify(result)).not.toMatch(
      /secret\.example|private|credential leaked|url|headers|secret|payload|model|generation|raw_error/,
    )
  })
})

const auditListDependencies = {
  listObservabilityDestinationAuditEvents: vi.fn(),
  readCurrentSession: vi.fn(),
  requireWorkspaceAdminForUser: vi.fn(),
}

const auditListInput = {
  action: 'disabled' as const,
  destinationId: 'destination-1',
  limit: 25,
  offset: 10,
  workspaceId: 'workspace-1',
}

beforeEach(() => {
  auditListDependencies.readCurrentSession.mockResolvedValue({
    user: {id: 'user-1'},
  })
  auditListDependencies.requireWorkspaceAdminForUser.mockResolvedValue({
    role: 'admin',
    workspaceId: 'workspace-1',
  })
  auditListDependencies.listObservabilityDestinationAuditEvents.mockResolvedValue({
    data: [],
    has_more: false,
    limit: 25,
    offset: 10,
    total_count: 0,
  })
})

describe('listWorkspaceDestinationAuditEvents', () => {
  it('strictly validates the input allowlist and pagination', () => {
    expect(validateListWorkspaceDestinationAuditEventsInput({
      ...auditListInput,
      destinationId: '  destination-1  ',
      workspaceId: '  workspace-1  ',
    })).toEqual(auditListInput)

    for (const invalid of [
      {...auditListInput, secret: 'private'},
      {...auditListInput, limit: 0},
      {...auditListInput, limit: 101},
      {...auditListInput, limit: 1.5},
      {...auditListInput, offset: -1},
      {...auditListInput, offset: Number.MAX_SAFE_INTEGER + 1},
      {...auditListInput, destinationId: '   '},
      {...auditListInput, action: 'rotated'},
      {...auditListInput, workspaceId: '   '},
    ]) {
      expect(() => validateListWorkspaceDestinationAuditEventsInput(
        invalid as unknown as Parameters<
          typeof validateListWorkspaceDestinationAuditEventsInput
        >[0],
      ))
        .toThrow()
    }
  })

  it('requires a session before checking workspace administration', async () => {
    auditListDependencies.readCurrentSession.mockResolvedValue(null)

    await expectResponseStatus(
      listWorkspaceDestinationAuditEventsWithDependencies(
        auditListInput,
        auditListDependencies,
      ),
      401,
    )
    expect(auditListDependencies.requireWorkspaceAdminForUser).not.toHaveBeenCalled()
    expect(
      auditListDependencies.listObservabilityDestinationAuditEvents,
    ).not.toHaveBeenCalled()
  })

  it.each([
    [{error: 'forbidden'}, 403],
    [{error: 'not_found'}, 404],
  ] as const)('rejects workspace access %j before listing', async (access, status) => {
    auditListDependencies.requireWorkspaceAdminForUser.mockResolvedValue(access)

    await expectResponseStatus(
      listWorkspaceDestinationAuditEventsWithDependencies(
        auditListInput,
        auditListDependencies,
      ),
      status,
    )
    expect(
      auditListDependencies.listObservabilityDestinationAuditEvents,
    ).not.toHaveBeenCalled()
  })

  it('uses the authorized workspace and returns only safe camelCase fields', async () => {
    auditListDependencies.listObservabilityDestinationAuditEvents.mockResolvedValue({
      data: [{
        action: 'enabled',
        actor_user_id: 'actor-1',
        destination_id: 'destination-1',
        occurred_at: '2026-09-24T15:00:00.000Z',
        config: {signing_secret: 'private'},
        raw_error: 'https://secret.example',
      }],
      has_more: true,
      limit: 25,
      offset: 10,
      total_count: 40,
    })

    const result = await listWorkspaceDestinationAuditEventsWithDependencies(
      auditListInput,
      auditListDependencies,
    )

    expect(auditListDependencies.requireWorkspaceAdminForUser).toHaveBeenCalledWith(
      'user-1',
      'workspace-1',
    )
    expect(
      auditListDependencies.listObservabilityDestinationAuditEvents,
    ).toHaveBeenCalledWith(auditListInput)
    expect(result).toEqual({
      data: [{
        action: 'enabled',
        actorUserId: 'actor-1',
        destinationId: 'destination-1',
        occurredAt: '2026-09-24T15:00:00.000Z',
      }],
      hasMore: true,
      limit: 25,
      offset: 10,
      totalCount: 40,
    })
    expect(JSON.stringify(result)).not.toMatch(
      /signing_secret|private|raw_error|secret\.example|config/,
    )
  })

  it('replaces underlying list failures with a fixed safe response', async () => {
    auditListDependencies.listObservabilityDestinationAuditEvents.mockRejectedValue(
      new Error('database error config secret=https://secret.example'),
    )

    let caught: unknown
    try {
      await listWorkspaceDestinationAuditEventsWithDependencies(
        auditListInput,
        auditListDependencies,
      )
    } catch (error) {
      caught = error
    }

    expect(caught).toMatchObject({status: 500})
    expect(await (caught as Response).text()).toBe(
      'Destination audit history unavailable',
    )
  })
})

const mutationDependencies = {
  deleteOpenRouterObservabilityDestinationForUser: vi.fn(),
  getOpenRouterObservabilityDestinationForUser: vi.fn(),
  readCurrentSession: vi.fn(),
  recordObservabilityDestinationAuditEventForUser: vi.fn(),
  requireWorkspaceAdminForUser: vi.fn(),
  updateOpenRouterObservabilityDestinationForUser: vi.fn(),
}

const mutationInput = {
  destinationId: 'destination-1',
  workspaceId: 'workspace-1',
}

beforeEach(() => {
  mutationDependencies.readCurrentSession.mockResolvedValue({
    user: {id: 'user-1'},
  })
  mutationDependencies.requireWorkspaceAdminForUser.mockResolvedValue({
    role: 'admin',
    workspaceId: 'workspace-1',
  })
  mutationDependencies.getOpenRouterObservabilityDestinationForUser.mockResolvedValue({
    data: {workspace_id: 'workspace-1'},
  })
  mutationDependencies.updateOpenRouterObservabilityDestinationForUser.mockResolvedValue({
    data: {enabled: false},
  })
  mutationDependencies.deleteOpenRouterObservabilityDestinationForUser.mockResolvedValue({
    deleted: true,
  })
  mutationDependencies.recordObservabilityDestinationAuditEventForUser.mockResolvedValue(
    undefined,
  )
})

describe('workspace destination mutations', () => {
  it('returns 401 before authorization or destination access when signed out', async () => {
    mutationDependencies.readCurrentSession.mockResolvedValue(null)

    await expectResponseStatus(
      setWorkspaceDestinationEnabledWithDependencies(
        {...mutationInput, enabled: false},
        mutationDependencies,
      ),
      401,
    )
    expect(mutationDependencies.requireWorkspaceAdminForUser).not.toHaveBeenCalled()
    expect(
      mutationDependencies.getOpenRouterObservabilityDestinationForUser,
    ).not.toHaveBeenCalled()
  })

  it('returns 403 for a non-admin without looking up or mutating the destination', async () => {
    mutationDependencies.requireWorkspaceAdminForUser.mockResolvedValue({
      error: 'forbidden',
    })

    await expectResponseStatus(
      deleteWorkspaceDestinationWithDependencies(
        mutationInput,
        mutationDependencies,
      ),
      403,
    )
    expect(
      mutationDependencies.getOpenRouterObservabilityDestinationForUser,
    ).not.toHaveBeenCalled()
    expect(
      mutationDependencies.deleteOpenRouterObservabilityDestinationForUser,
    ).not.toHaveBeenCalled()
  })

  it('returns 404 when the destination belongs to another workspace', async () => {
    mutationDependencies.getOpenRouterObservabilityDestinationForUser.mockResolvedValue({
      data: {workspace_id: 'workspace-2'},
    })

    await expectResponseStatus(
      setWorkspaceDestinationEnabledWithDependencies(
        {...mutationInput, enabled: true},
        mutationDependencies,
      ),
      404,
    )
    expect(
      mutationDependencies.updateOpenRouterObservabilityDestinationForUser,
    ).not.toHaveBeenCalled()
  })

  it('updates only enabled and returns a minimal safe result', async () => {
    const result = await setWorkspaceDestinationEnabledWithDependencies(
      {...mutationInput, enabled: false},
      mutationDependencies,
    )

    expect(
      mutationDependencies.updateOpenRouterObservabilityDestinationForUser,
    ).toHaveBeenCalledWith('user-1', 'destination-1', {enabled: false})
    expect(
      mutationDependencies.recordObservabilityDestinationAuditEventForUser,
    ).toHaveBeenCalledWith('user-1', {
      action: 'disabled',
      destinationId: 'destination-1',
      workspaceId: 'workspace-1',
    })
    expect(result).toEqual({enabled: false, id: 'destination-1'})
  })

  it('records the authoritative enabled action after a successful update', async () => {
    mutationDependencies.updateOpenRouterObservabilityDestinationForUser.mockResolvedValue({
      data: {enabled: true},
    })

    await setWorkspaceDestinationEnabledWithDependencies(
      {...mutationInput, enabled: true},
      mutationDependencies,
    )

    expect(
      mutationDependencies.recordObservabilityDestinationAuditEventForUser,
    ).toHaveBeenCalledWith('user-1', {
      action: 'enabled',
      destinationId: 'destination-1',
      workspaceId: 'workspace-1',
    })
  })

  it('uses the existing soft-delete service and returns a minimal safe result', async () => {
    const result = await deleteWorkspaceDestinationWithDependencies(
      mutationInput,
      mutationDependencies,
    )

    expect(
      mutationDependencies.deleteOpenRouterObservabilityDestinationForUser,
    ).toHaveBeenCalledWith('user-1', 'destination-1')
    expect(
      mutationDependencies.recordObservabilityDestinationAuditEventForUser,
    ).toHaveBeenCalledWith('user-1', {
      action: 'deleted',
      destinationId: 'destination-1',
      workspaceId: 'workspace-1',
    })
    expect(result).toEqual({deleted: true, id: 'destination-1'})
  })

  it('fails open with fixed mutation results when post-change audit recording fails', async () => {
    mutationDependencies.recordObservabilityDestinationAuditEventForUser.mockRejectedValue(
      new Error('raw audit error with secret=https://secret.example'),
    )

    await expect(
      setWorkspaceDestinationEnabledWithDependencies(
        {...mutationInput, enabled: false},
        mutationDependencies,
      ),
    ).resolves.toEqual({enabled: false, id: 'destination-1'})
    await expect(
      deleteWorkspaceDestinationWithDependencies(
        mutationInput,
        mutationDependencies,
      ),
    ).resolves.toEqual({deleted: true, id: 'destination-1'})
  })

  it('replaces underlying mutation errors with fixed safe responses', async () => {
    mutationDependencies.updateOpenRouterObservabilityDestinationForUser.mockRejectedValue(
      new Error('https://secret.example token=private'),
    )

    let caught: unknown
    try {
      await setWorkspaceDestinationEnabledWithDependencies(
        {...mutationInput, enabled: true},
        mutationDependencies,
      )
    } catch (error) {
      caught = error
    }

    expect(caught).toMatchObject({status: 500})
    expect(await (caught as Response).text()).toBe('Destination update failed')

    mutationDependencies.updateOpenRouterObservabilityDestinationForUser.mockResolvedValue({
      data: {enabled: true},
    })
    mutationDependencies.deleteOpenRouterObservabilityDestinationForUser.mockRejectedValue(
      new Error('config={secret:private}'),
    )

    caught = undefined
    try {
      await deleteWorkspaceDestinationWithDependencies(
        mutationInput,
        mutationDependencies,
      )
    } catch (error) {
      caught = error
    }

    expect(caught).toMatchObject({status: 500})
    expect(await (caught as Response).text()).toBe('Destination deletion failed')
  })
})

const webhookDependencies = {
  createOpenRouterObservabilityDestinationForUser: vi.fn(),
  readCurrentSession: vi.fn(),
  recordObservabilityDestinationAuditEventForUser: vi.fn(),
  requireWorkspaceAdminForUser: vi.fn(),
}

beforeEach(() => {
  webhookDependencies.readCurrentSession.mockResolvedValue({
    user: {id: 'user-1'},
  })
  webhookDependencies.requireWorkspaceAdminForUser.mockResolvedValue({
    role: 'admin',
    workspaceId: 'workspace-1',
  })
  webhookDependencies.createOpenRouterObservabilityDestinationForUser.mockResolvedValue({
    data: {id: 'destination-1'},
  })
  webhookDependencies.recordObservabilityDestinationAuditEventForUser.mockResolvedValue(
    undefined,
  )
})

describe('saveWorkspaceWebhook', () => {
  it('creates a webhook without a signing secret when omitted or blank', async () => {
    for (const signingSecret of [undefined, '   ']) {
      const data = validateSaveWorkspaceWebhookInput({
        name: '  Audit webhook  ',
        signingSecret,
        url: 'https://hooks.example.test/events',
        workspaceId: 'workspace-1',
      })

      await expect(
        saveWorkspaceWebhookWithDependencies(data, webhookDependencies),
      ).resolves.toEqual({saved: true})
      expect(
        webhookDependencies.createOpenRouterObservabilityDestinationForUser,
      ).toHaveBeenLastCalledWith('user-1', {
        config: {url: 'https://hooks.example.test/events'},
        enabled: true,
        name: 'Audit webhook',
        privacy_mode: true,
        type: 'webhook',
        workspace_id: 'workspace-1',
      })
    }
  })

  it('trims and forwards a valid signing secret only inside config', async () => {
    const signingSecret = 's'.repeat(32)
    const data = validateSaveWorkspaceWebhookInput({
      name: 'Audit webhook',
      signingSecret: `  ${signingSecret}  `,
      url: 'https://hooks.example.test/events',
      workspaceId: 'workspace-1',
    })

    const result = await saveWorkspaceWebhookWithDependencies(
      data,
      webhookDependencies,
    )

    expect(result).toEqual({saved: true})
    expect(
      webhookDependencies.createOpenRouterObservabilityDestinationForUser,
    ).toHaveBeenCalledWith('user-1', expect.objectContaining({
      config: {
        signing_secret: signingSecret,
        url: 'https://hooks.example.test/events',
      },
    }))
    expect(JSON.stringify(result)).not.toContain(signingSecret)
    expect(
      webhookDependencies.recordObservabilityDestinationAuditEventForUser,
    ).toHaveBeenCalledWith('user-1', {
      action: 'created',
      destinationId: 'destination-1',
      workspaceId: 'workspace-1',
    })
  })

  it('fails open with a fixed result when post-create audit recording fails', async () => {
    webhookDependencies.recordObservabilityDestinationAuditEventForUser.mockRejectedValue(
      new Error('raw audit error with config and secret'),
    )

    await expect(
      saveWorkspaceWebhookWithDependencies(
        validateSaveWorkspaceWebhookInput({
          name: 'Audit webhook',
          url: 'https://hooks.example.test/events',
          workspaceId: 'workspace-1',
        }),
        webhookDependencies,
      ),
    ).resolves.toEqual({saved: true})
  })

  it.each([
    'short',
    '****',
    'changeme-this-secret-is-long-enough-to-pass',
    'replace-me-with-a-real-secret-that-is-long-enough',
    'placeholder-secret-that-is-definitely-long-enough',
    'example-secret-that-is-definitely-long-enough',
    'your-secret-that-is-definitely-long-enough-now',
  ])('rejects invalid signing secret %j', (signingSecret) => {
    expect(() => validateSaveWorkspaceWebhookInput({
      name: 'Audit webhook',
      signingSecret,
      url: 'https://hooks.example.test/events',
      workspaceId: 'workspace-1',
    })).toThrow(
      'Signing secret must be a non-placeholder string between 32 and 512 characters.',
    )
    expect(
      webhookDependencies.createOpenRouterObservabilityDestinationForUser,
    ).not.toHaveBeenCalled()
  })

  it('preserves the existing session and workspace-admin authorization flow', async () => {
    webhookDependencies.readCurrentSession.mockResolvedValue(null)
    await expectResponseStatus(
      saveWorkspaceWebhookWithDependencies(
        validateSaveWorkspaceWebhookInput({
          name: 'Audit webhook',
          url: 'https://hooks.example.test/events',
          workspaceId: 'workspace-1',
        }),
        webhookDependencies,
      ),
      401,
    )
    expect(webhookDependencies.requireWorkspaceAdminForUser).not.toHaveBeenCalled()

    webhookDependencies.readCurrentSession.mockResolvedValue({user: {id: 'user-1'}})
    webhookDependencies.requireWorkspaceAdminForUser.mockResolvedValue({
      error: 'forbidden',
    })
    await expectResponseStatus(
      saveWorkspaceWebhookWithDependencies(
        validateSaveWorkspaceWebhookInput({
          name: 'Audit webhook',
          url: 'https://hooks.example.test/events',
          workspaceId: 'workspace-1',
        }),
        webhookDependencies,
      ),
      403,
    )
    expect(
      webhookDependencies.createOpenRouterObservabilityDestinationForUser,
    ).not.toHaveBeenCalled()
  })

  it('replaces returned validation errors and thrown failures with a fixed safe error', async () => {
    const signingSecret = 'z'.repeat(32)
    const data = validateSaveWorkspaceWebhookInput({
      name: 'Audit webhook',
      signingSecret,
      url: 'https://hooks.example.test/private',
      workspaceId: 'workspace-1',
    })

    for (const failure of [
      {error: `config url=https://hooks.example.test/private secret=${signingSecret}`},
      new Error(`database failed for ${signingSecret}`),
    ]) {
      if (failure instanceof Error) {
        webhookDependencies.createOpenRouterObservabilityDestinationForUser.mockRejectedValueOnce(
          failure,
        )
      } else {
        webhookDependencies.createOpenRouterObservabilityDestinationForUser.mockResolvedValueOnce(
          failure,
        )
      }

      let caught: unknown
      try {
        await saveWorkspaceWebhookWithDependencies(data, webhookDependencies)
      } catch (error) {
        caught = error
      }

      expect(caught).toMatchObject({status: 500})
      const body = await (caught as Response).text()
      expect(body).toBe('Webhook destination creation failed')
      expect(body).not.toMatch(/hooks\.example\.test|config|secret|database/i)
      expect(body).not.toContain(signingSecret)
    }
  })
})

const otlpDependencies = {
  createOpenRouterObservabilityDestinationForUser: vi.fn(),
  readCurrentSession: vi.fn(),
  recordObservabilityDestinationAuditEventForUser: vi.fn(),
  requireWorkspaceAdminForUser: vi.fn(),
}

beforeEach(() => {
  otlpDependencies.readCurrentSession.mockResolvedValue({user: {id: 'user-1'}})
  otlpDependencies.requireWorkspaceAdminForUser.mockResolvedValue({
    role: 'admin',
    workspaceId: 'workspace-1',
  })
  otlpDependencies.createOpenRouterObservabilityDestinationForUser.mockResolvedValue({
    data: {id: 'destination-1'},
  })
  otlpDependencies.recordObservabilityDestinationAuditEventForUser.mockResolvedValue(
    undefined,
  )
})

describe('saveWorkspaceOtlpHttp', () => {
  it('creates a private OTLP logs destination with an optional Authorization header', async () => {
    for (const authorization of [undefined, '   ', '  Bearer private-token  ']) {
      const data = validateSaveWorkspaceOtlpHttpInput({
        authorization,
        endpoint: 'https://collector.example.com/v1/logs',
        name: '  Primary collector  ',
        workspaceId: '  workspace-1  ',
      })

      const result = await saveWorkspaceOtlpHttpWithDependencies(
        data,
        otlpDependencies,
      )

      expect(result).toEqual({saved: true})
      expect(
        otlpDependencies.createOpenRouterObservabilityDestinationForUser,
      ).toHaveBeenLastCalledWith('user-1', {
        config: {
          endpoint: 'https://collector.example.com/v1/logs',
          headers: authorization?.trim()
            ? {Authorization: authorization.trim()}
            : {},
        },
        enabled: true,
        name: 'Primary collector',
        privacy_mode: true,
        type: 'otel-collector',
        workspace_id: 'workspace-1',
      })
      expect(JSON.stringify(result)).not.toContain('private-token')
    }
  })

  it.each([
    'http://collector.example.com/v1/logs',
    'https://user:pass@collector.example.com/v1/logs',
    'https://collector.example.com:8443/v1/logs',
    'https://collector.example.com/v1/logs?token=private',
    'https://collector.example.com/v1/logs#private',
    'https://localhost/v1/logs',
    'https://127.0.0.1/v1/logs',
    'https://10.0.0.1/v1/logs',
    'https://198.51.100.1/v1/logs',
    'https://[2001::1]/v1/logs',
    'https://collector.internal/v1/logs',
    'https://collector.example.com/v1/traces',
  ])('rejects unsafe OTLP endpoint %j', (endpoint) => {
    expect(() => validateSaveWorkspaceOtlpHttpInput({
      endpoint,
      name: 'Collector',
      workspaceId: 'workspace-1',
    })).toThrow('Use a public HTTPS OTLP logs endpoint.')
  })

  it('rejects unsafe Authorization values without reflecting them', () => {
    const authorization = `Bearer private\r\nX-Leak: yes`
    expect(() => validateSaveWorkspaceOtlpHttpInput({
      authorization,
      endpoint: 'https://collector.example.com/v1/logs',
      name: 'Collector',
      workspaceId: 'workspace-1',
    })).toThrow('Authorization value is invalid.')
  })

  it('enforces session and workspace administration before creating', async () => {
    const data = validateSaveWorkspaceOtlpHttpInput({
      endpoint: 'https://collector.example.com/v1/logs',
      name: 'Collector',
      workspaceId: 'workspace-1',
    })
    otlpDependencies.readCurrentSession.mockResolvedValue(null)
    await expectResponseStatus(
      saveWorkspaceOtlpHttpWithDependencies(data, otlpDependencies),
      401,
    )
    expect(otlpDependencies.requireWorkspaceAdminForUser).not.toHaveBeenCalled()

    otlpDependencies.readCurrentSession.mockResolvedValue({user: {id: 'user-1'}})
    otlpDependencies.requireWorkspaceAdminForUser.mockResolvedValue({
      error: 'forbidden',
    })
    await expectResponseStatus(
      saveWorkspaceOtlpHttpWithDependencies(data, otlpDependencies),
      403,
    )
    expect(
      otlpDependencies.createOpenRouterObservabilityDestinationForUser,
    ).not.toHaveBeenCalled()
  })

  it('records the minimal created audit event and fails open when audit recording fails', async () => {
    const data = validateSaveWorkspaceOtlpHttpInput({
      authorization: 'Bearer private-token',
      endpoint: 'https://collector.example.com/v1/logs',
      name: 'Collector',
      workspaceId: 'workspace-1',
    })
    otlpDependencies.recordObservabilityDestinationAuditEventForUser.mockRejectedValue(
      new Error('audit failure with private-token'),
    )

    await expect(
      saveWorkspaceOtlpHttpWithDependencies(data, otlpDependencies),
    ).resolves.toEqual({saved: true})
    expect(
      otlpDependencies.recordObservabilityDestinationAuditEventForUser,
    ).toHaveBeenCalledWith('user-1', {
      action: 'created',
      destinationId: 'destination-1',
      workspaceId: 'workspace-1',
    })
  })

  it('replaces storage failures with a fixed non-reflective error', async () => {
    const authorization = 'Bearer never-return-this-token'
    const data = validateSaveWorkspaceOtlpHttpInput({
      authorization,
      endpoint: 'https://collector.example.com/v1/logs',
      name: 'Collector',
      workspaceId: 'workspace-1',
    })
    otlpDependencies.createOpenRouterObservabilityDestinationForUser.mockRejectedValue(
      new Error(`storage failed with ${authorization}`),
    )

    let caught: unknown
    try {
      await saveWorkspaceOtlpHttpWithDependencies(data, otlpDependencies)
    } catch (error) {
      caught = error
    }

    expect(caught).toMatchObject({status: 500})
    const body = await (caught as Response).text()
    expect(body).toBe('OTLP destination creation failed')
    expect(body).not.toContain(authorization)
  })
})

describe('saveWorkspaceDatadogHttp', () => {
  const valid = {
    apiKey: '0123456789abcdef0123456789abcdef',
    endpoint: 'https://http-intake.logs.datadoghq.com/api/v2/logs',
    name: 'Datadog production',
    workspaceId: 'workspace-1',
  }

  it('validates a supported intake endpoint and exact API key', () => {
    expect(validateSaveWorkspaceDatadogHttpInput(valid)).toEqual(valid)
    expect(() =>
      validateSaveWorkspaceDatadogHttpInput({
        ...valid,
        endpoint: 'https://http-intake.logs.datadoghq.com.evil.example/api/v2/logs',
      }),
    ).toThrow('Use a supported Datadog HTTPS logs endpoint.')
    expect(() =>
      validateSaveWorkspaceDatadogHttpInput({...valid, apiKey: 'placeholder-api-key'}),
    ).toThrow('Datadog API key is invalid.')
  })

  it('creates a private Datadog destination without returning its key', async () => {
    const result = await saveWorkspaceDatadogHttpWithDependencies(
      valid,
      otlpDependencies,
    )
    expect(result).toEqual({saved: true})
    expect(
      otlpDependencies.createOpenRouterObservabilityDestinationForUser,
    ).toHaveBeenCalledWith('user-1', {
      config: {
        endpoint: valid.endpoint,
        headers: {'DD-API-KEY': valid.apiKey},
      },
      enabled: true,
      name: valid.name,
      privacy_mode: true,
      type: 'datadog',
      workspace_id: 'workspace-1',
    })
    expect(JSON.stringify(result)).not.toContain(valid.apiKey)
  })
})

describe('saveWorkspaceNewRelicHttp', () => {
  const apiKey = 'NRAK-0123456789abcdef'
  const valid = {
    apiKey,
    endpoint: 'https://log-api.newrelic.com/log/v1',
    name: 'New Relic production',
    workspaceId: 'workspace-1',
  }

  it.each([
    'https://log-api.newrelic.com/log/v1',
    'https://log-api.eu.newrelic.com:443/log/v1',
  ])('accepts official New Relic endpoint %j', (endpoint) => {
    expect(
      validateSaveWorkspaceNewRelicHttpInput({
        ...valid,
        apiKey: `  ${apiKey}  `,
        endpoint,
        name: '  New Relic production  ',
        workspaceId: '  workspace-1  ',
      }),
    ).toEqual({
      ...valid,
      endpoint: endpoint.replace(':443/', '/'),
    })
  })

  it.each([
    'http://log-api.newrelic.com/log/v1',
    'https://log-api.newrelic.com:8443/log/v1',
    'https://user:pass@log-api.newrelic.com/log/v1',
    'https://log-api.newrelic.com/log/v1?Api-Key=secret',
    'https://log-api.newrelic.com/log/v1#secret',
    'https://log-api.newrelic.com/log/v1/',
    'https://log-api.newrelic.com.evil.example/log/v1',
  ])('rejects unsupported New Relic endpoint %j', (endpoint) => {
    expect(() =>
      validateSaveWorkspaceNewRelicHttpInput({...valid, endpoint}),
    ).toThrow('Use a supported New Relic HTTPS logs endpoint.')
  })

  it.each([
    'short',
    'placeholder-api-key',
    'NRAK-example-secret',
    `NRAK-valid\nheader`,
    'NRAK-valid key with spaces',
    'x'.repeat(513),
  ])('rejects invalid New Relic API key without reflecting it', (invalidApiKey) => {
    expect(() =>
      validateSaveWorkspaceNewRelicHttpInput({
        ...valid,
        apiKey: invalidApiKey,
      }),
    ).toThrow('New Relic API key is invalid.')
  })

  it('enforces session and workspace administration before creating', async () => {
    otlpDependencies.readCurrentSession.mockResolvedValue(null)
    await expectResponseStatus(
      saveWorkspaceNewRelicHttpWithDependencies(valid, otlpDependencies),
      401,
    )
    expect(otlpDependencies.requireWorkspaceAdminForUser).not.toHaveBeenCalled()

    otlpDependencies.readCurrentSession.mockResolvedValue({user: {id: 'user-1'}})
    otlpDependencies.requireWorkspaceAdminForUser.mockResolvedValue({
      error: 'forbidden',
    })
    await expectResponseStatus(
      saveWorkspaceNewRelicHttpWithDependencies(valid, otlpDependencies),
      403,
    )
    expect(
      otlpDependencies.createOpenRouterObservabilityDestinationForUser,
    ).not.toHaveBeenCalled()
  })

  it('creates a private destination and records a minimal audit event', async () => {
    const result = await saveWorkspaceNewRelicHttpWithDependencies(
      valid,
      otlpDependencies,
    )

    expect(result).toEqual({saved: true})
    expect(
      otlpDependencies.createOpenRouterObservabilityDestinationForUser,
    ).toHaveBeenCalledWith('user-1', {
      config: {
        endpoint: valid.endpoint,
        headers: {'Api-Key': apiKey},
      },
      enabled: true,
      name: valid.name,
      privacy_mode: true,
      type: 'newrelic',
      workspace_id: 'workspace-1',
    })
    expect(
      otlpDependencies.recordObservabilityDestinationAuditEventForUser,
    ).toHaveBeenCalledWith('user-1', {
      action: 'created',
      destinationId: 'destination-1',
      workspaceId: 'workspace-1',
    })
    expect(JSON.stringify(result)).not.toContain(apiKey)
  })

  it('fails open when audit recording fails', async () => {
    otlpDependencies.recordObservabilityDestinationAuditEventForUser.mockRejectedValue(
      new Error(`audit failed with ${apiKey}`),
    )

    await expect(
      saveWorkspaceNewRelicHttpWithDependencies(valid, otlpDependencies),
    ).resolves.toEqual({saved: true})
  })

  it.each(['returned', 'thrown'])('uses a fixed secret-free %s failure', async (kind) => {
    if (kind === 'returned') {
      otlpDependencies.createOpenRouterObservabilityDestinationForUser.mockResolvedValue(
        {error: `storage rejected ${apiKey}`},
      )
    } else {
      otlpDependencies.createOpenRouterObservabilityDestinationForUser.mockRejectedValue(
        new Error(`storage threw ${apiKey}`),
      )
    }

    let caught: unknown
    try {
      await saveWorkspaceNewRelicHttpWithDependencies(valid, otlpDependencies)
    } catch (error) {
      caught = error
    }

    expect(caught).toMatchObject({status: 500})
    const body = await (caught as Response).text()
    expect(body).toBe('New Relic destination creation failed')
    expect(body).not.toContain(apiKey)
    expect(body).not.toMatch(/storage|rejected|threw/i)
  })
})

describe('saveWorkspaceGrafanaHttp', () => {
  const authorization = 'Basic MTIzNDU2OmdyYWZhbmEtc2VjcmV0LXRva2Vu'
  const valid = {
    authorization,
    endpoint:
      'https://otlp-gateway-prod-us-central-0.grafana.net/otlp/v1/logs',
    name: 'Grafana production',
    workspaceId: 'workspace-1',
  }

  it('normalizes and creates a private Grafana Cloud destination', async () => {
    const data = validateSaveWorkspaceGrafanaHttpInput({
      ...valid,
      authorization: `  ${authorization}  `,
      endpoint:
        'https://otlp-gateway-prod-us-central-0.grafana.net:443/otlp/v1/logs',
      name: '  Grafana production  ',
      workspaceId: '  workspace-1  ',
    })

    await expect(
      saveWorkspaceGrafanaHttpWithDependencies(data, otlpDependencies),
    ).resolves.toEqual({saved: true})
    expect(
      otlpDependencies.createOpenRouterObservabilityDestinationForUser,
    ).toHaveBeenLastCalledWith('user-1', {
      config: {
        endpoint:
          'https://otlp-gateway-prod-us-central-0.grafana.net/otlp/v1/logs',
        headers: {Authorization: authorization},
      },
      enabled: true,
      name: 'Grafana production',
      privacy_mode: true,
      type: 'grafana',
      workspace_id: 'workspace-1',
    })
  })

  it.each([
    'http://otlp-gateway-prod-us-central-0.grafana.net/otlp/v1/logs',
    'https://otlp-gateway-prod-us-central-0.grafana.net:8443/otlp/v1/logs',
    'https://user:pass@otlp-gateway-prod-us-central-0.grafana.net/otlp/v1/logs',
    'https://otlp-gateway-prod-us-central-0.grafana.net/otlp/v1/logs?token=secret',
    'https://otlp-gateway-prod-us-central-0.grafana.net/otlp/v1/logs#secret',
    'https://otlp-gateway-prod-us-central-0.grafana.net/otlp/v1/logs/',
    'https://grafana.net/otlp/v1/logs',
    'https://otlp-gateway-prod-.grafana.net/otlp/v1/logs',
    'https://otlp-gateway-prod-us-central-0.grafana.net.evil.test/otlp/v1/logs',
  ])('rejects unsupported Grafana endpoint %j', (endpoint) => {
    expect(() =>
      validateSaveWorkspaceGrafanaHttpInput({...valid, endpoint}),
    ).toThrow('Use a supported Grafana Cloud OTLP logs endpoint.')
  })

  it.each([
    '',
    'Bearer abcdefghijklmnop',
    'Basic short',
    'Basic abcdefghijklmnop!',
    'Basic change-me-placeholder',
    'Basic dXNlcm5hbWU=',
    'Basic OnRva2VuMTIzNDU2',
    'Basic dXNlcjEyMzQ1Og==',
    `Basic ${'A'.repeat(2043)}`,
    `Basic ${'A'.repeat(16)}\n`,
  ])('rejects unsafe Grafana Authorization %j without reflecting it', (value) => {
    expect(() =>
      validateSaveWorkspaceGrafanaHttpInput({
        ...valid,
        authorization: value,
      }),
    ).toThrow('Grafana Cloud Authorization value is invalid.')
  })

  it('enforces session and admin access before create', async () => {
    const data = validateSaveWorkspaceGrafanaHttpInput(valid)
    otlpDependencies.readCurrentSession.mockResolvedValueOnce(null)
    await expectResponseStatus(
      saveWorkspaceGrafanaHttpWithDependencies(data, otlpDependencies),
      401,
    )
    expect(otlpDependencies.requireWorkspaceAdminForUser).not.toHaveBeenCalled()

    otlpDependencies.requireWorkspaceAdminForUser.mockResolvedValueOnce({
      error: 'forbidden',
    })
    await expectResponseStatus(
      saveWorkspaceGrafanaHttpWithDependencies(data, otlpDependencies),
      403,
    )
    expect(
      otlpDependencies.createOpenRouterObservabilityDestinationForUser,
    ).not.toHaveBeenCalled()
  })

  it('records only the minimal created audit event and tolerates audit failure', async () => {
    const data = validateSaveWorkspaceGrafanaHttpInput(valid)
    otlpDependencies.recordObservabilityDestinationAuditEventForUser.mockRejectedValueOnce(
      new Error(`audit failed for ${authorization}`),
    )

    await expect(
      saveWorkspaceGrafanaHttpWithDependencies(data, otlpDependencies),
    ).resolves.toEqual({saved: true})
    expect(
      otlpDependencies.recordObservabilityDestinationAuditEventForUser,
    ).toHaveBeenCalledWith('user-1', {
      action: 'created',
      destinationId: 'destination-1',
      workspaceId: 'workspace-1',
    })
  })

  it('returns a fixed failure without leaking endpoint, Authorization, or raw errors', async () => {
    const data = validateSaveWorkspaceGrafanaHttpInput(valid)
    otlpDependencies.createOpenRouterObservabilityDestinationForUser.mockRejectedValueOnce(
      new Error(`rejected ${authorization} at ${valid.endpoint}`),
    )

    let caught: unknown
    try {
      await saveWorkspaceGrafanaHttpWithDependencies(data, otlpDependencies)
    } catch (error) {
      caught = error
    }
    expect(caught).toMatchObject({status: 500})
    const body = await (caught as Response).text()
    expect(body).toBe('Grafana Cloud destination creation failed')
    expect(body).not.toContain(authorization)
    expect(body).not.toContain(valid.endpoint)
  })
})

describe('saveWorkspacePostHogHttp', () => {
  const projectKey = 'phc_0123456789abcdef01234567'
  const valid = {
    endpoint: 'https://us.i.posthog.com/batch/',
    name: 'PostHog production',
    projectKey,
    workspaceId: 'workspace-1',
  }

  it.each([
    'https://us.i.posthog.com/batch/',
    'https://eu.i.posthog.com:443/batch/',
  ])('accepts official PostHog Cloud endpoint %j', (endpoint) => {
    expect(
      validateSaveWorkspacePostHogHttpInput({
        ...valid,
        endpoint,
        name: '  PostHog production  ',
        workspaceId: '  workspace-1  ',
      }),
    ).toEqual({...valid, endpoint: endpoint.replace(':443/', '/')})
  })

  it.each([
    'http://us.i.posthog.com/batch/',
    'https://us.i.posthog.com:8443/batch/',
    'https://user:pass@us.i.posthog.com/batch/',
    'https://us.i.posthog.com/batch/?token=secret',
    'https://us.i.posthog.com/batch/#secret',
    'https://us.i.posthog.com/batch',
    'https://us.i.posthog.com/batch/v1',
    'https://posthog.com/batch/',
    'https://us.i.posthog.com.evil.test/batch/',
  ])('rejects unsupported PostHog endpoint %j', (endpoint) => {
    expect(() =>
      validateSaveWorkspacePostHogHttpInput({...valid, endpoint}),
    ).toThrow('Use a supported PostHog Cloud batch endpoint.')
  })

  it.each([
    '',
    'phc_short',
    'other_0123456789abcdef01234567',
    'phc_placeholder-project-key',
    'phc_0123456789abcde f01234567',
    'phc_0123456789abcdef!01234567',
    'phc_0123456789abcde\nf01234567',
    `phc_${'a'.repeat(253)}`,
  ])('rejects invalid project key without reflecting it', (invalidProjectKey) => {
    expect(() =>
      validateSaveWorkspacePostHogHttpInput({
        ...valid,
        projectKey: invalidProjectKey,
      }),
    ).toThrow('PostHog Cloud project key is invalid.')
  })

  it('rejects unknown configuration fields', () => {
    expect(() =>
      validateSaveWorkspacePostHogHttpInput({
        ...valid,
        headers: {Authorization: projectKey},
      } as never),
    ).toThrow('Invalid PostHog Cloud configuration.')
  })

  it('enforces session and workspace administration before creating', async () => {
    otlpDependencies.readCurrentSession.mockResolvedValueOnce(null)
    await expectResponseStatus(
      saveWorkspacePostHogHttpWithDependencies(valid, otlpDependencies),
      401,
    )
    expect(otlpDependencies.requireWorkspaceAdminForUser).not.toHaveBeenCalled()

    otlpDependencies.requireWorkspaceAdminForUser.mockResolvedValueOnce({
      error: 'forbidden',
    })
    await expectResponseStatus(
      saveWorkspacePostHogHttpWithDependencies(valid, otlpDependencies),
      403,
    )
    expect(
      otlpDependencies.createOpenRouterObservabilityDestinationForUser,
    ).not.toHaveBeenCalled()
  })

  it('creates a private destination and records only a minimal audit event', async () => {
    await expect(
      saveWorkspacePostHogHttpWithDependencies(valid, otlpDependencies),
    ).resolves.toEqual({saved: true})
    expect(
      otlpDependencies.createOpenRouterObservabilityDestinationForUser,
    ).toHaveBeenCalledWith('user-1', {
      config: {endpoint: valid.endpoint, projectKey},
      enabled: true,
      name: valid.name,
      privacy_mode: true,
      type: 'posthog',
      workspace_id: 'workspace-1',
    })
    expect(
      otlpDependencies.recordObservabilityDestinationAuditEventForUser,
    ).toHaveBeenCalledWith('user-1', {
      action: 'created',
      destinationId: 'destination-1',
      workspaceId: 'workspace-1',
    })
  })

  it('tolerates audit failure and returns no configuration', async () => {
    otlpDependencies.recordObservabilityDestinationAuditEventForUser.mockRejectedValueOnce(
      new Error(`audit failed for ${projectKey}`),
    )
    const result = await saveWorkspacePostHogHttpWithDependencies(
      valid,
      otlpDependencies,
    )
    expect(result).toEqual({saved: true})
    expect(JSON.stringify(result)).not.toContain(projectKey)
    expect(JSON.stringify(result)).not.toContain(valid.endpoint)
  })

  it.each(['returned', 'thrown'])('uses a fixed secret-free %s failure', async (kind) => {
    if (kind === 'returned') {
      otlpDependencies.createOpenRouterObservabilityDestinationForUser.mockResolvedValueOnce({
        error: `storage rejected ${projectKey} at ${valid.endpoint}`,
      })
    } else {
      otlpDependencies.createOpenRouterObservabilityDestinationForUser.mockRejectedValueOnce(
        new Error(`storage threw ${projectKey} at ${valid.endpoint}`),
      )
    }

    let caught: unknown
    try {
      await saveWorkspacePostHogHttpWithDependencies(valid, otlpDependencies)
    } catch (error) {
      caught = error
    }
    expect(caught).toMatchObject({status: 500})
    const body = await (caught as Response).text()
    expect(body).toBe('PostHog Cloud destination creation failed')
    expect(body).not.toContain(projectKey)
    expect(body).not.toContain(valid.endpoint)
  })
})

import { createServerFn } from '@tanstack/react-start'

export const listWorkspaceDestinations = createServerFn({method:'GET'})
  .validator((input:{workspaceId:string})=>input)
  .handler(async({data})=>{
    const {readCurrentSession}=await import('#/lib/session.server')
    const session=await readCurrentSession()
    if(!session)throw new Response('Unauthorized',{status:401})
    const {getOpenRouterWorkspaceForUser}=await import('#/lib/workspaces.server')
    if(!await getOpenRouterWorkspaceForUser(session.user.id,data.workspaceId))throw new Response('Not found',{status:404})
    const {listOpenRouterObservabilityDestinationsForUser}=await import('#/lib/observability-destinations.server')
    const result = await listOpenRouterObservabilityDestinationsForUser(session.user.id,{workspaceId:data.workspaceId})
    return {
      data: result.data.map(({
        enabled,
        id,
        last_delivery_at,
        last_delivery_error_code,
        last_delivery_status,
        name,
        type,
      }) => ({
        enabled,
        id,
        lastDeliveryAt: last_delivery_at,
        lastDeliveryErrorCode: last_delivery_error_code,
        lastDeliveryStatus: last_delivery_status,
        name,
        type,
      })),
    }
  })

type ListWorkspaceDestinationDeliveriesInput = {
  destinationId: string
  limit?: number
  offset?: number
  workspaceId: string
}

type WorkspaceDestinationDeliveryDependencies = {
  getOpenRouterWorkspaceForUser: (
    userId: string,
    workspaceId: string,
  ) => Promise<unknown | null>
  listObservabilityDeliveryHistoryForUser: (
    userId: string,
    input: {
      destinationId: string
      limit?: number
      offset?: number
      workspaceId: string
    },
  ) => Promise<{
    data: Array<{
      attempt_count: number
      error_code: string | null
      occurred_at: string
      status: string
    }>
    has_more: boolean
    limit: number
    offset: number
    total_count: number
  } | null>
  readCurrentSession: () => Promise<{user: {id: string}} | null>
}

export function validateListWorkspaceDestinationDeliveriesInput(
  input: ListWorkspaceDestinationDeliveriesInput,
) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Invalid delivery history input.')
  }

  const allowedKeys = new Set(['workspaceId', 'destinationId', 'limit', 'offset'])
  if (Object.keys(input).some((key) => !allowedKeys.has(key))) {
    throw new Error('Invalid delivery history input.')
  }
  if (
    typeof input.workspaceId !== 'string' ||
    !input.workspaceId.trim() ||
    typeof input.destinationId !== 'string' ||
    !input.destinationId.trim()
  ) {
    throw new Error('Workspace and destination are required.')
  }
  if (
    input.limit !== undefined &&
    (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > 100)
  ) {
    throw new Error('Limit must be an integer between 1 and 100.')
  }
  if (
    input.offset !== undefined &&
    (!Number.isSafeInteger(input.offset) || input.offset < 0)
  ) {
    throw new Error('Offset must be a non-negative integer.')
  }

  return {
    ...input,
    destinationId: input.destinationId.trim(),
    workspaceId: input.workspaceId.trim(),
  }
}

export async function listWorkspaceDestinationDeliveriesWithDependencies(
  data: ListWorkspaceDestinationDeliveriesInput,
  dependencies: WorkspaceDestinationDeliveryDependencies,
) {
  const session = await dependencies.readCurrentSession()
  if (!session) throw new Response('Unauthorized', {status: 401})

  const workspace = await dependencies.getOpenRouterWorkspaceForUser(
    session.user.id,
    data.workspaceId,
  )
  if (!workspace) throw new Response('Not found', {status: 404})

  const result = await dependencies.listObservabilityDeliveryHistoryForUser(
    session.user.id,
    {
      destinationId: data.destinationId,
      limit: data.limit,
      offset: data.offset,
      workspaceId: data.workspaceId,
    },
  )
  if (!result) throw new Response('Not found', {status: 404})

  return {
    data: result.data.map((delivery) => ({
      attemptCount: delivery.attempt_count,
      errorCode: delivery.error_code,
      occurredAt: delivery.occurred_at,
      status: delivery.status,
    })),
    hasMore: result.has_more,
    limit: result.limit,
    offset: result.offset,
    totalCount: result.total_count,
  }
}

export const listWorkspaceDestinationDeliveries = createServerFn({method:'GET'})
  .validator(validateListWorkspaceDestinationDeliveriesInput)
  .handler(async({data})=>{
    const {readCurrentSession}=await import('#/lib/session.server')
    const {getOpenRouterWorkspaceForUser}=await import('#/lib/workspaces.server')
    const {listObservabilityDeliveryHistoryForUser}=await import('#/lib/observability-delivery-history.server')

    return listWorkspaceDestinationDeliveriesWithDependencies(data, {
      getOpenRouterWorkspaceForUser,
      listObservabilityDeliveryHistoryForUser,
      readCurrentSession,
    })
  })

type ListWorkspaceDestinationAuditEventsInput = {
  action?: 'created' | 'enabled' | 'disabled' | 'deleted'
  destinationId?: string
  limit?: number
  offset?: number
  workspaceId: string
}

type WorkspaceDestinationAuditEventDependencies = {
  listObservabilityDestinationAuditEvents: (input: {
    action?: 'created' | 'enabled' | 'disabled' | 'deleted'
    destinationId?: string
    limit?: number
    offset?: number
    workspaceId: string
  }) => Promise<{
    data: Array<{
      action: string
      actor_user_id: string | null
      destination_id: string
      occurred_at: string
    }>
    has_more: boolean
    limit: number
    offset: number
    total_count: number
  }>
  readCurrentSession: () => Promise<{user: {id: string}} | null>
  requireWorkspaceAdminForUser: (
    userId: string,
    workspaceId: string,
  ) => Promise<
    | {workspaceId: string; role: string}
    | {error: 'forbidden' | 'not_found'}
  >
}

export function validateListWorkspaceDestinationAuditEventsInput(
  input: ListWorkspaceDestinationAuditEventsInput,
) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Invalid destination audit history input.')
  }

  const allowedKeys = new Set([
    'workspaceId',
    'destinationId',
    'action',
    'limit',
    'offset',
  ])
  if (Object.keys(input).some((key) => !allowedKeys.has(key))) {
    throw new Error('Invalid destination audit history input.')
  }
  if (typeof input.workspaceId !== 'string' || !input.workspaceId.trim()) {
    throw new Error('Workspace is required.')
  }
  if (
    input.destinationId !== undefined &&
    (typeof input.destinationId !== 'string' || !input.destinationId.trim())
  ) {
    throw new Error('Destination must be a non-empty string.')
  }
  if (
    input.action !== undefined &&
    !['created', 'enabled', 'disabled', 'deleted'].includes(input.action)
  ) {
    throw new Error('Invalid destination audit action.')
  }
  if (
    input.limit !== undefined &&
    (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > 100)
  ) {
    throw new Error('Limit must be an integer between 1 and 100.')
  }
  if (
    input.offset !== undefined &&
    (!Number.isSafeInteger(input.offset) || input.offset < 0)
  ) {
    throw new Error('Offset must be a non-negative integer.')
  }

  return {
    ...input,
    ...(input.destinationId === undefined
      ? {}
      : {destinationId: input.destinationId.trim()}),
    workspaceId: input.workspaceId.trim(),
  }
}

export async function listWorkspaceDestinationAuditEventsWithDependencies(
  data: ListWorkspaceDestinationAuditEventsInput,
  dependencies: WorkspaceDestinationAuditEventDependencies,
) {
  try {
    const session = await dependencies.readCurrentSession()
    if (!session) throw new Response('Unauthorized', {status: 401})

    const access = await dependencies.requireWorkspaceAdminForUser(
      session.user.id,
      data.workspaceId,
    )
    if ('error' in access) {
      throw new Response(access.error === 'forbidden' ? 'Forbidden' : 'Not found', {
        status: access.error === 'forbidden' ? 403 : 404,
      })
    }

    const result = await dependencies.listObservabilityDestinationAuditEvents({
      action: data.action,
      destinationId: data.destinationId,
      limit: data.limit,
      offset: data.offset,
      workspaceId: access.workspaceId,
    })

    return {
      data: result.data.map((event) => ({
        action: event.action,
        actorUserId: event.actor_user_id,
        destinationId: event.destination_id,
        occurredAt: event.occurred_at,
      })),
      hasMore: result.has_more,
      limit: result.limit,
      offset: result.offset,
      totalCount: result.total_count,
    }
  } catch (error) {
    if (error instanceof Response) throw error
    throw new Response('Destination audit history unavailable', {status: 500})
  }
}

export const listWorkspaceDestinationAuditEvents = createServerFn({method: 'GET'})
  .validator(validateListWorkspaceDestinationAuditEventsInput)
  .handler(async ({data}) => {
    const {readCurrentSession} = await import('#/lib/session.server')
    const {requireWorkspaceAdminForUser} = await import('#/lib/workspaces.server')
    const {listObservabilityDestinationAuditEvents} =
      await import('#/lib/observability-destination-audit.server')

    return listWorkspaceDestinationAuditEventsWithDependencies(data, {
      listObservabilityDestinationAuditEvents,
      readCurrentSession,
      requireWorkspaceAdminForUser,
    })
  })

type WorkspaceDestinationMutationInput = {
  destinationId: string
  workspaceId: string
}

type SetWorkspaceDestinationEnabledInput = WorkspaceDestinationMutationInput & {
  enabled: boolean
}

type WorkspaceDestinationMutationDependencies = {
  deleteOpenRouterObservabilityDestinationForUser: (
    userId: string,
    destinationId: string,
  ) => Promise<{deleted: true} | null>
  getOpenRouterObservabilityDestinationForUser: (
    userId: string,
    destinationId: string,
  ) => Promise<{data: {workspace_id: string}} | null>
  readCurrentSession: () => Promise<{user: {id: string}} | null>
  recordObservabilityDestinationAuditEventForUser: (
    actorUserId: string,
    input: {
      action: 'enabled' | 'disabled' | 'deleted'
      destinationId: string
      workspaceId: string
    },
  ) => Promise<unknown>
  requireWorkspaceAdminForUser: (
    userId: string,
    workspaceId: string,
  ) => Promise<
    | {workspaceId: string; role: string}
    | {error: 'forbidden' | 'not_found'}
  >
  updateOpenRouterObservabilityDestinationForUser: (
    userId: string,
    destinationId: string,
    input: {enabled: boolean},
  ) => Promise<{data: {enabled: boolean}} | {error: string} | null>
}

function validateWorkspaceDestinationMutationInput<
  T extends WorkspaceDestinationMutationInput,
>(input: T) {
  if (!input.workspaceId?.trim() || !input.destinationId?.trim()) {
    throw new Error('Workspace and destination are required.')
  }
  return input
}

function validateSetWorkspaceDestinationEnabledInput(
  input: SetWorkspaceDestinationEnabledInput,
) {
  validateWorkspaceDestinationMutationInput(input)
  if (typeof input.enabled !== 'boolean') {
    throw new Error('Enabled must be a boolean.')
  }
  return input
}

async function requireWorkspaceDestinationAdmin(
  data: WorkspaceDestinationMutationInput,
  dependencies: WorkspaceDestinationMutationDependencies,
) {
  const session = await dependencies.readCurrentSession()
  if (!session) throw new Response('Unauthorized', {status: 401})

  const access = await dependencies.requireWorkspaceAdminForUser(
    session.user.id,
    data.workspaceId,
  )
  if ('error' in access) {
    throw new Response(access.error === 'forbidden' ? 'Forbidden' : 'Not found', {
      status: access.error === 'forbidden' ? 403 : 404,
    })
  }

  const destination =
    await dependencies.getOpenRouterObservabilityDestinationForUser(
      session.user.id,
      data.destinationId,
    )
  if (!destination || destination.data.workspace_id !== access.workspaceId) {
    throw new Response('Not found', {status: 404})
  }

  return {userId: session.user.id}
}

export async function setWorkspaceDestinationEnabledWithDependencies(
  data: SetWorkspaceDestinationEnabledInput,
  dependencies: WorkspaceDestinationMutationDependencies,
) {
  try {
    const {userId} = await requireWorkspaceDestinationAdmin(data, dependencies)
    const result =
      await dependencies.updateOpenRouterObservabilityDestinationForUser(
        userId,
        data.destinationId,
        {enabled: data.enabled},
      )
    if (!result) throw new Response('Not found', {status: 404})
    if ('error' in result) {
      throw new Response('Destination update failed', {status: 500})
    }
    await dependencies.recordObservabilityDestinationAuditEventForUser(
      userId,
      {
        action: result.data.enabled ? 'enabled' : 'disabled',
        destinationId: data.destinationId,
        workspaceId: data.workspaceId,
      },
    ).catch(() => undefined)
    return {enabled: result.data.enabled, id: data.destinationId}
  } catch (error) {
    if (error instanceof Response) throw error
    throw new Response('Destination update failed', {status: 500})
  }
}

export async function deleteWorkspaceDestinationWithDependencies(
  data: WorkspaceDestinationMutationInput,
  dependencies: WorkspaceDestinationMutationDependencies,
) {
  try {
    const {userId} = await requireWorkspaceDestinationAdmin(data, dependencies)
    const result =
      await dependencies.deleteOpenRouterObservabilityDestinationForUser(
        userId,
        data.destinationId,
    )
    if (!result) throw new Response('Not found', {status: 404})
    await dependencies.recordObservabilityDestinationAuditEventForUser(
      userId,
      {
        action: 'deleted',
        destinationId: data.destinationId,
        workspaceId: data.workspaceId,
      },
    ).catch(() => undefined)
    return {deleted: true as const, id: data.destinationId}
  } catch (error) {
    if (error instanceof Response) throw error
    throw new Response('Destination deletion failed', {status: 500})
  }
}

async function loadWorkspaceDestinationMutationDependencies(): Promise<WorkspaceDestinationMutationDependencies> {
  const {readCurrentSession} = await import('#/lib/session.server')
  const {requireWorkspaceAdminForUser} = await import('#/lib/workspaces.server')
  const {
    deleteOpenRouterObservabilityDestinationForUser,
    getOpenRouterObservabilityDestinationForUser,
    updateOpenRouterObservabilityDestinationForUser,
  } = await import('#/lib/observability-destinations.server')
  const {recordObservabilityDestinationAuditEventForUser} =
    await import('#/lib/observability-destination-audit.server')
  return {
    deleteOpenRouterObservabilityDestinationForUser,
    getOpenRouterObservabilityDestinationForUser,
    readCurrentSession,
    recordObservabilityDestinationAuditEventForUser,
    requireWorkspaceAdminForUser,
    updateOpenRouterObservabilityDestinationForUser,
  }
}

export const setWorkspaceDestinationEnabled = createServerFn({method: 'POST'})
  .validator(validateSetWorkspaceDestinationEnabledInput)
  .handler(async ({data}) =>
    setWorkspaceDestinationEnabledWithDependencies(
      data,
      await loadWorkspaceDestinationMutationDependencies(),
    ),
  )

export const deleteWorkspaceDestination = createServerFn({method: 'POST'})
  .validator(validateWorkspaceDestinationMutationInput)
  .handler(async ({data}) =>
    deleteWorkspaceDestinationWithDependencies(
      data,
      await loadWorkspaceDestinationMutationDependencies(),
    ),
  )

type SaveWorkspaceWebhookInput = {
  name: string
  signingSecret?: string
  url: string
  workspaceId: string
}

type SaveWorkspaceWebhookDependencies = {
  createOpenRouterObservabilityDestinationForUser: (
    userId: string,
    input: {
      config: {signing_secret?: string; url: string}
      enabled: true
      name: string
      privacy_mode: true
      type: 'webhook'
      workspace_id: string
    },
  ) => Promise<{data: {id: string}} | {error: string}>
  readCurrentSession: () => Promise<{user: {id: string}} | null>
  recordObservabilityDestinationAuditEventForUser: (
    actorUserId: string,
    input: {
      action: 'created'
      destinationId: string
      workspaceId: string
    },
  ) => Promise<unknown>
  requireWorkspaceAdminForUser: (
    userId: string,
    workspaceId: string,
  ) => Promise<
    | {workspaceId: string; role: string}
    | {error: 'forbidden' | 'not_found'}
  >
}

const placeholderWebhookSigningSecret =
  /(?:change-?me|example|placeholder|replace-(?:me|with)|your-secret)/i

export function validateSaveWorkspaceWebhookInput(
  input: SaveWorkspaceWebhookInput,
) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Invalid webhook configuration.')
  }

  let url: URL
  try {
    url = new URL(input.url)
  } catch {
    throw new Error('Use an HTTPS webhook URL without embedded credentials.')
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('Use an HTTPS webhook URL without embedded credentials.')
  }

  const name = input.name.trim()
  if (!name) throw new Error('Name is required.')

  const signingSecret = input.signingSecret?.trim()
  if (
    signingSecret &&
    (signingSecret.length < 32 ||
      signingSecret.length > 512 ||
      /^\*+$/.test(signingSecret) ||
      placeholderWebhookSigningSecret.test(signingSecret))
  ) {
    throw new Error(
      'Signing secret must be a non-placeholder string between 32 and 512 characters.',
    )
  }

  return {
    name,
    ...(signingSecret ? {signingSecret} : {}),
    url: url.href,
    workspaceId: input.workspaceId,
  }
}

export async function saveWorkspaceWebhookWithDependencies(
  data: SaveWorkspaceWebhookInput,
  dependencies: SaveWorkspaceWebhookDependencies,
) {
  const session = await dependencies.readCurrentSession()
  if (!session) throw new Response('Unauthorized', {status: 401})

  const access = await dependencies.requireWorkspaceAdminForUser(
    session.user.id,
    data.workspaceId,
  )
  if ('error' in access) throw new Response('Forbidden', {status: 403})

  const config: {signing_secret?: string; url: string} = {url: data.url}
  if (data.signingSecret) config.signing_secret = data.signingSecret

  try {
    const result =
      await dependencies.createOpenRouterObservabilityDestinationForUser(
        session.user.id,
        {
          config,
          enabled: true,
          name: data.name,
          privacy_mode: true,
          type: 'webhook',
          workspace_id: access.workspaceId,
        },
      )
    if ('error' in result) {
      throw new Response('Webhook destination creation failed', {status: 500})
    }
    await dependencies.recordObservabilityDestinationAuditEventForUser(
      session.user.id,
      {
        action: 'created',
        destinationId: result.data.id,
        workspaceId: access.workspaceId,
      },
    ).catch(() => undefined)
    return {saved: true as const}
  } catch (error) {
    if (error instanceof Response) throw error
    throw new Response('Webhook destination creation failed', {status: 500})
  }
}

export const saveWorkspaceWebhook = createServerFn({method: 'POST'})
  .validator(validateSaveWorkspaceWebhookInput)
  .handler(async ({data}) => {
    const {readCurrentSession} = await import('#/lib/session.server')
    const {requireWorkspaceAdminForUser} = await import('#/lib/workspaces.server')
    const {createOpenRouterObservabilityDestinationForUser} =
      await import('#/lib/observability-destinations.server')
    const {recordObservabilityDestinationAuditEventForUser} =
      await import('#/lib/observability-destination-audit.server')

    return saveWorkspaceWebhookWithDependencies(data, {
      createOpenRouterObservabilityDestinationForUser,
      readCurrentSession,
      recordObservabilityDestinationAuditEventForUser,
      requireWorkspaceAdminForUser,
    })
  })

type SaveWorkspaceOtlpHttpInput = {
  authorization?: string
  endpoint: string
  name: string
  workspaceId: string
}

type SaveWorkspaceOtlpHttpDependencies = {
  createOpenRouterObservabilityDestinationForUser: (
    userId: string,
    input: {
      config: {endpoint: string; headers: {Authorization?: string}}
      enabled: true
      name: string
      privacy_mode: true
      type: 'otel-collector'
      workspace_id: string
    },
  ) => Promise<{data: {id: string}} | {error: string}>
  readCurrentSession: () => Promise<{user: {id: string}} | null>
  recordObservabilityDestinationAuditEventForUser: (
    actorUserId: string,
    input: {
      action: 'created'
      destinationId: string
      workspaceId: string
    },
  ) => Promise<unknown>
  requireWorkspaceAdminForUser: (
    userId: string,
    workspaceId: string,
  ) => Promise<
    | {workspaceId: string; role: string}
    | {error: 'forbidden' | 'not_found'}
  >
}

type SaveWorkspaceDatadogHttpInput = {
  apiKey: string
  endpoint: string
  name: string
  workspaceId: string
}

type SaveWorkspaceDatadogHttpDependencies = Omit<
  SaveWorkspaceOtlpHttpDependencies,
  'createOpenRouterObservabilityDestinationForUser'
> & {
  createOpenRouterObservabilityDestinationForUser: (
    userId: string,
    input: {
      config: {endpoint: string; headers: {'DD-API-KEY': string}}
      enabled: true
      name: string
      privacy_mode: true
      type: 'datadog'
      workspace_id: string
    },
  ) => Promise<{data: {id: string}} | {error: string}>
}

type SaveWorkspaceNewRelicHttpInput = {
  apiKey: string
  endpoint: string
  name: string
  workspaceId: string
}

type SaveWorkspaceNewRelicHttpDependencies = Omit<
  SaveWorkspaceOtlpHttpDependencies,
  'createOpenRouterObservabilityDestinationForUser'
> & {
  createOpenRouterObservabilityDestinationForUser: (
    userId: string,
    input: {
      config: {endpoint: string; headers: {'Api-Key': string}}
      enabled: true
      name: string
      privacy_mode: true
      type: 'newrelic'
      workspace_id: string
    },
  ) => Promise<{data: {id: string}} | {error: string}>
}

type SaveWorkspaceGrafanaHttpInput = {
  authorization: string
  endpoint: string
  name: string
  workspaceId: string
}

type SaveWorkspaceGrafanaHttpDependencies = Omit<
  SaveWorkspaceOtlpHttpDependencies,
  'createOpenRouterObservabilityDestinationForUser'
> & {
  createOpenRouterObservabilityDestinationForUser: (
    userId: string,
    input: {
      config: {endpoint: string; headers: {Authorization: string}}
      enabled: true
      name: string
      privacy_mode: true
      type: 'grafana'
      workspace_id: string
    },
  ) => Promise<{data: {id: string}} | {error: string}>
}

type SaveWorkspacePostHogHttpInput = {
  endpoint: string
  name: string
  projectKey: string
  workspaceId: string
}

type SaveWorkspacePostHogHttpDependencies = Omit<
  SaveWorkspaceOtlpHttpDependencies,
  'createOpenRouterObservabilityDestinationForUser'
> & {
  createOpenRouterObservabilityDestinationForUser: (
    userId: string,
    input: {
      config: {endpoint: string; projectKey: string}
      enabled: true
      name: string
      privacy_mode: true
      type: 'posthog'
      workspace_id: string
    },
  ) => Promise<{data: {id: string}} | {error: string}>
}

const datadogIntakeHosts = new Set([
  'http-intake.logs.ap1.datadoghq.com',
  'http-intake.logs.ap2.datadoghq.com',
  'http-intake.logs.datadoghq.com',
  'http-intake.logs.datadoghq.eu',
  'http-intake.logs.ddog-gov.com',
  'http-intake.logs.us3.datadoghq.com',
  'http-intake.logs.us5.datadoghq.com',
])

const newRelicLogHosts = new Set([
  'log-api.eu.newrelic.com',
  'log-api.newrelic.com',
])

const placeholderNewRelicApiKey =
  /(?:change-?me|example|fixme|pending|placeholder|replace-(?:me|with)|todo|tbd)/i

const placeholderGrafanaAuthorization =
  /(?:change-?me|example|fixme|pending|placeholder|replace-(?:me|with)|todo|tbd)/i

const grafanaOtlpHost =
  /^otlp-gateway-prod-[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.grafana\.net$/

const postHogHosts = new Set(['eu.i.posthog.com', 'us.i.posthog.com'])
const placeholderPostHogProjectKey =
  /(?:change-?me|example|fixme|pending|placeholder|replace-(?:me|with)|todo|tbd)/i

function isNonPublicOtlpHostname(hostname: string) {
  const normalized = hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.internal')
  ) {
    return true
  }

  const ipv4 = normalized.split('.').map(Number)
  if (
    ipv4.length === 4 &&
    ipv4.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)
  ) {
    const [a, b, c] = ipv4
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)))) ||
      (a === 192 && b === 88 && c === 99) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113) ||
      a >= 224
    )
  }

  // The delivery boundary performs authoritative address checks after DNS
  // resolution. At this browser-safe boundary, reject non-global IPv6 literals.
  if (normalized.includes(':')) {
    const [first = '', second = '0'] = normalized.split(':')
    const secondValue = Number.parseInt(second || '0', 16)
    return (
      !/^[23][0-9a-f]{3}$/.test(first) ||
      (first === '2001' && secondValue < 0x200) ||
      first === '2002' ||
      first === '3fff'
    )
  }

  return false
}

export function validateSaveWorkspaceOtlpHttpInput(
  input: SaveWorkspaceOtlpHttpInput,
) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Invalid OTLP configuration.')
  }

  const name = typeof input.name === 'string' ? input.name.trim() : ''
  const workspaceId =
    typeof input.workspaceId === 'string' ? input.workspaceId.trim() : ''
  if (!name) throw new Error('Name is required.')
  if (!workspaceId) throw new Error('Workspace is required.')

  let endpoint: URL
  try {
    endpoint = new URL(input.endpoint)
  } catch {
    throw new Error('Use a public HTTPS OTLP logs endpoint.')
  }
  if (
    endpoint.protocol !== 'https:' ||
    (endpoint.port && endpoint.port !== '443') ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    isNonPublicOtlpHostname(endpoint.hostname) ||
    !endpoint.pathname.endsWith('/v1/logs')
  ) {
    throw new Error('Use a public HTTPS OTLP logs endpoint.')
  }

  const authorization =
    typeof input.authorization === 'string' ? input.authorization.trim() : ''
  if (authorization && (authorization.length > 2048 || /[\r\n]/.test(authorization))) {
    throw new Error('Authorization value is invalid.')
  }

  return {
    ...(authorization ? {authorization} : {}),
    endpoint: endpoint.href,
    name,
    workspaceId,
  }
}

export async function saveWorkspaceOtlpHttpWithDependencies(
  data: SaveWorkspaceOtlpHttpInput,
  dependencies: SaveWorkspaceOtlpHttpDependencies,
) {
  const session = await dependencies.readCurrentSession()
  if (!session) throw new Response('Unauthorized', {status: 401})

  const access = await dependencies.requireWorkspaceAdminForUser(
    session.user.id,
    data.workspaceId,
  )
  if ('error' in access) throw new Response('Forbidden', {status: 403})

  const headers: {Authorization?: string} = {}
  if (data.authorization) headers.Authorization = data.authorization

  try {
    const result =
      await dependencies.createOpenRouterObservabilityDestinationForUser(
        session.user.id,
        {
          config: {endpoint: data.endpoint, headers},
          enabled: true,
          name: data.name,
          privacy_mode: true,
          type: 'otel-collector',
          workspace_id: access.workspaceId,
        },
      )
    if ('error' in result) {
      throw new Response('OTLP destination creation failed', {status: 500})
    }
    await dependencies.recordObservabilityDestinationAuditEventForUser(
      session.user.id,
      {
        action: 'created',
        destinationId: result.data.id,
        workspaceId: access.workspaceId,
      },
    ).catch(() => undefined)
    return {saved: true as const}
  } catch (error) {
    if (error instanceof Response) throw error
    throw new Response('OTLP destination creation failed', {status: 500})
  }
}

export const saveWorkspaceOtlpHttp = createServerFn({method: 'POST'})
  .validator(validateSaveWorkspaceOtlpHttpInput)
  .handler(async ({data}) => {
    const {readCurrentSession} = await import('#/lib/session.server')
    const {requireWorkspaceAdminForUser} = await import('#/lib/workspaces.server')
    const {createOpenRouterObservabilityDestinationForUser} =
      await import('#/lib/observability-destinations.server')
    const {recordObservabilityDestinationAuditEventForUser} =
      await import('#/lib/observability-destination-audit.server')

    return saveWorkspaceOtlpHttpWithDependencies(data, {
      createOpenRouterObservabilityDestinationForUser,
      readCurrentSession,
      recordObservabilityDestinationAuditEventForUser,
      requireWorkspaceAdminForUser,
    })
  })

export function validateSaveWorkspaceDatadogHttpInput(
  input: SaveWorkspaceDatadogHttpInput,
) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Invalid Datadog configuration.')
  }
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  const workspaceId =
    typeof input.workspaceId === 'string' ? input.workspaceId.trim() : ''
  const apiKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : ''
  if (!name) throw new Error('Name is required.')
  if (!workspaceId) throw new Error('Workspace is required.')
  if (
    apiKey.length < 32 ||
    apiKey.length > 128 ||
    !/^[A-Za-z0-9_-]+$/.test(apiKey) ||
    /change-?me|example|fixme|pending|placeholder|replace-(?:me|with)|todo|tbd/i.test(
      apiKey,
    )
  ) {
    throw new Error('Datadog API key is invalid.')
  }
  let endpoint: URL
  try {
    endpoint = new URL(input.endpoint)
  } catch {
    throw new Error('Use a supported Datadog HTTPS logs endpoint.')
  }
  if (
    endpoint.protocol !== 'https:' ||
    (endpoint.port && endpoint.port !== '443') ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    endpoint.pathname !== '/api/v2/logs' ||
    !datadogIntakeHosts.has(endpoint.hostname.toLowerCase())
  ) {
    throw new Error('Use a supported Datadog HTTPS logs endpoint.')
  }
  return {apiKey, endpoint: endpoint.href, name, workspaceId}
}

export async function saveWorkspaceDatadogHttpWithDependencies(
  data: SaveWorkspaceDatadogHttpInput,
  dependencies: SaveWorkspaceDatadogHttpDependencies,
) {
  const session = await dependencies.readCurrentSession()
  if (!session) throw new Response('Unauthorized', {status: 401})
  const access = await dependencies.requireWorkspaceAdminForUser(
    session.user.id,
    data.workspaceId,
  )
  if ('error' in access) throw new Response('Forbidden', {status: 403})
  try {
    const result =
      await dependencies.createOpenRouterObservabilityDestinationForUser(
        session.user.id,
        {
          config: {
            endpoint: data.endpoint,
            headers: {'DD-API-KEY': data.apiKey},
          },
          enabled: true,
          name: data.name,
          privacy_mode: true,
          type: 'datadog',
          workspace_id: access.workspaceId,
        },
      )
    if ('error' in result) {
      throw new Response('Datadog destination creation failed', {status: 500})
    }
    await dependencies.recordObservabilityDestinationAuditEventForUser(
      session.user.id,
      {
        action: 'created',
        destinationId: result.data.id,
        workspaceId: access.workspaceId,
      },
    ).catch(() => undefined)
    return {saved: true as const}
  } catch (error) {
    if (error instanceof Response) throw error
    throw new Response('Datadog destination creation failed', {status: 500})
  }
}

export const saveWorkspaceDatadogHttp = createServerFn({method: 'POST'})
  .validator(validateSaveWorkspaceDatadogHttpInput)
  .handler(async ({data}) => {
    const {readCurrentSession} = await import('#/lib/session.server')
    const {requireWorkspaceAdminForUser} = await import('#/lib/workspaces.server')
    const {createOpenRouterObservabilityDestinationForUser} =
      await import('#/lib/observability-destinations.server')
    const {recordObservabilityDestinationAuditEventForUser} =
      await import('#/lib/observability-destination-audit.server')
    return saveWorkspaceDatadogHttpWithDependencies(data, {
      createOpenRouterObservabilityDestinationForUser,
      readCurrentSession,
      recordObservabilityDestinationAuditEventForUser,
      requireWorkspaceAdminForUser,
    })
  })

export function validateSaveWorkspaceNewRelicHttpInput(
  input: SaveWorkspaceNewRelicHttpInput,
) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Invalid New Relic configuration.')
  }

  const name = typeof input.name === 'string' ? input.name.trim() : ''
  const workspaceId =
    typeof input.workspaceId === 'string' ? input.workspaceId.trim() : ''
  const apiKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : ''
  if (!name) throw new Error('Name is required.')
  if (!workspaceId) throw new Error('Workspace is required.')
  if (
    apiKey.length < 16 ||
    apiKey.length > 512 ||
    !/^[\x21-\x7e]+$/.test(apiKey) ||
    placeholderNewRelicApiKey.test(apiKey)
  ) {
    throw new Error('New Relic API key is invalid.')
  }

  let endpoint: URL
  try {
    endpoint = new URL(input.endpoint)
  } catch {
    throw new Error('Use a supported New Relic HTTPS logs endpoint.')
  }
  if (
    endpoint.protocol !== 'https:' ||
    (endpoint.port && endpoint.port !== '443') ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    endpoint.pathname !== '/log/v1' ||
    !newRelicLogHosts.has(endpoint.hostname.toLowerCase())
  ) {
    throw new Error('Use a supported New Relic HTTPS logs endpoint.')
  }

  return {apiKey, endpoint: endpoint.href, name, workspaceId}
}

export async function saveWorkspaceNewRelicHttpWithDependencies(
  data: SaveWorkspaceNewRelicHttpInput,
  dependencies: SaveWorkspaceNewRelicHttpDependencies,
) {
  const session = await dependencies.readCurrentSession()
  if (!session) throw new Response('Unauthorized', {status: 401})

  const access = await dependencies.requireWorkspaceAdminForUser(
    session.user.id,
    data.workspaceId,
  )
  if ('error' in access) throw new Response('Forbidden', {status: 403})

  try {
    const result =
      await dependencies.createOpenRouterObservabilityDestinationForUser(
        session.user.id,
        {
          config: {
            endpoint: data.endpoint,
            headers: {'Api-Key': data.apiKey},
          },
          enabled: true,
          name: data.name,
          privacy_mode: true,
          type: 'newrelic',
          workspace_id: access.workspaceId,
        },
      )
    if ('error' in result) {
      throw new Response('New Relic destination creation failed', {status: 500})
    }
    await dependencies.recordObservabilityDestinationAuditEventForUser(
      session.user.id,
      {
        action: 'created',
        destinationId: result.data.id,
        workspaceId: access.workspaceId,
      },
    ).catch(() => undefined)
    return {saved: true as const}
  } catch (error) {
    if (error instanceof Response) throw error
    throw new Response('New Relic destination creation failed', {status: 500})
  }
}

export const saveWorkspaceNewRelicHttp = createServerFn({method: 'POST'})
  .validator(validateSaveWorkspaceNewRelicHttpInput)
  .handler(async ({data}) => {
    const {readCurrentSession} = await import('#/lib/session.server')
    const {requireWorkspaceAdminForUser} = await import('#/lib/workspaces.server')
    const {createOpenRouterObservabilityDestinationForUser} =
      await import('#/lib/observability-destinations.server')
    const {recordObservabilityDestinationAuditEventForUser} =
      await import('#/lib/observability-destination-audit.server')
    return saveWorkspaceNewRelicHttpWithDependencies(data, {
      createOpenRouterObservabilityDestinationForUser,
      readCurrentSession,
      recordObservabilityDestinationAuditEventForUser,
      requireWorkspaceAdminForUser,
    })
  })

export function validateSaveWorkspaceGrafanaHttpInput(
  input: SaveWorkspaceGrafanaHttpInput,
) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Invalid Grafana Cloud configuration.')
  }

  const name = typeof input.name === 'string' ? input.name.trim() : ''
  const workspaceId =
    typeof input.workspaceId === 'string' ? input.workspaceId.trim() : ''
  const rawAuthorization =
    typeof input.authorization === 'string' ? input.authorization : ''
  const authorization = rawAuthorization.trim()
  if (!name) throw new Error('Name is required.')
  if (!workspaceId) throw new Error('Workspace is required.')
  if (
    authorization.length < 16 ||
    authorization.length > 2048 ||
    !/^Basic [A-Za-z0-9+/]+={0,2}$/.test(authorization) ||
    authorization.slice(6).length % 4 !== 0 ||
    /[\x00-\x1f\x7f]/.test(rawAuthorization) ||
    placeholderGrafanaAuthorization.test(authorization)
  ) {
    throw new Error('Grafana Cloud Authorization value is invalid.')
  }
  try {
    const decoded = atob(authorization.slice(6))
    const separator = decoded.indexOf(':')
    if (
      decoded.length < 8 ||
      decoded.length > 512 ||
      separator < 1 ||
      separator === decoded.length - 1 ||
      /[\x00-\x1f\x7f]/.test(decoded) ||
      placeholderGrafanaAuthorization.test(decoded)
    ) {
      throw new Error('Grafana Cloud Authorization value is invalid.')
    }
  } catch {
    throw new Error('Grafana Cloud Authorization value is invalid.')
  }

  let endpoint: URL
  try {
    endpoint = new URL(input.endpoint)
  } catch {
    throw new Error('Use a supported Grafana Cloud OTLP logs endpoint.')
  }
  if (
    endpoint.protocol !== 'https:' ||
    (endpoint.port && endpoint.port !== '443') ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    endpoint.pathname !== '/otlp/v1/logs' ||
    !grafanaOtlpHost.test(endpoint.hostname)
  ) {
    throw new Error('Use a supported Grafana Cloud OTLP logs endpoint.')
  }

  return {authorization, endpoint: endpoint.href, name, workspaceId}
}

export async function saveWorkspaceGrafanaHttpWithDependencies(
  data: SaveWorkspaceGrafanaHttpInput,
  dependencies: SaveWorkspaceGrafanaHttpDependencies,
) {
  const session = await dependencies.readCurrentSession()
  if (!session) throw new Response('Unauthorized', {status: 401})

  const access = await dependencies.requireWorkspaceAdminForUser(
    session.user.id,
    data.workspaceId,
  )
  if ('error' in access) throw new Response('Forbidden', {status: 403})

  try {
    const result =
      await dependencies.createOpenRouterObservabilityDestinationForUser(
        session.user.id,
        {
          config: {
            endpoint: data.endpoint,
            headers: {Authorization: data.authorization},
          },
          enabled: true,
          name: data.name,
          privacy_mode: true,
          type: 'grafana',
          workspace_id: access.workspaceId,
        },
      )
    if ('error' in result) {
      throw new Response('Grafana Cloud destination creation failed', {
        status: 500,
      })
    }
    await dependencies.recordObservabilityDestinationAuditEventForUser(
      session.user.id,
      {
        action: 'created',
        destinationId: result.data.id,
        workspaceId: access.workspaceId,
      },
    ).catch(() => undefined)
    return {saved: true as const}
  } catch (error) {
    if (error instanceof Response) throw error
    throw new Response('Grafana Cloud destination creation failed', {
      status: 500,
    })
  }
}

export const saveWorkspaceGrafanaHttp = createServerFn({method: 'POST'})
  .validator(validateSaveWorkspaceGrafanaHttpInput)
  .handler(async ({data}) => {
    const {readCurrentSession} = await import('#/lib/session.server')
    const {requireWorkspaceAdminForUser} = await import('#/lib/workspaces.server')
    const {createOpenRouterObservabilityDestinationForUser} =
      await import('#/lib/observability-destinations.server')
    const {recordObservabilityDestinationAuditEventForUser} =
      await import('#/lib/observability-destination-audit.server')
    return saveWorkspaceGrafanaHttpWithDependencies(data, {
      createOpenRouterObservabilityDestinationForUser,
      readCurrentSession,
      recordObservabilityDestinationAuditEventForUser,
      requireWorkspaceAdminForUser,
    })
  })

export function validateSaveWorkspacePostHogHttpInput(
  input: SaveWorkspacePostHogHttpInput,
) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Invalid PostHog Cloud configuration.')
  }
  const allowedKeys = new Set(['endpoint', 'name', 'projectKey', 'workspaceId'])
  if (Object.keys(input).some((key) => !allowedKeys.has(key))) {
    throw new Error('Invalid PostHog Cloud configuration.')
  }

  const name = typeof input.name === 'string' ? input.name.trim() : ''
  const workspaceId =
    typeof input.workspaceId === 'string' ? input.workspaceId.trim() : ''
  const projectKey =
    typeof input.projectKey === 'string' ? input.projectKey : ''
  if (!name) throw new Error('Name is required.')
  if (!workspaceId) throw new Error('Workspace is required.')
  if (
    projectKey.length < 20 ||
    projectKey.length > 256 ||
    !/^phc_[A-Za-z0-9_-]+$/.test(projectKey) ||
    placeholderPostHogProjectKey.test(projectKey)
  ) {
    throw new Error('PostHog Cloud project key is invalid.')
  }

  let endpoint: URL
  try {
    endpoint = new URL(input.endpoint)
  } catch {
    throw new Error('Use a supported PostHog Cloud batch endpoint.')
  }
  if (
    endpoint.protocol !== 'https:' ||
    (endpoint.port && endpoint.port !== '443') ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    endpoint.pathname !== '/batch/' ||
    !postHogHosts.has(endpoint.hostname.toLowerCase())
  ) {
    throw new Error('Use a supported PostHog Cloud batch endpoint.')
  }

  return {endpoint: endpoint.href, name, projectKey, workspaceId}
}

export async function saveWorkspacePostHogHttpWithDependencies(
  data: SaveWorkspacePostHogHttpInput,
  dependencies: SaveWorkspacePostHogHttpDependencies,
) {
  const session = await dependencies.readCurrentSession()
  if (!session) throw new Response('Unauthorized', {status: 401})

  const access = await dependencies.requireWorkspaceAdminForUser(
    session.user.id,
    data.workspaceId,
  )
  if ('error' in access) throw new Response('Forbidden', {status: 403})

  try {
    const result =
      await dependencies.createOpenRouterObservabilityDestinationForUser(
        session.user.id,
        {
          config: {endpoint: data.endpoint, projectKey: data.projectKey},
          enabled: true,
          name: data.name,
          privacy_mode: true,
          type: 'posthog',
          workspace_id: access.workspaceId,
        },
      )
    if ('error' in result) {
      throw new Response('PostHog Cloud destination creation failed', {
        status: 500,
      })
    }
    await dependencies.recordObservabilityDestinationAuditEventForUser(
      session.user.id,
      {
        action: 'created',
        destinationId: result.data.id,
        workspaceId: access.workspaceId,
      },
    ).catch(() => undefined)
    return {saved: true as const}
  } catch (error) {
    if (error instanceof Response) throw error
    throw new Response('PostHog Cloud destination creation failed', {
      status: 500,
    })
  }
}

export const saveWorkspacePostHogHttp = createServerFn({method: 'POST'})
  .validator(validateSaveWorkspacePostHogHttpInput)
  .handler(async ({data}) => {
    const {readCurrentSession} = await import('#/lib/session.server')
    const {requireWorkspaceAdminForUser} = await import('#/lib/workspaces.server')
    const {createOpenRouterObservabilityDestinationForUser} =
      await import('#/lib/observability-destinations.server')
    const {recordObservabilityDestinationAuditEventForUser} =
      await import('#/lib/observability-destination-audit.server')
    return saveWorkspacePostHogHttpWithDependencies(data, {
      createOpenRouterObservabilityDestinationForUser,
      readCurrentSession,
      recordObservabilityDestinationAuditEventForUser,
      requireWorkspaceAdminForUser,
    })
  })

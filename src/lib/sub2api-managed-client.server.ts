import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

type Environment = Readonly<Record<string, string | undefined>>
export type ManagedCoreConfig = {
  instanceId: string
  environment: 'test' | 'live'
  origin: string
  adminKey: string
  secret: string
  groupId: number
  maxRequestCostMicroUsd: number
}

/** Managed mode never borrows the old shared inference key or browser cookie. */
export function readManagedCoreConfig(env: Environment = process.env): ManagedCoreConfig | null {
  if (env.SUB2API_MANAGED_ENABLED !== 'true') return null
  const environment = env.SUB2API_MANAGED_ENVIRONMENT
  const instanceId = env.SUB2API_MANAGED_INSTANCE_ID?.trim()
  const adminKey = env.SUB2API_MANAGED_ADMIN_KEY?.trim()
  const secret = env.SUB2API_MANAGED_SECRET
  const groupId = Number(env.SUB2API_MANAGED_GROUP_ID)
  const maxRequestCostMicroUsd = Number(env.SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD)
  let url: URL
  try { url = new URL(env.SUB2API_MANAGED_API_BASE_URL ?? '') }
  catch { throw new Error('managed_core_not_configured') }
  if (!['test', 'live'].includes(environment ?? '') || !instanceId || !/^[a-zA-Z0-9_-]{3,100}$/.test(instanceId) ||
      !adminKey || /[\r\n]/.test(adminKey) || !secret || secret.length < 32 ||
      !Number.isSafeInteger(groupId) || groupId < 1 ||
      !Number.isSafeInteger(maxRequestCostMicroUsd) || maxRequestCostMicroUsd < 1 || maxRequestCostMicroUsd > 1_000_000_000 ||
      url.username || url.password || url.hash || url.search ||
      !['/api/v1', '/api/v1/'].includes(url.pathname) ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)))) {
    throw new Error('managed_core_not_configured')
  }
  // Sandbox uses a dedicated loopback port and separately provisioned, egress-
  // isolated containers. Never permit test money on the existing 8088 core.
  if (environment === 'test' && (env.SUB2API_MANAGED_SANDBOX !== 'isolated' ||
      !instanceId.startsWith('sandbox-') || url.hostname !== '127.0.0.1' || url.port !== '8091')) {
    throw new Error('managed_core_test_target_forbidden')
  }
  return { instanceId, environment: environment as 'test' | 'live', origin: url.origin, adminKey, secret, groupId,
    maxRequestCostMicroUsd }
}

export function sealManagedSecret(value: string, scope: string, config: ManagedCoreConfig) {
  const key = createHash('sha256').update(`wheelrouter-managed:v1\0${config.secret}`).digest()
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from(`${config.instanceId}:${config.environment}:${scope}`))
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), encrypted].map(part => part.toString('base64url')).join('.')
}

export function openManagedSecret(value: string, scope: string, config: ManagedCoreConfig) {
  try {
    const [iv, tag, encrypted, extra] = value.split('.')
    if (!iv || !tag || !encrypted || extra) throw new Error()
    const key = createHash('sha256').update(`wheelrouter-managed:v1\0${config.secret}`).digest()
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'))
    decipher.setAAD(Buffer.from(`${config.instanceId}:${config.environment}:${scope}`))
    decipher.setAuthTag(Buffer.from(tag, 'base64url'))
    return Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64url')), decipher.final()]).toString('utf8')
  } catch { throw new Error('managed_core_secret_unavailable') }
}

export class ManagedCoreError extends Error {
  constructor(public readonly status: number) { super('managed_core_request_failed') }
}

export type NativeUser = { id: number; email: string; role: string; status: string; balance: number }
export type NativeKey = { id: number; user_id: number; group_id: number; key: string; name: string; status: string }
export type NativeBalanceAdjustment = {
  id: number
  notes: string
  status: string
  type: string
  used_by?: number
  value: number
}

export function createManagedCoreClient(config: ManagedCoreConfig, transport: typeof fetch = fetch) {
  async function request<T>(path: string, options: { method?: string; body?: unknown; token?: string; anonymous?: boolean; idempotencyKey?: string } = {}): Promise<T> {
    // Only internal, fixed API paths reach this adapter, never client-provided URLs.
    if (!path.startsWith('/') || path.startsWith('//') || path.includes('..')) throw new Error('managed_core_invalid_path')
    const headers: Record<string, string> = { 'content-type': 'application/json' }
    if (options.token) headers.authorization = `Bearer ${options.token}`
    else if (!options.anonymous) headers['x-api-key'] = config.adminKey
    if (options.idempotencyKey) {
      if (options.idempotencyKey.length > 128 || /[\r\n]/.test(options.idempotencyKey)) {
        throw new Error('managed_core_invalid_idempotency_key')
      }
      headers['idempotency-key'] = options.idempotencyKey
    }
    let response: Response
    try {
      response = await transport(`${config.origin}/api/v1${path}`, {
        method: options.method ?? 'GET', headers, redirect: 'error',
        signal: AbortSignal.timeout(10_000),
        ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      })
    } catch { throw new ManagedCoreError(502) }
    if (!response.ok) throw new ManagedCoreError(response.status)
    const envelope = await response.json() as { code?: number; data?: T }
    if (envelope.code !== 0 || envelope.data === undefined) throw new ManagedCoreError(502)
    return envelope.data
  }

  async function findBalanceAdjustment(input: {
    amountMicroUsd: number
    notes: string
    operation: 'add' | 'subtract'
    userId: number
  }) {
    const expected = input.operation === 'subtract' ? -input.amountMicroUsd : input.amountMicroUsd
    for (let page = 1; page <= 100; page++) {
      const result = await request<{ items: NativeBalanceAdjustment[]; total: number }>(
        `/admin/users/${input.userId}/balance-history?type=admin_balance&page=${page}&page_size=100`,
      )
      if (!Array.isArray(result.items) || !Number.isSafeInteger(result.total)) throw new ManagedCoreError(502)
      const matches = result.items.filter(candidate => candidate.notes === input.notes)
      if (matches.length > 1) throw new Error('managed_core_adjustment_duplicate')
      const found = matches[0]
      if (found) {
        const valueMicroUsd = Math.round(found.value * 1_000_000)
        if (found.type !== 'admin_balance' || found.status !== 'used' || found.used_by !== input.userId ||
            !Number.isSafeInteger(valueMicroUsd) || valueMicroUsd !== expected) {
          throw new Error('managed_core_adjustment_mismatch')
        }
        return found
      }
      if (page * 100 >= result.total) return undefined
    }
    throw new Error('managed_core_adjustment_inventory_limit')
  }

  return {
    request,
    findBalanceAdjustment,
    async adjustBalance(input: {
      amountMicroUsd: number
      idempotencyKey: string
      notes: string
      operation: 'add' | 'subtract'
      userId: number
    }) {
      if (!Number.isSafeInteger(input.userId) || input.userId < 1 ||
          !Number.isSafeInteger(input.amountMicroUsd) || input.amountMicroUsd <= 0 ||
          !input.notes || input.notes.length > 500 || /[\r\n]/.test(input.notes)) {
        throw new Error('managed_core_adjustment_invalid')
      }
      const existing = await findBalanceAdjustment(input)
      if (existing) return { recovered: true as const }
      try {
        const updated = await request<NativeUser>(`/admin/users/${input.userId}/balance`, {
          method: 'POST',
          idempotencyKey: input.idempotencyKey,
          body: {
            balance: input.amountMicroUsd / 1_000_000,
            operation: input.operation,
            notes: input.notes,
          },
        })
        if (updated.id !== input.userId || !Number.isFinite(updated.balance)) {
          throw new Error('managed_core_adjustment_mismatch')
        }
        return { recovered: false as const }
      } catch (error) {
        // If native committed and only the response was lost, its durable
        // admin_balance history is the proof. Never send a different amount.
        if (await findBalanceAdjustment(input)) return { recovered: true as const }
        throw error
      }
    },
    async findKey(userId: number, rawKey: string) {
      for (let page = 1; page <= 100; page++) {
        const result = await request<{ items: NativeKey[]; total: number }>(`/admin/users/${userId}/api-keys?page=${page}&page_size=100`)
        if (!Array.isArray(result.items) || !Number.isSafeInteger(result.total)) throw new ManagedCoreError(502)
        const key = result.items.find(candidate => candidate.key === rawKey)
        if (key) return key
        if (page * 100 >= result.total) return undefined
      }
      throw new Error('managed_core_key_inventory_limit')
    },
    async provision(input: { email: string; password: string; localUserId: string }) {
      // The caller commits the random email/password BEFORE this call. After a
      // crash or duplicate creation only proof of that password can adopt it.
      try {
        await request('/admin/users', { method: 'POST', body: {
          email: input.email, password: input.password, username: `WR ${input.localUserId}`,
          notes: `WheelRouter user ${input.localUserId}`, role: 'user', balance: 0,
          concurrency: 5, allowed_groups: [config.groupId], restrict_public_groups: true,
        } })
      } catch (error) {
        if (!(error instanceof ManagedCoreError) || ![409, 502, 504].includes(error.status)) throw error
      }
      const login = await request<{ access_token?: string; user?: NativeUser }>('/auth/login', {
        method: 'POST', anonymous: true, body: { email: input.email, password: input.password },
      })
      if (!login.access_token || !login.user || login.user.email !== input.email ||
          login.user.role !== 'user' || login.user.status !== 'active' || !Number.isSafeInteger(login.user.id) || login.user.id < 1) {
        throw new Error('managed_core_identity_mismatch')
      }
      return { user: login.user, token: login.access_token }
    },
    async login(input: { email: string; password: string; coreUserId: number }) {
      const result = await request<{ access_token?: string; user?: NativeUser }>('/auth/login', {
        method: 'POST', anonymous: true, body: { email: input.email, password: input.password },
      })
      if (!result.access_token || result.user?.id !== input.coreUserId || result.user.email !== input.email ||
          result.user.role !== 'user' || result.user.status !== 'active') throw new Error('managed_core_identity_mismatch')
      return result.access_token
    },
    async getUser(id: number, email: string) {
      const result = await request<NativeUser>(`/admin/users/${id}`)
      if (result.id !== id || result.email !== email || result.role !== 'user' || result.status !== 'active' ||
          !Number.isFinite(result.balance)) throw new Error('managed_core_identity_mismatch')
      return result
    },
  }
}

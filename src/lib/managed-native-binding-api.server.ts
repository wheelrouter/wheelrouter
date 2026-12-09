import { createHash, timingSafeEqual } from 'node:crypto'

import { readManagedNativeBindingConfig } from './managed-native-binding-config'
import { readManagedCoreConfig } from './sub2api-managed-client.server'
import {
  bindManagedNativeRequest,
  type ManagedNativeBindingInput,
} from './sub2api-managed-native-binding.server'

type Dependencies = {
  bind?: typeof bindManagedNativeRequest
  readBindingConfig?: typeof readManagedNativeBindingConfig
  readCoreConfig?: typeof readManagedCoreConfig
}

/** Authenticated operator endpoint. Responses intentionally omit all ids. */
export async function handleManagedNativeBindingRequest(request: Request, dependencies: Dependencies = {}) {
  const headers = { 'cache-control': 'private, no-store' }
  if (request.method !== 'POST') return Response.json({ error: 'method_not_allowed' }, { status: 405, headers })
  let operatorConfig: ReturnType<typeof readManagedNativeBindingConfig>
  let coreConfig: ReturnType<typeof readManagedCoreConfig>
  try {
    operatorConfig = (dependencies.readBindingConfig ?? readManagedNativeBindingConfig)()
    coreConfig = (dependencies.readCoreConfig ?? readManagedCoreConfig)()
  } catch {
    return Response.json({ error: 'managed_native_binding_unavailable' }, { status: 503, headers })
  }
  if (!operatorConfig.enabled) return Response.json({ error: 'not_found' }, { status: 404, headers })
  if (!isAuthorized(request.headers.get('authorization'), operatorConfig.secret)) {
    return Response.json({ error: 'unauthorized' }, { status: 401, headers })
  }
  if (!coreConfig) return Response.json({ error: 'managed_native_binding_unavailable' }, { status: 503, headers })
  let input: ManagedNativeBindingInput
  try {
    if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw new Error()
    const rawBody = await request.text()
    if (!rawBody || new TextEncoder().encode(rawBody).byteLength > 16_384) throw new Error()
    const body = JSON.parse(rawBody) as Record<string, unknown>
    input = {
      environment: body.environment as 'test' | 'live', generationId: body.generation_id as string,
      instanceId: body.instance_id as string, nativeKeyId: body.native_key_id as number,
      nativeRequestId: body.native_request_id as string, nativeUserId: body.native_user_id as number,
      wheelrouterRequestId: body.wheelrouter_request_id as string,
    }
  } catch {
    return Response.json({ error: 'invalid_request' }, { status: 400, headers })
  }
  try {
    const result = await (dependencies.bind ?? bindManagedNativeRequest)(input, coreConfig)
    return Response.json({ object: 'managed_native_binding', ...result }, {
      status: result.reconciliation === 'finalized' ? 200 : 202, headers,
    })
  } catch (error) {
    const code = error instanceof Error ? error.message : ''
    if (code === 'managed_native_binding_invalid') {
      return Response.json({ error: 'invalid_request' }, { status: 400, headers })
    }
    if (code.endsWith('_not_found')) {
      return Response.json({ error: 'native_receipt_not_found' }, { status: 404, headers })
    }
    if (code.endsWith('_conflict') || code.endsWith('_duplicate') || code.endsWith('_already_finalized') ||
        code.endsWith('_state_invalid') || code.endsWith('_ownership_mismatch') || code.endsWith('_target_mismatch')) {
      return Response.json({ error: 'managed_native_binding_conflict' }, { status: 409, headers })
    }
    return Response.json({ error: 'managed_native_binding_failed' }, { status: 503, headers })
  }
}

function isAuthorized(header: string | null, secret: string) {
  const presented = header?.startsWith('Bearer ') ? header.slice(7) : ''
  if (!presented) return false
  return timingSafeEqual(
    createHash('sha256').update(presented).digest(),
    createHash('sha256').update(secret).digest(),
  )
}

import { useEffect, useState } from 'react'
import { authClient } from '#/lib/auth-client'
import { parseCallableModelCatalogSnapshot } from '#/lib/ai/callable-model-catalog'
import { gatewayModels, type GatewayModel } from '#/lib/ai/models'
import { parseOpenRouterDiscoverySnapshot } from '#/lib/openrouter-discovery-catalog'
import { toDiscoveryChatPickerModels } from '#/lib/chat/discovery-chat-picker-models'

type CatalogState = {
  models: GatewayModel[]
  status: 'loading' | 'ready' | 'signed_out' | 'error'
}

const signedOutPreviewModels = gatewayModels.filter(
  (model) =>
    model.capabilities.input.some((modality) => modality === 'text') &&
    model.capabilities.output.some((modality) => modality === 'text'),
)

/** Account eligibility only; this catalog supplies no live verification evidence. */
export function useCallableModels(workspaceId?: string) {
  const { data: session, isPending } = authClient.useSession()
  const [state, setState] = useState<CatalogState>({
    models: [],
    status: 'loading',
  })
  const [discoveryModels, setDiscoveryModels] = useState<ReturnType<typeof toDiscoveryChatPickerModels>>([])
  const [revision, setRevision] = useState(0)
  const userId = session?.user.id

  useEffect(() => {
    const refresh = () => setRevision((value) => value + 1)
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void fetch('/api/discovery/models', {
      credentials: 'omit',
      cache: 'force-cache',
      headers: { accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status))
        return parseOpenRouterDiscoverySnapshot(await response.json())
      })
      .then((snapshot) => {
        setDiscoveryModels(toDiscoveryChatPickerModels(snapshot.models))
      })
      .catch(() => {
        if (!controller.signal.aborted) setDiscoveryModels([])
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (isPending) { setState({ models: [], status: 'loading' }); return }
    if (!userId) {
      setState({ models: signedOutPreviewModels, status: 'signed_out' })
      return
    }
    let cancelled = false
    const controller = new AbortController()
    setState({ models: [], status: 'loading' })
    const query = workspaceId
      ? `?workspace_id=${encodeURIComponent(workspaceId)}`
      : ''
    void fetch(`/api/models/callable${query}`, { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status))
        return parseCallableModelCatalogSnapshot(await response.json(), {
          expectedWorkspaceId: workspaceId,
        })
      })
      .then((snapshot) => {
        if (!cancelled) setState({
          models: snapshot.data.filter((model) => model.capabilities.input.includes('text') && model.capabilities.output.includes('text')),
          status: 'ready',
        })
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({
          models: [],
          status: error instanceof Error && error.message === '401' ? 'signed_out' : 'error',
        })
      })
    return () => { cancelled = true; controller.abort() }
  }, [userId, isPending, revision, workspaceId])

  return {
    ...state,
    discoveryModels,
    refresh: () => setRevision((value) => value + 1),
  }
}

import { useCallback, useEffect, useMemo, useState } from 'react'

export type ChatRuntimeSettings = {
  chat_memory: {
    cross_room_recall: false
    enabled: boolean
    max_context_messages: number
    max_stored_messages_per_room: number
    persisted_room_history: true
  }
  object: 'chat.runtime_settings'
  scope: { can_write: boolean; id: string; role: string; type: 'user' | 'workspace' }
  server_tools: {
    data: Array<{
      enabled: boolean
      id: string
      status: 'available' | 'unavailable'
      unavailable_reason: string | null
    }>
  }
}

const fallback: ChatRuntimeSettings = {
  chat_memory: {
    cross_room_recall: false,
    enabled: true,
    max_context_messages: 8,
    max_stored_messages_per_room: 80,
    persisted_room_history: true,
  },
  object: 'chat.runtime_settings',
  scope: { can_write: false, id: '', role: 'member', type: 'user' },
  server_tools: { data: [] },
}

export function useChatRuntimeSettings(workspaceId?: string) {
  const [settings, setSettings] = useState<ChatRuntimeSettings>(fallback)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const query = useMemo(
    () => workspaceId ? `?workspace_id=${encodeURIComponent(workspaceId)}` : '',
    [workspaceId],
  )

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    void fetch(`/api/chat/settings${query}`, {
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`chat_settings_${response.status}`)
        return response.json()
      })
      .then((next: unknown) => {
        if (!isChatRuntimeSettings(next)) throw new Error('chat_settings_invalid')
        if (!controller.signal.aborted) setSettings(next)
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'chat_settings_failed')
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [query])

  const update = useCallback(async (patch: Record<string, unknown>) => {
    setSaving(true)
    setError(null)
    try {
      const response = await fetch(`/api/chat/settings${query}`, {
        body: JSON.stringify(patch),
        credentials: 'same-origin',
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        method: 'PUT',
      })
      if (!response.ok) throw new Error(`chat_settings_${response.status}`)
      const next: unknown = await response.json()
      if (!isChatRuntimeSettings(next)) throw new Error('chat_settings_invalid')
      setSettings(next)
      return next
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'chat_settings_failed')
      return undefined
    } finally {
      setSaving(false)
    }
  }, [query])

  const datetime = settings.server_tools.data.find((tool) => tool.id === 'openrouter:datetime')
  const setServerToolEnabled = (id: string, enabled: boolean) =>
    update({ server_tools: { [id]: enabled } })
  return {
    canWrite: settings.scope.can_write,
    datetimeEnabled: datetime?.enabled === true,
    error,
    loading,
    memoryEnabled: settings.chat_memory.enabled,
    memoryMaxMessages: settings.chat_memory.max_context_messages,
    saving,
    serverTools: settings.server_tools.data,
    setDatetimeEnabled: (enabled: boolean) => setServerToolEnabled('openrouter:datetime', enabled),
    setServerToolEnabled,
    setMemory: (enabled: boolean, maxContextMessages: number) => update({ chat_memory: { enabled, max_context_messages: maxContextMessages } }),
  }
}

function isChatRuntimeSettings(value: unknown): value is ChatRuntimeSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const input = value as Partial<ChatRuntimeSettings>
  return input.object === 'chat.runtime_settings'
    && Boolean(input.scope && typeof input.scope.can_write === 'boolean')
    && Boolean(input.chat_memory && typeof input.chat_memory.enabled === 'boolean'
      && typeof input.chat_memory.max_context_messages === 'number')
    && Array.isArray(input.server_tools?.data)
}

import { useEffect, useState } from 'react'

function readPins(storageKey: string | undefined): string[] {
  if (!storageKey) return []
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? '[]')
    if (!Array.isArray(value)) return []
    return [...new Set(value.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length < 512))].slice(0, 200)
  } catch { return [] }
}
/** Persistence is enabled only with an explicit user/workspace-scoped key. */
export function useModelPickerPins(storageKey: string | undefined) {
  const [state, setState] = useState<{ key: string | undefined; ids: string[] }>({ key: undefined, ids: [] })
  const ids = state.key === storageKey ? state.ids : []
  useEffect(() => {
    setState({ key: storageKey, ids: readPins(storageKey) })
    const sync = (event: StorageEvent) => { if (storageKey && event.key === storageKey) setState({ key: storageKey, ids: readPins(storageKey) }) }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [storageKey])
  function toggle(id: string) {
    const next = ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id].slice(-200)
    setState({ key: storageKey, ids: next })
    if (storageKey) {
      try { window.localStorage.setItem(storageKey, JSON.stringify(next)) } catch { /* Keep this session usable when storage is unavailable. */ }
    }
  }
  return { ids, toggle }
}

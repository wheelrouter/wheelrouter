import { useEffect, useRef, useState } from 'react'
import { FileText, RefreshCw, Upload } from 'lucide-react'
import { useI18n } from '#/lib/i18n'
import { workspaceFilesCopy, type WorkspaceFileItem, type WorkspaceFileKey, type WorkspaceFilesResponse } from '#/lib/workspace-files-copy'
import './workspace-files-panel.css'

type Props = { workspaceId: string; onOpenKeys: () => void }
export function WorkspaceFilesPanel(props: Props) {
  return <WorkspaceFilesScope key={props.workspaceId} {...props} />
}

function WorkspaceFilesScope({ workspaceId, onOpenKeys }: Props) {
  const { locale } = useI18n()
  const copy = workspaceFilesCopy[locale]
  const [keys, setKeys] = useState<WorkspaceFileKey[] | null>(null)
  const [keyId, setKeyId] = useState('')
  const [failed, setFailed] = useState(false)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setKeys(null)
    setKeyId('')
    setFailed(false)
    void readFiles(workspaceId, '', undefined, controller.signal).then(result => {
      if (controller.signal.aborted) return
      setKeys(result.keys)
      setKeyId(result.keys[0]?.id ?? '')
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [workspaceId, reload])
  return <section className="api-key-panel workspace-files-panel">
    <div className="dashboard-page-header"><h1 className="dashboard-page-title">{copy.title} <span className="nav-beta-tag">Beta</span></h1><button type="button" className="or-configure-btn" aria-label={copy.refresh} onClick={() => setReload(value => value + 1)}><RefreshCw size={16} /></button></div>
    <p className="workspace-capability-note">{copy.scope}</p>
    {failed && <p role="alert">{copy.error}</p>}
    {!failed && keys === null && <p role="status">{copy.loading}</p>}
    {keys?.length === 0 && <div className="workspace-empty-card"><FileText size={26} /><p>{copy.noKeys}</p><button type="button" className="dashboard-keys-new-btn" onClick={onOpenKeys}>{copy.keys}</button></div>}
    {keys && keys.length > 0 && <><label>{copy.key} <select aria-label={copy.key} value={keyId} onChange={event => setKeyId(event.target.value)}>{keys.map(key => <option key={key.id} value={key.id}>{key.name}</option>)}</select></label>
      {keyId && <WorkspaceKeyFiles key={keyId} workspaceId={workspaceId} keyId={keyId} />}</>}
  </section>
}

function WorkspaceKeyFiles({ workspaceId, keyId }: { workspaceId: string; keyId: string }) {
  const { locale } = useI18n()
  const copy = workspaceFilesCopy[locale]
  const [files, setFiles] = useState<WorkspaceFileItem[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busyMethod, setBusyMethod] = useState<'POST' | 'DELETE' | null>(null)
  const busy = busyMethod !== null
  const [error, setError] = useState('')
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)
  const [chosenFile, setChosenFile] = useState<File | null>(null)
  const alive = useRef(true)
  const requestVersion = useRef(0)
  const input = useRef<HTMLInputElement>(null)
  async function load(next?: string) {
    const version = ++requestVersion.current
    setLoading(true)
    setError('')
    try {
      const result = await readFiles(workspaceId, keyId, next)
      if (!alive.current || version !== requestVersion.current) return
      setFiles(previous => next ? [...previous, ...result.files] : result.files)
      setCursor(result.cursor)
      setHasMore(result.hasMore)
    } catch {
      if (alive.current && version === requestVersion.current) { setFiles([]); setHasMore(false); setError(copy.error) }
    } finally {
      if (alive.current && version === requestVersion.current) setLoading(false)
    }
  }
  useEffect(() => {
    alive.current = true
    void load()
    return () => { alive.current = false; requestVersion.current++ }
  }, [workspaceId, keyId])
  async function mutate(method: 'POST' | 'DELETE', body: BodyInit, headers?: HeadersInit) {
    setBusyMethod(method)
    setError('')
    try {
      const response = await fetch('/api/workspace-files', { method, body, headers, credentials: 'same-origin' })
      if (!response.ok) throw new Error('files_failed')
      if (!alive.current) return
      setPendingDelete(null)
      setChosenFile(null)
      if (input.current) input.current.value = ''
      await load()
    } catch { if (alive.current) setError(copy.error) }
    finally { if (alive.current) setBusyMethod(null) }
  }
  function upload() {
    if (!chosenFile) return
    if (chosenFile.size > 100 * 1024 * 1024) { setError(copy.tooLarge); return }
    const body = new FormData()
    body.set('file', chosenFile)
    body.set('workspace_id', workspaceId)
    body.set('key_id', keyId)
    void mutate('POST', body)
  }
  return <div>
    <div className="workspace-inline-actions" style={{ margin: '16px 0' }}><input ref={input} type="file" aria-label={copy.choose} disabled={busy} onChange={event => setChosenFile(event.target.files?.[0] ?? null)} /><button className="dashboard-keys-new-btn" type="button" disabled={!chosenFile || busy} onClick={upload}><Upload size={15} />{busyMethod === 'POST' ? copy.uploading : copy.upload}</button></div>
    {error && <p role="alert">{error}</p>}
    {loading && <p role="status">{copy.loading}</p>}
    {!loading && !error && files.length === 0 && <div className="workspace-empty-card"><FileText size={26} /><p>{copy.empty}</p></div>}
    {files.length > 0 && <div style={{ overflowX: 'auto' }}><table className="workspace-files-table"><thead><tr><th>{copy.filename}</th><th>{copy.size}</th><th>{copy.created}</th><th /></tr></thead><tbody>{files.map(file => <tr key={file.id}><td>{file.filename}</td><td>{file.sizeBytes.toLocaleString(locale)} B</td><td>{new Date(file.createdAt).toLocaleString(locale)}</td><td>{pendingDelete === file.id ? <><button type="button" disabled={busy} onClick={() => void mutate('DELETE', JSON.stringify({ workspace_id: workspaceId, key_id: keyId, file_id: file.id }), { 'content-type': 'application/json' })}>{copy.confirm}</button><button type="button" disabled={busy} onClick={() => setPendingDelete(null)}>{copy.cancel}</button></> : <button type="button" disabled={busy} onClick={() => setPendingDelete(file.id)}>{copy.delete}</button>}</td></tr>)}</tbody></table></div>}
    {hasMore && cursor && <button type="button" className="or-configure-btn" disabled={loading || busy} onClick={() => void load(cursor)}>{copy.more}</button>}
  </div>
}

async function readFiles(workspaceId: string, keyId: string, cursor?: string, signal?: AbortSignal): Promise<WorkspaceFilesResponse> {
  const query = new URLSearchParams({ workspace_id: workspaceId })
  if (keyId) query.set('key_id', keyId)
  if (cursor) query.set('cursor', cursor)
  const response = await fetch(`/api/workspace-files?${query}`, { signal, credentials: 'same-origin' })
  if (!response.ok) throw new Error('files_failed')
  return response.json()
}

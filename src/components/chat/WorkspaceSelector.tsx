import { useEffect, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { listWorkspaces } from '#/lib/workspaces'
import { useI18n } from '#/lib/i18n'

export function ChatWorkspaceSelector({
  workspaceId,
  userId,
  disabled,
  onResolvedWorkspaceIdChange,
}: {
  workspaceId?: string
  userId?: string
  disabled: boolean
  onResolvedWorkspaceIdChange?: (workspaceId?: string) => void
}) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [rows, setRows] = useState<
    Awaited<ReturnType<typeof listWorkspaces>>['data']
  >([])
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let cancelled = false
    setRows([])
    setFailed(false)
    if (userId)
      void listWorkspaces()
        .then((result) => {
          if (!cancelled) setRows(result.data)
        })
        .catch(() => {
          if (!cancelled) setFailed(true)
        })
    return () => {
      cancelled = true
    }
  }, [userId])
  const defaultRow = rows.find((row) => row.slug === 'default')
  const selectedId = workspaceId ?? defaultRow?.id ?? ''
  useEffect(() => {
    onResolvedWorkspaceIdChange?.(selectedId || undefined)
  }, [onResolvedWorkspaceIdChange, selectedId])
  return (
    <div className="chat-workspace-picker">
      <span className="chat-workspace-avatar">
        {(rows.find((row) => row.id === selectedId)?.name ?? 'D')[0]}
      </span>
      <select
        aria-label={t('chatReference.switchWorkspace')}
        disabled={disabled || !rows.length}
        value={selectedId}
        onChange={(event) =>
          void navigate({
            to: '/chat',
            search: {
              workspace_id:
                event.target.value === defaultRow?.id
                  ? undefined
                  : event.target.value || undefined,
            },
          })
        }
      >
        {!rows.length && (
          <option value="">{t('chatReference.defaultWorkspace')}</option>
        )}
        {rows.map((row) => (
          <option key={row.id} value={row.id}>
            {row.slug === 'default'
              ? t('chatReference.defaultWorkspace')
              : row.name}
          </option>
        ))}
      </select>
      {failed && (
        <span role="alert" title={t('chatReference.workspaceError')}>
          !
        </span>
      )}
    </div>
  )
}

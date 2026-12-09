import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, ArrowDown, ArrowUp, ChartNoAxesColumnIncreasing, Check, Copy, Flag, GitBranch, MoreVertical, Pencil, RefreshCw, Trash2 } from 'lucide-react'

import { useI18n } from '#/lib/i18n'
import { Markdown } from '#/components/chat/Markdown'
import type { ChatToolCall } from '#/lib/chat/tool-calls'
import { chatErrorSummary } from '#/lib/chat/error-presentation'
import { ChatModelIcon } from './ChatModelIcon'
import './message-bubble.css'

export type MessageBubbleProps = {
  role: 'assistant' | 'system' | 'user'
  content: string
  modelId?: string
  modelName?: string
  totalTokens?: number
  generationId?: string
  modelColor?: string
  timestamp: string
  toolCalls?: Array<ChatToolCall>
  status?: 'error' | 'pending' | 'sent'
  messageId: string
  /** When set, the action bar shows a Regenerate button (last reply only). */
  onRegenerate?: () => void
  onEdit?: (content: string) => void
  onDelete?: () => void
  onBranch?: () => void
  actionsDisabled?: boolean
}

function formatChatTimestamp(value: string, locale: string) {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return ''
  }

  return date.toLocaleString(locale)
}

export function MessageBubble({
  role,
  content,
  modelId,
  modelName,
  totalTokens,
  generationId,
  timestamp,
  status,
  messageId,
  onRegenerate,
  onEdit,
  onDelete,
  onBranch,
  actionsDisabled = false,
  toolCalls = [],
}: MessageBubbleProps) {
  const { t, locale } = useI18n()
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [metadataOpen, setMetadataOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(content)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const startRef = useRef<HTMLElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const disabled = actionsDisabled || status === 'pending'

  useEffect(() => () => clearTimeout(copyTimer.current), [])
  useEffect(() => {
    if (!menuOpen) return
    function outside(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        menuRef.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [menuOpen])

  const isAssistant = role === 'assistant' || role === 'system'

  async function copyMessage() {
    const copyPayload =
      content ||
      JSON.stringify(
        toolCalls.map((toolCall) => ({
          function: toolCall.function,
          id: toolCall.id,
          type: toolCall.type,
        })),
        null,
        2,
      )

    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(copyPayload)
      setCopyFailed(false)
      setCopied(true)
      clearTimeout(copyTimer.current)
      copyTimer.current = setTimeout(() => setCopied(false), 1500)
    } catch { setCopyFailed(true) }
  }

  return (
    <article
      className={`chat-message-turn ${role} ${status ?? ''}`}
      ref={startRef}
      data-chat-message-role={role}
      key={messageId}
    >
      <div className={`chat-response-card ${role}`}>
      {isAssistant ? <header className="chat-response-header">
        <ChatModelIcon model={{ id: modelId ?? 'WheelRouter' }} size={22} />
        <strong data-chat-message-model={modelId ?? 'WheelRouter'} title={modelId}>
          {modelName ?? modelId ?? 'WheelRouter'}
        </strong>
        {status === 'pending' || status === 'error' ? (
          <span
            className="chat-message-status"
            data-chat-message-status={status}
            role="status"
          >
            {status === 'pending' ? <span aria-hidden="true" className="chat-message-status-dot" /> : <AlertTriangle aria-hidden="true" size={13} />}
            {status === 'pending' ? t('chat.assistantStreaming') : t('chat.requestFailed')}
          </span>
        ) : null}
        <button className="chat-turn-icon" type="button" aria-label={t('chat.jumpToEnd')} title={t('chat.jumpToEnd')} onClick={() => endRef.current?.scrollIntoView({ block: 'nearest' })}><ArrowDown size={18}/></button>
      </header> : null}
      <div className="chat-response-body">
      {editing ? <form className="chat-message-editor" onSubmit={(event) => { event.preventDefault(); if (!disabled && draft.trim()) { onEdit?.(draft); setEditing(false) } }}>
        <textarea aria-label={t('chat.editMessage')} value={draft} onChange={(event) => setDraft(event.target.value)} autoFocus />
        <div><button type="button" onClick={() => setEditing(false)}>{t('chat.messageCancel')}</button><button type="submit" disabled={disabled || !draft.trim()}>{t('chat.messageSave')}</button></div>
      </form> : <>

      {/* Assistant/system replies render markdown; user input stays verbatim. */}
      {isAssistant && status === 'error' ? (
        <>
          <div className="chat-message-error" role="alert">
            <AlertTriangle size={18} />
            <span>{chatErrorSummary(content, t)}</span>
          </div>
          <details className="chat-message-error-details">
            <summary>{t('chat.consumerFailureDetails')}</summary>
            <pre>{content}</pre>
          </details>
        </>
      ) : isAssistant && content ? (
        <Markdown content={content} />
      ) : content ? (
        <p className="chat-bubble-text">{content}</p>
      ) : null}

      {toolCalls.length > 0 ? (
        <div
          aria-label="Requested tool calls"
          className="chat-tool-calls"
          data-chat-tool-calls="requested"
        >
          {toolCalls.map((toolCall) => (
            <section
              aria-labelledby={`chat-tool-call-${messageId}-${toolCall.index}`}
              data-chat-tool-call={toolCall.id}
              data-tool-status="requested"
              key={`${toolCall.id}-${toolCall.index}`}
            >
              <strong
                id={`chat-tool-call-${messageId}-${toolCall.index}`}
              >
                {toolCall.function.name}
              </strong>
              <span role="status">Requested</span>
              <details>
                <summary>Arguments</summary>
                <pre
                  aria-label={`${toolCall.function.name} tool arguments`}
                  tabIndex={0}
                >
                  {formatToolArguments(toolCall.function.arguments)}
                </pre>
              </details>
            </section>
          ))}
        </div>
      ) : null}
      </>}
      </div>
      </div>

      {(content || toolCalls.length > 0) && status !== 'pending' ? (
        <footer className="chat-turn-footer" ref={endRef}>
        <div className="chat-turn-actions" data-chat-message-actions="true">
          {onRegenerate ? <button aria-label={t('chat.regenerate')} title={t('chat.regenerate')} className="chat-turn-icon" data-chat-message-regenerate="true" disabled={disabled} onClick={onRegenerate} type="button"><RefreshCw size={16}/></button> : null}
          <button
            aria-label={t('chat.copyMessage')}
            title={copied ? t('chat.copied') : t('chat.copyMessage')}
            className="chat-turn-icon"
            data-chat-message-copy="true"
            onClick={copyMessage}
            type="button"
          >
            {copied ? <Check size={16} /> : <Copy size={16} />}
          </button>
          {onEdit ? <button className="chat-turn-icon" type="button" aria-label={t('chat.editMessage')} title={t('chat.editMessage')} disabled={disabled} onClick={() => { setDraft(content); setEditing(true) }}><Pencil size={16}/></button> : null}
          {onDelete ? <button className="chat-turn-icon" type="button" aria-label={t('chat.deleteMessage')} title={t('chat.deleteMessage')} disabled={disabled} onClick={() => setConfirmDelete(true)}><Trash2 size={16}/></button> : null}
          {onBranch ? <button className="chat-turn-icon" type="button" aria-label={t('chat.branchFromHere')} title={t('chat.branchFromHere')} disabled={disabled} onClick={onBranch}><GitBranch size={16}/></button> : null}
          <div className="chat-turn-overflow" ref={menuRef}>
            <button className="chat-turn-icon" type="button" aria-label={t('chat.messageMore')} title={t('chat.messageMore')} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><MoreVertical size={17}/></button>
            {menuOpen ? <div className="chat-turn-menu">
              <time dateTime={timestamp}>{formatChatTimestamp(timestamp, locale)}</time>
              <button type="button" onClick={() => { setMetadataOpen(!metadataOpen); setMenuOpen(false) }}><ChartNoAxesColumnIncreasing size={17}/>{t('chat.messageMetadata')}</button>
              <a href="/support"><Flag size={17}/>{t('chat.reportFeedback')}</a>
            </div> : null}
          </div>
          <span className="chat-turn-action-divider" />
          <button className="chat-turn-icon" type="button" aria-label={t('chat.jumpToStart')} title={t('chat.jumpToStart')} onClick={() => startRef.current?.scrollIntoView({ block: 'start' })}><ArrowUp size={17}/></button>
        </div>
        {isAssistant && totalTokens !== undefined ? <button type="button" className="chat-turn-usage" onClick={() => setMetadataOpen(!metadataOpen)} aria-label={t('chat.messageMetadata')}>{totalTokens.toLocaleString()} tok</button> : null}
        </footer>
      ) : null}
      {copyFailed ? <p role="status" className="chat-turn-notice">{t('chat.messageCopyFailed')}</p> : null}
      {confirmDelete ? <div className="chat-message-delete-confirm" role="group" aria-label={t('chat.deleteMessage')}><p>{t('chat.messageDeleteConfirm')}</p><button type="button" onClick={() => setConfirmDelete(false)}>{t('chat.messageCancel')}</button><button type="button" disabled={disabled} onClick={() => { onDelete?.(); setConfirmDelete(false) }}>{t('chat.deleteMessage')}</button></div> : null}
      {metadataOpen ? <section className="chat-message-metadata" aria-label={t('chat.messageMetadata')}>
        <header><strong>{t('chat.messageMetadata')}</strong><button type="button" onClick={() => setMetadataOpen(false)}>{t('chat.messageClose')}</button></header>
        <dl><dt>{t('chat.messageModel')}</dt><dd>{modelId ?? t('chat.you')}</dd><dt>{t('chat.messageCreated')}</dt><dd>{formatChatTimestamp(timestamp, locale)}</dd><dt>{t('chat.messageTokens')}</dt><dd>{totalTokens ?? t('chat.messageUnavailable')}</dd></dl>
        {generationId ? <a href={`/dashboard?generation=${encodeURIComponent(generationId)}#usage`}>{t('chat.messageViewUsage')}</a> : null}
      </section> : null}
    </article>
  )
}

function formatToolArguments(value: string) {
  try {
    return JSON.stringify(JSON.parse(value) as unknown, null, 2)
  } catch {
    return value
  }
}

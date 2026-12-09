import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode, Ref } from 'react'
import {
  ArrowUp,
  ChevronRight,
  Clock3,
  Cpu,
  ExternalLink,
  FileBox,
  FolderOpen,
  Globe2,
  Image,
  Lightbulb,
  Link2,
  MessageCircle,
  Mic,
  Paperclip,
  Plus,
  RotateCcw,
  Settings2,
  Sparkles,
  Square,
  TerminalSquare,
  Wrench,
  X,
} from 'lucide-react'

import { useI18n } from '#/lib/i18n'
import {
  ChatAttachmentError,
  readChatAttachments,
  type ChatAttachment,
  type ChatAttachmentKind,
} from '#/lib/chat/chat-attachments'
import { WorkspaceFilePicker } from '#/components/chat/WorkspaceFilePicker'

export type ComposerProps = {
  inputRef?: Ref<HTMLTextAreaElement>
  value: string
  onChange: (v: string) => void
  onSend: () => void
  onStop: () => void
  sending: boolean
  disabled?: boolean
  balanceLabel: string
  costLabel: string | null
  onToggleParams: () => void
  onConfigureTools?: () => void
  paramsActive: boolean
  canRetry: boolean
  onRetry: () => void
  acceptedAttachmentKinds?: ChatAttachmentKind[]
  attachments?: ChatAttachment[]
  onAttachmentsChange?: (attachments: ChatAttachment[]) => void
  datetimeEnabled?: boolean
  onDatetimeEnabledChange?: (enabled: boolean) => void
  memoryEnabled?: boolean
  memoryMaxMessages?: number
  onMemoryChange?: (enabled: boolean, maxMessages: number) => void
  runtimeSettingsDisabled?: boolean
  workspaceId?: string
}

export function Composer({
  inputRef,
  value,
  onChange,
  onSend,
  onStop,
  sending,
  disabled = false,
  balanceLabel,
  costLabel,
  onToggleParams,
  onConfigureTools,
  paramsActive,
  canRetry,
  onRetry,
  acceptedAttachmentKinds = [],
  attachments = [],
  onAttachmentsChange,
  datetimeEnabled = false,
  onDatetimeEnabledChange,
  memoryEnabled = true,
  memoryMaxMessages = 8,
  onMemoryChange,
  runtimeSettingsDisabled = false,
  workspaceId,
}: ComposerProps) {
  const { t } = useI18n()
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const composerRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const plusMenuId = useId()
  const toolsPanelId = useId()
  const [openPanel, setOpenPanel] = useState<'memory' | 'plus' | 'tools' | 'workspace' | null>(null)
  const [attachmentError, setAttachmentError] = useState<string | null>(null)
  const [isReadingAttachments, setIsReadingAttachments] = useState(false)

  useEffect(() => {
    function closeMenus(event: PointerEvent) {
      if (!composerRef.current?.contains(event.target as Node)) {
        setOpenPanel(null)
      }
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpenPanel(null)
    }
    document.addEventListener('pointerdown', closeMenus)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeMenus)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [])

  // Auto-expand textarea height with content
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 320)}px`
  }, [value])

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault()
      if (!disabled && !sending) onSend()
    }
  }

  async function handleAttachmentFiles(files: FileList | null) {
    if (!files?.length || !onAttachmentsChange) return
    setAttachmentError(null)
    setIsReadingAttachments(true)
    try {
      const added = await readChatAttachments([...files], {
        existing: attachments,
      })
      onAttachmentsChange([...attachments, ...added])
    } catch (error) {
      const code = error instanceof ChatAttachmentError
        ? error.code
        : 'attachment_read_failed'
      setAttachmentError(t(`chat.${code}`))
    } finally {
      setIsReadingAttachments(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  return (
    <div className="chat-composer-box" data-chat-composer ref={composerRef}>
      {/* Message textarea — auto-expands via useEffect */}
      <textarea
        ref={(element) => {
          textareaRef.current = element
          if (typeof inputRef === 'function') inputRef(element)
          else if (inputRef) inputRef.current = element
        }}
        className="chat-composer-textarea"
        rows={1}
        style={{ minHeight: '28px', maxHeight: '160px' }}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={t('chatReference.ask')}
        aria-label={t('chatReference.ask')}
        value={value}
      />

      <input
        aria-label={t('chat.attachFiles')}
        className="chat-attachment-input"
        data-chat-attachment-input
        multiple
        onChange={(event) => void handleAttachmentFiles(event.target.files)}
        ref={fileInputRef}
        tabIndex={-1}
        type="file"
      />
      {attachments.length > 0 || isReadingAttachments ? (
        <div aria-label={t('chat.attachments')} className="chat-attachment-list">
          {attachments.map((attachment) => (
            <div className="chat-attachment-chip" data-chat-attachment={attachment.kind} key={attachment.id}>
              {attachment.kind === 'image' ? <Image aria-hidden="true" size={16} /> : <FileBox aria-hidden="true" size={16} />}
              <span>
                <strong title={attachment.filename}>{attachment.filename}</strong>
                <small>{formatFileSize(attachment.sizeBytes)} · {t('chat.attachmentReady')}</small>
              </span>
              <button
                aria-label={`${t('chat.removeAttachment')} ${attachment.filename}`}
                onClick={() => onAttachmentsChange?.(attachments.filter((item) => item.id !== attachment.id))}
                type="button"
              >
                <X aria-hidden="true" size={14} />
              </button>
            </div>
          ))}
          {isReadingAttachments ? <span className="chat-attachment-reading">{t('chat.attachmentReading')}</span> : null}
        </div>
      ) : null}
      {attachmentError ? <p className="chat-attachment-error" role="alert">{attachmentError}</p> : null}

      {/* Bottom toolbar */}
      <div className="chat-composer-toolbar">
        <div className="chat-composer-toolbar-left">
          <button
            aria-controls={plusMenuId}
            aria-expanded={openPanel === 'plus'}
            aria-haspopup="menu"
            aria-label={t('chat.addContent')}
            className="chat-icon-button"
            data-chat-attach
            onClick={() =>
              setOpenPanel((current) => (current === 'plus' ? null : 'plus'))
            }
            type="button"
          >
            <Plus size={20} />
          </button>

          {openPanel === 'plus' ? (
            <div
              aria-label={t('chat.addContent')}
              className="chat-composer-popover chat-add-menu"
              id={plusMenuId}
              role="menu"
            >
              <button
                aria-disabled={!onAttachmentsChange}
                disabled={!onAttachmentsChange || isReadingAttachments}
                onClick={() => {
                  setOpenPanel(null)
                  fileInputRef.current?.click()
                }}
                role="menuitem"
                type="button"
              >
                <Paperclip aria-hidden="true" size={18} />
                <span>
                  <strong>{t('chat.attachFiles')}</strong>
                  <small>{t('chat.attachmentLimits')}</small>
                </span>
              </button>
              <button aria-disabled="true" disabled role="menuitem" type="button">
                <Image aria-hidden="true" size={18} />
                <span>
                  <strong>{t('chat.generateImage')}</strong>
                  <small>{t('chat.featureUnavailable')}</small>
                </span>
              </button>
              <button aria-disabled="true" disabled role="menuitem" type="button">
                <FileBox aria-hidden="true" size={18} />
                <span>
                  <strong>{t('chat.createArtifactMenu')}</strong>
                  <small>{t('chat.featureUnavailable')}</small>
                </span>
                <ChevronRight aria-hidden="true" size={16} />
              </button>
            </div>
          ) : null}

          <button
            aria-controls={toolsPanelId}
            aria-expanded={openPanel === 'tools'}
            aria-haspopup="dialog"
            aria-label={t('chat.serverTools')}
            className={`chat-tool-badge ${openPanel === 'tools' || paramsActive ? 'active' : ''}`}
            data-chat-params-toggle
            onClick={() =>
              setOpenPanel((current) => (current === 'tools' ? null : 'tools'))
            }
            type="button"
          >
            <Wrench size={18} />
          </button>

          {openPanel === 'tools' ? (
            <section
              aria-label={t('chat.serverTools')}
              className="chat-composer-popover chat-tools-panel"
              id={toolsPanelId}
              role="dialog"
            >
              <header>
                <a href="/docs/api-reference/tools">
                  {t('chat.serverTools')} <ExternalLink aria-hidden="true" size={14} />
                </a>
                <button
                  onClick={() => {
                    setOpenPanel(null)
                    ;(onConfigureTools ?? onToggleParams)()
                  }}
                  type="button"
                >
                  {t('chat.configure')} <Settings2 aria-hidden="true" size={14} />
                </button>
              </header>
              <ChatToolRow disabledLabel={t('chat.featureUnavailable')} enableLabel={t('chat.enableTool')} icon={<Globe2 size={18} />} label={t('chat.toolWebSearch')} openLabel={t('chat.openTool')} summary={t('chat.toolWebSearchBody')} />
              <ChatToolRow disabledLabel={t('chat.featureUnavailable')} enableLabel={t('chat.enableTool')} icon={<Link2 size={18} />} label={t('chat.toolWebFetch')} openLabel={t('chat.openTool')} summary={t('chat.toolWebFetchBody')} />
              <ChatToolRow disabledLabel={t('chat.featureUnavailable')} enableLabel={t('chat.enableTool')} icon={<Image size={18} />} label={t('chat.toolImageGeneration')} openLabel={t('chat.openTool')} summary={t('chat.toolImageGenerationBody')} />
              <ChatToolRow
                available={!runtimeSettingsDisabled}
                disabledLabel={t('chat.featureUnavailable')}
                enabled={datetimeEnabled}
                enableLabel={t('chat.enableTool')}
                icon={<Clock3 size={18} />}
                label={t('chat.toolDatetime')}
                onToggle={() => onDatetimeEnabledChange?.(!datetimeEnabled)}
                openLabel={t('chat.openTool')}
                summary={t('chat.toolDatetimeBody')}
              />
              <ChatToolRow disabledLabel={t('chat.featureUnavailable')} enableLabel={t('chat.enableTool')} href="/fusion" icon={<Sparkles size={18} />} label={t('chat.toolFusion')} openLabel={t('chat.openTool')} summary={t('chat.toolFusionBody')} />
              <ChatToolRow disabledLabel={t('chat.featureUnavailable')} enableLabel={t('chat.enableTool')} icon={<Lightbulb size={18} />} label={t('chat.toolAdvisor')} openLabel={t('chat.openTool')} summary={t('chat.toolAdvisorBody')} />
              <ChatToolRow disabledLabel={t('chat.featureUnavailable')} enableLabel={t('chat.enableTool')} icon={<Cpu size={18} />} label={t('chat.toolSubagent')} openLabel={t('chat.openTool')} summary={t('chat.toolSubagentBody')} />
              <ChatToolRow disabledLabel={t('chat.featureUnavailable')} enableLabel={t('chat.enableTool')} icon={<TerminalSquare size={18} />} label={t('chat.toolShell')} openLabel={t('chat.openTool')} summary={t('chat.toolShellBody')} />
            </section>
          ) : null}

          <button
            aria-controls={`${toolsPanelId}-memory`}
            aria-expanded={openPanel === 'memory'}
            aria-label={t('chat.memory')}
            className={`chat-icon-button ${openPanel === 'memory' ? 'active' : ''}`}
            onClick={() => setOpenPanel((current) => current === 'memory' ? null : 'memory')}
            type="button"
          >
            <MessageCircle size={18} />
          </button>
          {openPanel === 'memory' ? (
            <section
              aria-label={t('chat.memory')}
              className="chat-composer-popover chat-memory-panel"
              id={`${toolsPanelId}-memory`}
              role="dialog"
            >
              <header>
                <strong>{t('chat.memory')}</strong>
                <button
                  aria-checked={memoryEnabled}
                  aria-label={t('chat.memoryToggle')}
                  className="chat-tool-switch"
                  disabled={runtimeSettingsDisabled}
                  onClick={() => onMemoryChange?.(!memoryEnabled, memoryMaxMessages)}
                  role="switch"
                  type="button"
                />
              </header>
              <input
                aria-label={t('chat.memoryMessages')}
                disabled={!memoryEnabled || runtimeSettingsDisabled}
                max={80}
                min={1}
                onChange={(event) => onMemoryChange?.(true, Number(event.target.value))}
                type="range"
                value={memoryMaxMessages}
              />
              <p>{memoryEnabled ? t('chat.memorySummary').replace('{count}', String(memoryMaxMessages)) : t('chat.memoryDisabled')}</p>
            </section>
          ) : null}

          <button
            aria-expanded={openPanel === 'workspace'}
            aria-label={t('chat.workspaceFiles')}
            className={`chat-icon-button ${openPanel === 'workspace' ? 'active' : ''}`}
            disabled={!workspaceId || !onAttachmentsChange}
            onClick={() => setOpenPanel((current) => current === 'workspace' ? null : 'workspace')}
            type="button"
          >
            <FolderOpen size={18} />
          </button>
          {openPanel === 'workspace' && workspaceId ? (
            <WorkspaceFilePicker
              acceptedKinds={acceptedAttachmentKinds}
              attachments={attachments}
              onClose={() => setOpenPanel(null)}
              onSelect={(attachment) => onAttachmentsChange?.([...attachments, attachment])}
              workspaceId={workspaceId}
            />
          ) : null}

          {/* Balance + cost estimate are intentionally NOT shown in the chat UI
              (per product: the chat page should not display money). The markers
              stay in the DOM but hidden so usage/layout contracts that read
              data-chat-balance / data-chat-cost-estimate remain valid. */}
          <span className="chat-composer-balance" data-chat-balance hidden>
            {balanceLabel}
          </span>
          {costLabel !== null ? (
            <span
              className="chat-composer-cost-estimate"
              data-chat-cost-estimate
              hidden
            >
              {costLabel}
            </span>
          ) : null}
        </div>

        <div className="chat-composer-toolbar-right">
          {/* Retry the failed first request — shown only when a retry is available */}
          {canRetry ? (
            <button
              className="chat-composer-retry-button"
              data-chat-composer-retry-first-request="true"
              onClick={onRetry}
              type="button"
            >
              <RotateCcw size={16} />
              <span>{t('chat.retryFirstRequest')}</span>
            </button>
          ) : null}

          {/* Voice — phase-2 placeholder, disabled */}
          <button
            aria-label={t('chat.voice')}
            className="chat-icon-button"
            data-chat-voice
            disabled
            type="button"
          >
            <Mic size={18} />
          </button>

          {/* Send / Stop button */}
          <button
            data-slot="chat-send"
            className="chat-send-button"
            data-chat-send
            aria-label={t(
              sending ? 'chatReference.stop' : 'chatReference.send',
            )}
            disabled={!sending && (disabled || !value.trim() || isReadingAttachments)}
            onClick={sending ? onStop : onSend}
            type="button"
          >
            {sending ? <Square size={18} /> : <ArrowUp size={20} />}
          </button>
        </div>
      </div>
    </div>
  )
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function ChatToolRow({
  available = false,
  disabledLabel,
  enabled = false,
  enableLabel,
  href,
  icon,
  label,
  onToggle,
  openLabel,
  summary,
}: {
  available?: boolean
  disabledLabel: string
  enabled?: boolean
  enableLabel: string
  href?: string
  icon: ReactNode
  label: string
  onToggle?: () => void
  openLabel: string
  summary: string
}) {
  return (
    <div className="chat-tool-row">
      <span aria-hidden="true" className="chat-tool-row-icon">{icon}</span>
      <span>
        <strong>{label}</strong>
        <small>{summary}</small>
      </span>
      {href ? (
        <a aria-label={`${label}: ${openLabel}`} href={href}>
          {openLabel} <ChevronRight aria-hidden="true" size={15} />
        </a>
      ) : (
        <button
          aria-checked={enabled}
          aria-label={`${enableLabel} ${label}`}
          aria-disabled={!available}
          className="chat-tool-switch"
          disabled={!available}
          onClick={onToggle}
          role="switch"
          type="button"
        >
          <span className="sr-only">{disabledLabel}</span>
        </button>
      )}
    </div>
  )
}

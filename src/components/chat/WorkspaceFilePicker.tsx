import { useEffect, useState } from 'react'
import { FileText, LoaderCircle, X } from 'lucide-react'

import { useI18n } from '#/lib/i18n'
import {
  CHAT_ATTACHMENT_MAX_COUNT,
  CHAT_ATTACHMENT_MAX_TOTAL_BYTES,
  ChatAttachmentError,
  createWorkspaceChatAttachment,
  type ChatAttachment,
  type ChatAttachmentKind,
} from '#/lib/chat/chat-attachments'
import type { WorkspaceFileItem, WorkspaceFileKey, WorkspaceFilesResponse } from '#/lib/workspace-files-copy'
import './workspace-file-picker.css'

type Props = {
  acceptedKinds: ChatAttachmentKind[]
  attachments: ChatAttachment[]
  onClose: () => void
  onSelect: (attachment: ChatAttachment) => void
  workspaceId: string
}

export function WorkspaceFilePicker(props: Props) {
  const { locale } = useI18n()
  const copy = pickerCopy[locale]
  const [keys, setKeys] = useState<WorkspaceFileKey[]>([])
  const [keyId, setKeyId] = useState('')
  const [files, setFiles] = useState<WorkspaceFileItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    void readWorkspaceFiles(props.workspaceId, '', controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return
        setKeys(result.keys)
        setKeyId(result.keys[0]?.id ?? '')
        if (result.keys.length === 0) setLoading(false)
      })
      .catch(() => { if (!controller.signal.aborted) { setError(copy.error); setLoading(false) } })
    return () => controller.abort()
  }, [props.workspaceId, copy.error])

  useEffect(() => {
    if (!keyId) return
    const controller = new AbortController()
    setLoading(true)
    setError('')
    void readWorkspaceFiles(props.workspaceId, keyId, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setFiles(result.files) })
      .catch(() => { if (!controller.signal.aborted) setError(copy.error) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [props.workspaceId, keyId, copy.error])

  function choose(file: WorkspaceFileItem) {
    try {
      if (props.attachments.length >= CHAT_ATTACHMENT_MAX_COUNT) throw new ChatAttachmentError('attachment_count_exceeded')
      if (props.attachments.reduce((sum, item) => sum + item.sizeBytes, 0) + file.sizeBytes > CHAT_ATTACHMENT_MAX_TOTAL_BYTES) {
        throw new ChatAttachmentError('attachment_total_too_large')
      }
      const attachment = createWorkspaceChatAttachment({
        fileId: file.id, filename: file.filename, keyId, mediaType: file.mimeType, sizeBytes: file.sizeBytes,
      })
      if (!props.acceptedKinds.includes(attachment.kind)) throw new ChatAttachmentError('attachment_model_unsupported')
      props.onSelect(attachment)
      props.onClose()
    } catch (reason) {
      const code = reason instanceof ChatAttachmentError ? reason.code : 'attachment_read_failed'
      setError(copy.errors[code] ?? copy.error)
    }
  }

  return (
    <section aria-label={copy.title} className="chat-workspace-file-picker" role="dialog">
      <header><strong>{copy.title}</strong><button aria-label={copy.close} onClick={props.onClose} type="button"><X size={16} /></button></header>
      {keys.length > 1 ? <label>{copy.key}<select value={keyId} onChange={(event) => setKeyId(event.target.value)}>{keys.map((key) => <option key={key.id} value={key.id}>{key.name}</option>)}</select></label> : null}
      {loading ? <p role="status"><LoaderCircle className="spin" size={16} /> {copy.loading}</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      {!loading && !error && keys.length === 0 ? <p>{copy.noKeys}</p> : null}
      {!loading && !error && keys.length > 0 && files.length === 0 ? <p>{copy.empty}</p> : null}
      {files.length > 0 ? <ul>{files.map((file) => <li key={file.id}>
        <FileText aria-hidden="true" size={18} />
        <span><strong>{file.filename}</strong><small>{formatBytes(file.sizeBytes)}</small></span>
        <button onClick={() => choose(file)} type="button">{copy.choose}</button>
      </li>)}</ul> : null}
      <p className="chat-workspace-file-picker-note">{copy.note}</p>
    </section>
  )
}

async function readWorkspaceFiles(workspaceId: string, keyId: string, signal: AbortSignal): Promise<WorkspaceFilesResponse> {
  const query = new URLSearchParams({ workspace_id: workspaceId })
  if (keyId) query.set('key_id', keyId)
  const response = await fetch(`/api/workspace-files?${query}`, { credentials: 'same-origin', signal })
  if (!response.ok) throw new Error('workspace_files_failed')
  return response.json()
}

function formatBytes(bytes: number) {
  return bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

const pickerCopy = {
  en: { title: 'Workspace files', close: 'Close', key: 'API key', loading: 'Loading files…', noKeys: 'No eligible API key is available.', empty: 'No uploaded files.', choose: 'Add', error: 'Could not load this workspace file.', note: 'Files are read securely when the message is sent; file contents are not downloaded to this browser.', errors: { attachment_count_exceeded: 'You can attach up to 4 files.', attachment_total_too_large: 'Attachments must be 10 MB or smaller in total.', attachment_file_too_large: 'This file is larger than the 5 MB Chat limit.', attachment_type_unsupported: 'This file type is not supported in Chat.', attachment_model_unsupported: 'The selected models do not support this file type.', attachment_read_failed: 'This file could not be prepared.' } },
  'zh-CN': { title: '工作区文件', close: '关闭', key: 'API 密钥', loading: '正在加载文件…', noKeys: '暂无可用的 API 密钥。', empty: '暂无已上传文件。', choose: '添加', error: '无法加载这个工作区文件。', note: '发送消息时由服务端安全读取文件，文件内容不会下载到当前浏览器。', errors: { attachment_count_exceeded: '最多可以添加 4 个附件。', attachment_total_too_large: '所有附件合计不能超过 10 MB。', attachment_file_too_large: '该文件超过 Chat 的 5 MB 限制。', attachment_type_unsupported: 'Chat 不支持这种文件类型。', attachment_model_unsupported: '所选模型不支持这种文件类型。', attachment_read_failed: '无法处理该文件。' } },
} as const

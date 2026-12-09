import { useEffect, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { ChatModelIcon } from '#/components/chat/ChatModelIcon'
import type { GatewayModel } from '#/lib/ai/models'

export function FusionModelPicker({ models, onChoose, onClose, zh }: { models: ReadonlyArray<GatewayModel>; onChoose: (id: string) => void; onClose: () => void; zh: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  useEffect(() => { dialog.current?.showModal(); dialog.current?.querySelector('input')?.focus(); return () => dialog.current?.close() }, [])
  const matches = models.filter(model => `${model.name} ${model.id}`.toLowerCase().includes(query.toLowerCase()))
  return <dialog ref={dialog} className="fusion-model-picker" aria-labelledby="fusion-picker-title" onCancel={onClose} onClick={event => { if (event.target === dialog.current) onClose() }}>
    <header><div><h2 id="fusion-picker-title">{zh ? '添加候选模型' : 'Add Source Model'}</h2><p>{zh ? '选择并行回答的模型' : 'Choose models to run side-by-side'}</p></div><button type="button" onClick={onClose} aria-label={zh ? '关闭模型选择器' : 'Close model picker'}><X size={18} /></button></header>
    <label><Search size={16} /><input autoFocus aria-label={zh ? '搜索模型' : 'Search models'} placeholder={zh ? '搜索模型…' : 'Search models…'} value={query} onChange={event => setQuery(event.target.value)} /></label>
    <small>{matches.length} {zh ? '个目录模型；调用权限在运行时校验' : 'catalog models; access is checked when running'}</small>
    <div className="fusion-picker-list">{matches.map(model => <button type="button" key={model.id} onClick={() => { onChoose(model.id); onClose() }}><ChatModelIcon model={model} /><span>{model.name}<small>{model.id}</small></span></button>)}{!matches.length && <p>{zh ? '没有匹配的模型。' : 'No matching models.'}</p>}</div>
  </dialog>
}

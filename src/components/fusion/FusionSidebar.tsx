import { PanelLeftClose, PanelLeftOpen, Plus, Search } from 'lucide-react'
import { useState } from 'react'

export function FusionSidebar({ collapsed, onToggle, onNew, onSelect, activeId, runs, running, storage = 'session', zh }: {
  collapsed: boolean; onToggle: () => void; onNew: () => void; onSelect: (id: string) => void; activeId: string | null
  runs: ReadonlyArray<{ id: string; prompt: string }>; running: boolean; storage?: 'account' | 'loading' | 'session'; zh: boolean
}) {
  const [query, setQuery] = useState('')
  const visible = runs.filter(run => run.prompt.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
  return <aside className="fusion-sidebar" aria-label={zh ? '融合运行记录' : 'Fusion runs'}>
    <div className="fusion-sidebar-head">{!collapsed && <strong>Fusion</strong>}<button type="button" aria-label={collapsed ? (zh ? '展开侧栏' : 'Expand sidebar') : (zh ? '收起侧栏' : 'Collapse sidebar')} aria-expanded={!collapsed} onClick={onToggle}>{collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}</button></div>
    <button type="button" className="fusion-new-run" disabled={running} onClick={() => { setQuery(''); onNew() }} aria-label={zh ? '新建融合' : 'New fusion'}><Plus size={16} /><span>{zh ? '新建融合' : 'New fusion'}</span>{!collapsed && <kbd>⌘ /</kbd>}</button>
    {!collapsed && <><label className="fusion-run-search"><Search size={15} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder={zh ? '搜索运行记录…' : 'Search runs…'} aria-label={zh ? '搜索运行记录' : 'Search runs'} /></label><div className="fusion-run-list"><small>{runs.length} {zh ? '条运行记录' : 'runs'}</small>{visible.length ? visible.map(run => <button type="button" key={run.id} disabled={running} aria-current={run.id === activeId ? 'page' : undefined} onClick={() => onSelect(run.id)}>{run.prompt}</button>) : <p>{runs.length ? (zh ? '没有匹配的运行。' : 'No matching runs.') : (zh ? '暂无运行记录。' : 'No runs yet.')}</p>}</div><small className="fusion-history-note">{storage === 'account' ? (zh ? '运行记录已保存到此工作区。' : 'Runs are saved to this workspace.') : storage === 'loading' ? (zh ? '正在加载工作区运行记录…' : 'Loading workspace runs…') : (zh ? '本次运行仅保留在当前页面会话中。' : 'Runs from this page session only.')}</small></>}
  </aside>
}

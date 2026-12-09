import { useState } from 'react'
import { useI18n } from '#/lib/i18n'
import { useChatRuntimeSettings } from '#/lib/chat/use-chat-runtime-settings'

export { WorkspaceFilesPanel } from '#/components/workspace-files-panel'

const toolGroups = [
  ['web', [['Web Search','openrouter:web_search'],['Web Fetch','openrouter:web_fetch']]],
  ['multi', [['Advisor','openrouter:advisor'],['Subagent','openrouter:subagent'],['Fusion','openrouter:fusion']]],
  ['code', [['Shell','openrouter:shell'],['Bash','openrouter:bash']]],
  ['editing', [['Apply Patch','openrouter:apply_patch']]],
  ['utilities', [['Image Generation','openrouter:image_generation'],['Datetime','openrouter:datetime'],['Tool Search','openrouter:tool_search'],['Search Models','openrouter:search_models']]],
] as const

export function WorkspaceServerTools({ workspaceId }: { workspaceId?: string }) {
  const { t } = useI18n()
  const settings = useChatRuntimeSettings(workspaceId)
  return <><p className="workspace-capability-note">{t('workspaceUi.toolsUnavailable')}</p>{toolGroups.map(([group,tools])=><section className="workspace-tool-group" key={group}><h3>{t(`workspaceUi.toolGroup.${group}`)}</h3>{tools.map(([name,id])=>{
    const capability = settings.serverTools.find((tool) => tool.id === id)
    const available = capability?.status === 'available'
    const enabled = capability?.enabled === true
    return <div className="workspace-tool-row" key={id}><div><strong>{name}</strong><code>{id}</code>{!available && capability?.unavailable_reason ? <small>{capability.unavailable_reason}</small> : null}</div><button className={`or-toggle${enabled ? ' is-on' : ''}`} type="button" role="switch" aria-label={name} aria-checked={enabled} disabled={!available || !settings.canWrite || settings.saving} onClick={() => { if (available) void settings.setServerToolEnabled(id, !enabled) }} /></div>
  })}</section>)}</>
}

export function WorkspaceClassifiersPanel() {
  const { t } = useI18n()
  const [showDetails,setShowDetails] = useState(false)
  return <section className="api-key-panel"><div className="dashboard-page-header"><div><h1 className="dashboard-page-title">{t('dashboard.classifiers')} <span className="nav-beta-tag">Beta</span></h1><p className="dashboard-page-subtitle">{t('workspaceUi.classifiersDesc')}</p></div></div><div className="workspace-empty-card"><strong>{t('workspaceUi.noClassifiers')}</strong><p>{t('section.classifiersEmptyDesc')}</p><button type="button" className="dashboard-keys-new-btn" onClick={()=>setShowDetails(true)}>{t('workspaceUi.createClassifier')}</button>{showDetails && <p role="status">{t('workspaceUi.classifiersUnavailable')}</p>}</div></section>
}

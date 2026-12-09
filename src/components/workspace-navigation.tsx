import { Archive, ArrowLeftRight, BarChart3, Eye, File, KeyRound, List, Settings, ShieldCheck, SlidersHorizontal, Tag, Wrench } from 'lucide-react'
import { useI18n } from '#/lib/i18n'

export const workspacePages = [
  { id: 'workspace-activity', label: 'dashboard.activity', icon: BarChart3 },
  { id: 'workspace-logs', label: 'dashboard.logs', icon: List },
  { id: 'api-keys', label: 'dashboard.apiKeys', icon: KeyRound },
  { id: 'files', label: 'workspaceUi.files', icon: File, beta: true },
  { id: 'guardrails', label: 'activityHome.guardrails', icon: ShieldCheck },
  { id: 'byok', label: 'dashboard.byok', icon: Archive },
  { id: 'router-sim', label: 'dashboard.routing', icon: ArrowLeftRight },
  { id: 'presets', label: 'dashboard.presets', icon: SlidersHorizontal },
  { id: 'plugins', label: 'workspaceUi.tools', icon: Wrench },
  { id: 'observability', label: 'dashboard.observability', icon: Eye },
  { id: 'classifiers', label: 'dashboard.classifiers', icon: Tag, beta: true },
  { id: 'settings', label: 'dashboard.settings', icon: Settings },
] as const

export function WorkspaceNavigation({ activeSection, onNavigate }: { activeSection: string; onNavigate: (section: string) => void }) {
  const { t } = useI18n()
  return <nav className="dashboard-nav" aria-label={t('workspaceUi.navigation')}>
    <p className="dashboard-nav-label">{t('activityHome.workspaceLabel')}</p>
    <div className="dashboard-nav-section">{workspacePages.map(({ id, label, icon: Icon, ...item }) =>
      <button key={id} type="button" data-slot="workspace-nav" aria-current={activeSection === id ? 'page' : undefined} className={`dashboard-nav-item${activeSection === id ? ' is-active' : ''}`} onClick={() => onNavigate(id)}>
        <Icon aria-hidden="true" size={18} strokeWidth={1.6} />
        <span>{t(label)}</span>{'beta' in item && item.beta && <span className="nav-beta-tag">Beta</span>}
      </button>
    )}</div>
  </nav>
}

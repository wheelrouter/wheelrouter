import { Link, useRouterState } from '@tanstack/react-router'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Menu, Search, X } from 'lucide-react'

import { HeaderAccountMenu } from '#/components/header-account-menu'
import { WheelRouterMark } from '#/components/wheelrouter-logo'
import { authClient } from '#/lib/auth-client'
import { useI18n } from '#/lib/i18n'
import {
  emptyAppsSearch,
  emptyModelSearch,
  emptyRankingSearch,
} from '#/lib/public-route-search'

type SiteHeaderProps = {
  showSearch?: boolean
  compactMobile?: boolean
  workspaceContext?: ReactNode
  workspaceId?: string
}

export function DashboardLink({ workspaceId }: { workspaceId?: string }) {
  const { locale, t } = useI18n()
  return (
    <Link
      to="/dashboard"
      search={{ locale, workspace_id: workspaceId }}
      hash="workspace-activity"
      hashScrollIntoView={false}
      activeOptions={{ exact: true, includeSearch: false, includeHash: false }}
      activeProps={{ className: 'is-active', 'aria-current': 'page' }}
      className="account-home-link"
    >
      {t('dashboard.title')}
    </Link>
  )
}

/** Shared public navigation, including the homepage and account shells. */
export function SiteHeader({ showSearch = true, compactMobile = false, workspaceContext, workspaceId }: SiteHeaderProps) {
  const { t } = useI18n()
  const [menuOpen, setMenuOpen] = useState(false)
  const headerRef = useRef<HTMLElement>(null)
  const menuRef = useRef<HTMLButtonElement>(null)
  const pathname = useRouterState({ select: state => state.location.pathname })
  useEffect(() => setMenuOpen(false), [pathname])
  useEffect(() => {
    if (!menuOpen) return
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !headerRef.current?.contains(event.target)) setMenuOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setMenuOpen(false); menuRef.current?.focus() }
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [menuOpen])
  const { data: session, isPending } = authClient.useSession()
  const loggedIn = !isPending && Boolean(session?.user)

  return (
    <header ref={headerRef} className={`home-nav site-header${compactMobile ? ' site-header-compact-mobile' : ''}`} onKeyDown={event => {
      if (event.key === 'Escape' && menuOpen) { setMenuOpen(false); menuRef.current?.focus() }
    }}>
      {workspaceContext ? <div className="site-workspace-context"><HeaderAccountMenu /><span className="site-workspace-divider" aria-hidden="true">/</span>{workspaceContext}</div> : <Link className="home-brand" to="/" aria-label="WheelRouter">
        <WheelRouterMark size={29} />
        <span>WheelRouter</span>
      </Link>}

      {showSearch ? (
        <button
          aria-label={t('palette.placeholder')}
          className="home-search"
          data-slot="command-search"
          onClick={openCommandPalette}
          type="button"
        >
          <Search size={18} />
          <span className="home-search-placeholder">{t('common.search')}</span>
          <kbd className="home-search-kbd" aria-hidden="true">⌘K</kbd>
        </button>
      ) : (
        <span className="home-search-spacer" aria-hidden="true" />
      )}

      <nav id="site-public-navigation" aria-label="Public navigation" data-mobile-open={menuOpen} onClick={() => setMenuOpen(false)}>
        {loggedIn ? <DashboardLink workspaceId={workspaceId} /> : null}
        <Link search={emptyModelSearch} to="/models">{t('common.models')}</Link>
        <Link to="/benchmarks">{t('common.benchmarks')}</Link>
        <Link to="/chat">{t('common.chat')}</Link>
        <Link search={emptyRankingSearch} to="/rankings">{t('common.rankings')}</Link>
        <Link search={emptyAppsSearch} to="/apps">{t('common.apps')}</Link>
        <Link to="/ori">Ori</Link>
        {!workspaceContext && <Link to="/enterprise">{t('common.enterprise')}</Link>}
        {!workspaceContext && <Link to="/pricing">{t('common.pricing')}</Link>}
        <Link to="/docs">{t('common.docs')}</Link>
      </nav>

      {!workspaceContext && <HeaderAccountMenu />}
      {compactMobile && <button ref={menuRef} data-slot="mobile-navigation-toggle" type="button" className="site-mobile-menu-toggle" aria-label={t(menuOpen ? 'common.closeNavigation' : 'common.openNavigation')} aria-expanded={menuOpen} aria-controls="site-public-navigation" onClick={() => setMenuOpen(value => !value)}>{menuOpen ? <X size={18} /> : <Menu size={18} />}</button>}
    </header>
  )
}

function openCommandPalette() {
  window.dispatchEvent(new Event('ai-gateway:open-command-palette'))
}

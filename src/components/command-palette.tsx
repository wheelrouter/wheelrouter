/*
 * command-palette.tsx — global ⌘K / Ctrl+K search (OpenRouter parity).
 * Mounted once from the root route so it's available on every page. Searches the
 * static model catalog (gatewayModels) plus the main navigation destinations.
 * Pure client component; no backend. Keyboard: ⌘K/Ctrl+K open, Esc close,
 * ↑/↓ move, Enter activate.
 */

import { useNavigate } from '@tanstack/react-router'
import { useEffect, useMemo, useRef, useState } from 'react'

import { gatewayModels, getModelPath } from '#/lib/ai/models'
import { useI18n } from '#/lib/i18n'
import {
  emptyAppsSearch,
  emptyModelSearch,
  emptyPlaygroundSearch,
  emptyProviderSearch,
  emptyRankingSearch,
} from '#/lib/public-route-search'

type PaletteItem = {
  id: string
  label: string
  hint: string
  group: 'nav' | 'model'
  keywords?: Array<string>
  recoverySource?: string
  run: () => void
}

const MAX_MODEL_RESULTS = 7

export function CommandPalette() {
  const navigate = useNavigate()
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  // Global ⌘K / Ctrl+K to open (and toggle closed).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((v) => !v)
      }
    }
    function onOpenPalette() {
      setOpen(true)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('ai-gateway:open-command-palette', onOpenPalette)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('ai-gateway:open-command-palette', onOpenPalette)
    }
  }, [])

  // Reset and focus when opening.
  useEffect(() => {
    if (open) {
      setQuery('')
      setActive(0)
      // Focus after the modal paints.
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  const navItems: Array<PaletteItem> = useMemo(
    () => [
      { id: 'nav-models', label: t('common.models'), hint: '/models', group: 'nav', run: () => navigate({ to: '/models', search: emptyModelSearch }) },
      { id: 'nav-providers', label: t('common.providers'), hint: '/providers', group: 'nav', run: () => navigate({ to: '/providers', search: emptyProviderSearch }) },
      { id: 'nav-benchmarks', label: t('common.benchmarks'), hint: '/benchmarks', group: 'nav', run: () => navigate({ to: '/benchmarks' }) },
      { id: 'nav-labs', label: t('common.labs'), hint: '/labs', group: 'nav', run: () => navigate({ to: '/labs' }) },
      { id: 'nav-spawn', label: 'Spawn', hint: '/spawn', group: 'nav', keywords: ['agent', 'cloud', '智能体', '云'], run: () => navigate({ to: '/spawn', search: { agent: undefined, cloud: undefined } }) },
      { id: 'nav-cost-simulator', label: t('labs.costSimulator'), hint: '/labs/simulate-price', group: 'nav', run: () => navigate({ to: '/labs/simulate-price' }) },
      { id: 'nav-fusion', label: t('common.fusion'), hint: '/fusion', group: 'nav', run: () => navigate({ to: '/fusion' }) },
      { id: 'nav-chat', label: t('common.chat'), hint: '/chat', group: 'nav', run: () => navigate({ to: '/chat' }) },
      { id: 'nav-rankings', label: t('common.rankings'), hint: '/rankings', group: 'nav', run: () => navigate({ to: '/rankings', search: emptyRankingSearch }) },
      { id: 'nav-apps', label: t('common.apps'), hint: '/apps', group: 'nav', run: () => navigate({ to: '/apps', search: emptyAppsSearch }) },
      { id: 'nav-ori', label: 'Ori', hint: '/ori', group: 'nav', keywords: ['terminal', 'Slack', 'desktop', 'harness', '终端', '桌面'], run: () => navigate({ to: '/ori' }) },
      { id: 'nav-enterprise', label: t('common.enterprise'), hint: '/enterprise', group: 'nav', run: () => navigate({ to: '/enterprise' }) },
      { id: 'nav-pricing', label: t('common.pricing'), hint: '/pricing', group: 'nav', run: () => navigate({ to: '/pricing' }) },
      { id: 'nav-docs', label: t('common.docs'), hint: '/docs', group: 'nav', run: () => navigate({ to: '/docs' }) },
      { id: 'nav-api-reference', label: t('common.apiReference'), hint: '/api-reference', group: 'nav', run: () => navigate({ to: '/api-reference' }) },
      { id: 'nav-dashboard', label: t('common.workspaces'), hint: '/dashboard#workspace-activity', group: 'nav', run: () => navigate({ to: '/dashboard', hash: 'workspace-activity' }) },
      { id: 'nav-home', label: t('common.home'), hint: '/', group: 'nav', run: () => navigate({ to: '/' }) },
      {
        id: 'recovery-chat-next-fix',
        label: t('palette.recoveryChat'),
        hint: '/chat',
        group: 'nav',
        keywords: ['recovery', 'next fix', 'handoff', 'failure', 'chat_failure_recovery', 'first request'],
        recoverySource: 'chat_failure_recovery',
        run: () => navigate({ to: '/chat' }),
      },
      {
        id: 'recovery-playground-next-fix',
        label: t('palette.recoveryPlayground'),
        hint: '/playground',
        group: 'nav',
        keywords: ['recovery', 'next fix', 'handoff', 'failure', 'playground_failure_recovery', 'first call'],
        recoverySource: 'playground_failure_recovery',
        run: () => navigate({ to: '/playground', search: emptyPlaygroundSearch }),
      },
      {
        id: 'recovery-fusion-route-handoff',
        label: t('palette.recoveryFusion'),
        hint: '/fusion',
        group: 'nav',
        keywords: ['recovery', 'next fix', 'handoff', 'failure', 'fusion_failure_route_handoff', 'fan out'],
        recoverySource: 'fusion_failure_route_handoff',
        run: () => navigate({ to: '/fusion' }),
      },
      {
        id: 'recovery-docs-first-success',
        label: t('palette.recoveryDocs'),
        hint: '/docs#first-success',
        group: 'nav',
        keywords: ['recovery', 'next fix', 'handoff', 'docs', 'first success', 'quickstart'],
        recoverySource: 'docs_first_success_recovery',
        run: () => navigate({ to: '/docs', hash: 'first-success' }),
      },
    ],
    [navigate, t],
  )

  const results: Array<PaletteItem> = useMemo(() => {
    const q = query.trim().toLowerCase()
    const navMatches = q
      ? navItems.filter((item) => {
          const keywords = item.keywords ?? []
          return (
            item.label.toLowerCase().includes(q) ||
            item.hint.includes(q) ||
            item.id.includes(q) ||
            keywords.some((keyword) => keyword.toLowerCase().includes(q))
          )
        })
      : navItems
    const modelMatches = (q
      ? gatewayModels.filter(
          (m) => m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q),
        )
      : gatewayModels
    )
      .slice(0, MAX_MODEL_RESULTS)
      .map((m): PaletteItem => ({
        id: `model-${m.id}`,
        label: m.name,
        hint: m.id,
        group: 'model',
        run: () => navigate({ to: getModelPath(m) }),
      }))
    return [...navMatches, ...modelMatches]
  }, [navItems, navigate, query])

  // Keep the active index in range as results change.
  useEffect(() => {
    setActive((current) => (current >= results.length ? 0 : current))
  }, [results.length])

  function activate(item: PaletteItem | undefined) {
    if (!item) return
    setOpen(false)
    item.run()
  }

  function onInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      setOpen(false)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((c) => (results.length === 0 ? 0 : (c + 1) % results.length))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((c) => (results.length === 0 ? 0 : (c - 1 + results.length) % results.length))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      activate(results[active])
    }
  }

  if (!open) {
    return null
  }

  return (
    <div
      className="command-palette-overlay"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false)
      }}
    >
      <div className="command-palette" role="dialog" aria-modal="true" aria-label={t('palette.title')}>
        <div className="command-palette-input-row">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
            <path d="M21 21l-4-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            className="command-palette-input"
            placeholder={t('palette.placeholder')}
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
            onKeyDown={onInputKeyDown}
            aria-label={t('palette.placeholder')}
            type="text"
          />
          <kbd className="command-palette-esc">Esc</kbd>
        </div>
        <ul className="command-palette-list" role="listbox" aria-label={t('palette.title')}>
          {results.length === 0 ? (
            <li className="command-palette-empty">{t('palette.empty')}</li>
          ) : (
            results.map((item, index) => (
              <li key={item.id} role="option" aria-selected={index === active}>
                <button
                  type="button"
                  className={`command-palette-item${index === active ? ' is-active' : ''}`}
                  data-command-recovery-source={item.recoverySource}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => activate(item)}
                >
                  <span className="command-palette-item-label">{item.label}</span>
                  <span className="command-palette-item-hint">{item.hint}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  )
}

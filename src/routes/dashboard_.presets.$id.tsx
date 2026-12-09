import { createFileRoute, Link, redirect } from '@tanstack/react-router'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { useI18n } from '#/lib/i18n'
import { getPresetDetail } from '#/lib/presets'
import { getCurrentSession } from '#/lib/session'
import type { PresetAuditEvent, PresetDetail } from '#/lib/presets.server'

const AUDIT_PAGE_SIZE = 25
type PresetAuditActionFilter =
  | 'all'
  | 'bulk.archive'
  | 'create'
  | 'status.update'
  | 'version.create'
  | 'version.designate'

export const Route = createFileRoute('/dashboard_/presets/$id')({
  head: () => ({
    meta: [
      { title: 'Preset detail - WheelRouter' },
      {
        name: 'description',
        content:
          'Authenticated preset detail view for current version, rollback history, reusable config, and system instructions.',
      },
      { name: 'robots', content: 'noindex,nofollow' },
    ],
  }),
  beforeLoad: async () => {
    const session = await getCurrentSession()

    if (!session) {
      throw redirect({ to: '/login' })
    }

    return { session }
  },
  // Preset fetch + not-found redirect live in the loader so the navigation is
  // not blocked in beforeLoad (which has no pending UI).
  loader: async ({ params }) => {
    const preset = await getPresetDetail({ data: { id: params.id } })

    if (!preset) {
      throw redirect({ to: '/dashboard' })
    }

    return { preset }
  },
  component: PresetDetailPage,
})

function PresetDetailPage() {
  const { preset: initialPreset } = Route.useLoaderData() as {
    preset: PresetDetail
  }
  const { t } = useI18n()
  const [preset, setPreset] = useState<PresetDetail>(initialPreset)
  const [auditEvents, setAuditEvents] = useState<Array<PresetAuditEvent>>(
    initialPreset.auditEvents,
  )
  const [auditHasMore, setAuditHasMore] = useState(
    initialPreset.auditEvents.length >= AUDIT_PAGE_SIZE,
  )
  const [auditActionFilter, setAuditActionFilter] =
    useState<PresetAuditActionFilter>('all')
  const [auditLoading, setAuditLoading] = useState(false)

  async function onSetPresetStatus(status: 'active' | 'disabled' | 'archived') {
    const response = await fetch(`/api/presets/${encodeURIComponent(preset.id)}`, {
      body: JSON.stringify({
        status,
      }),
      headers: { 'content-type': 'application/json' },
      method: 'PATCH',
    })

    if (!response.ok) {
      return
    }

    const updated = (await response.json()) as {
      status: string
      updatedAt: string
    }

    setPreset({
      ...preset,
      status: updated.status,
      updatedAt: updated.updatedAt,
    })
    await refreshAuditEvents()
  }

  async function onSetCurrentVersion(versionId: string) {
    const response = await fetch(`/api/presets/${encodeURIComponent(preset.id)}`, {
      body: JSON.stringify({
        designatedVersionId: versionId,
      }),
      headers: { 'content-type': 'application/json' },
      method: 'PATCH',
    })

    if (!response.ok) {
      return
    }

    const updated = (await response.json()) as {
      designatedVersion: number | null
      updatedAt: string
    }
    const nextCurrentVersion = preset.versions.find(
      (version) => version.id === versionId,
    )

    if (!nextCurrentVersion) {
      return
    }

    setPreset({
      ...preset,
      configKeys: nextCurrentVersion.configKeys,
      designatedVersion: updated.designatedVersion,
      designatedVersionId: versionId,
      systemPromptPreview: nextCurrentVersion.systemPromptPreview,
      updatedAt: updated.updatedAt,
      versions: preset.versions.map((version) => ({
        ...version,
        isDesignated: version.id === versionId,
      })),
    })
    await refreshAuditEvents()
  }

  async function refreshAuditEvents() {
    const response = await fetch(
      createAuditUrl({
        action: auditActionFilter,
        offset: 0,
        presetId: preset.id,
      }),
    )

    if (!response.ok) {
      return
    }

    const body = (await response.json()) as {
      data?: typeof auditEvents
      has_more?: boolean
    }
    setAuditEvents(body.data ?? [])
    setAuditHasMore(Boolean(body.has_more))
  }

  async function loadMoreAuditEvents() {
    setAuditLoading(true)

    try {
      const response = await fetch(
        createAuditUrl({
          action: auditActionFilter,
          offset: auditEvents.length,
          presetId: preset.id,
        }),
      )

      if (!response.ok) {
        return
      }

      const body = (await response.json()) as {
        data?: typeof auditEvents
        has_more?: boolean
      }
      setAuditEvents((current) => [...current, ...(body.data ?? [])])
      setAuditHasMore(Boolean(body.has_more))
    } finally {
      setAuditLoading(false)
    }
  }

  async function onAuditActionFilterChange(action: PresetAuditActionFilter) {
    setAuditActionFilter(action)
    setAuditLoading(true)

    try {
      const response = await fetch(
        createAuditUrl({ action, offset: 0, presetId: preset.id }),
      )

      if (!response.ok) {
        return
      }

      const body = (await response.json()) as {
        data?: typeof auditEvents
        has_more?: boolean
      }
      setAuditEvents(body.data ?? [])
      setAuditHasMore(Boolean(body.has_more))
    } finally {
      setAuditLoading(false)
    }
  }

  return (
    <main className="models-page">
      <section className="docs-hero">
        <p className="eyebrow">{t('dashboard.presets')}</p>
        <h1>{preset.name}</h1>
        <p className="muted">{t('dashboard.presetDetailBody')}</p>
        <div className="home-actions">
          <Link className="button-link" to="/dashboard">
            {t('common.dashboard')}
          </Link>
          <a
            className="button-link secondary"
            href={`/presets/${preset.slug}/responses`}
          >
            API
          </a>
          <Button
            className="h-11 text-sm"
            onClick={() =>
              onSetPresetStatus(
                preset.status === 'active' ? 'disabled' : 'active',
              )
            }
            type="button"
          >
            {preset.status === 'active'
              ? t('dashboard.disablePreset')
              : t('dashboard.enablePreset')}
          </Button>
          {preset.status !== 'archived' ? (
            <Button
              className="h-11 text-sm"
              onClick={() => onSetPresetStatus('archived')}
              type="button"
            >
              {t('dashboard.archivePreset')}
            </Button>
          ) : null}
        </div>
      </section>

      <section className="dashboard-grid">
        <article className="api-key-panel">
          <p className="eyebrow">{t('dashboard.presetCurrentVersion')}</p>
          <h2>
            {preset.slug} · v{preset.designatedVersion ?? '-'}
          </h2>
          <p className="muted">
            {preset.status} · {t('dashboard.updated')}{' '}
            {new Date(preset.updatedAt).toLocaleString()}
          </p>
          <dl className="metric-list">
            <div>
              <dt>{t('dashboard.presetVersionHistory')}</dt>
              <dd>{preset.versionCount}</dd>
            </div>
            <div>
              <dt>{t('dashboard.presetConfigFields')}</dt>
              <dd>
                {preset.configKeys.length > 0
                  ? preset.configKeys.join(', ')
                  : t('dashboard.presetNoConfigFields')}
              </dd>
            </div>
          </dl>
        </article>

        <article className="api-key-panel">
          <p className="eyebrow">System</p>
          <h2>{t('dashboard.presetSystemPrompt')}</h2>
          <pre className="code-block">
            <code>
              {preset.versions.find((version) => version.isDesignated)
                ?.systemPrompt ?? t('dashboard.presetNoSystemPrompt')}
            </code>
          </pre>
        </article>
      </section>

      <section className="api-key-panel">
        <div>
          <p className="eyebrow">{t('dashboard.presetVersionHistory')}</p>
          <h2>{t('dashboard.presetVersionsTitle')}</h2>
          <p className="muted">{t('dashboard.presetVersionsBody')}</p>
        </div>

        <div className="api-key-list">
          {preset.versions.map((version) => (
            <article className="api-key-row" key={version.id}>
              <div>
                <strong>
                  v{version.version}
                  {version.isDesignated
                    ? ` · ${t('dashboard.presetCurrentVersion')}`
                    : ''}
                </strong>
                <span>
                  {t('dashboard.updated')}{' '}
                  {new Date(version.updatedAt).toLocaleString()}
                </span>
                <small>
                  {version.configKeys.length > 0
                    ? `${t('dashboard.presetConfigFields')}: ${version.configKeys.join(', ')}`
                    : t('dashboard.presetNoConfigFields')}
                </small>
                {!version.isDesignated ? (
                  <Button
                    className="h-8 text-xs"
                    onClick={() => onSetCurrentVersion(version.id)}
                    type="button"
                  >
                    {t('dashboard.presetMakeCurrent')}
                  </Button>
                ) : null}
              </div>
              <pre className="code-block compact-code-block">
                <code>{JSON.stringify(version.config, null, 2)}</code>
              </pre>
            </article>
          ))}
        </div>
      </section>

      <section className="api-key-panel">
        <div>
          <p className="eyebrow">{t('dashboard.presetAuditTitle')}</p>
          <h2>{t('dashboard.presetAuditTitle')}</h2>
          <p className="muted">{t('dashboard.presetAuditBody')}</p>
          <p className="muted">{t('dashboard.presetAuditPaged')}</p>
        </div>

        <div className="preset-toolbar">
          <label>
            <span>{t('dashboard.presetAuditActionFilter')}</span>
            <select
              onChange={(event) =>
                onAuditActionFilterChange(
                  event.currentTarget.value as PresetAuditActionFilter,
                )
              }
              value={auditActionFilter}
            >
              <option value="all">{t('dashboard.presetStatusAll')}</option>
              <option value="create">create</option>
              <option value="version.create">version.create</option>
              <option value="status.update">status.update</option>
              <option value="version.designate">version.designate</option>
              <option value="bulk.archive">bulk.archive</option>
            </select>
          </label>
        </div>

        <div className="api-key-list">
          {auditEvents.length > 0 ? (
            auditEvents.map((event) => (
              <article className="api-key-row" key={event.id}>
                <div>
                  <strong>{event.action}</strong>
                  <span>
                    {t('dashboard.updated')}{' '}
                    {new Date(event.createdAt).toLocaleString()}
                  </span>
                  <small>
                    {event.actorApiKeyId
                      ? `API key ${event.actorApiKeyId}`
                      : 'Dashboard session'}
                  </small>
                </div>
                <pre className="code-block compact-code-block">
                  <code>{JSON.stringify(event.metadata ?? {}, null, 2)}</code>
                </pre>
              </article>
            ))
          ) : (
            <p className="muted">{t('dashboard.presetAuditEmpty')}</p>
          )}
        </div>
        {auditHasMore ? (
          <div className="preset-pagination">
            <Button
              className="h-10 text-sm"
              disabled={auditLoading}
              onClick={loadMoreAuditEvents}
              type="button"
            >
              {auditLoading
                ? t('dashboard.loading')
                : t('dashboard.loadMoreAuditEvents')}
            </Button>
          </div>
        ) : null}
      </section>
    </main>
  )
}

function createAuditUrl(input: {
  action: PresetAuditActionFilter
  offset: number
  presetId: string
}) {
  const params = new URLSearchParams({
    audit: '1',
    id: input.presetId,
    limit: AUDIT_PAGE_SIZE.toString(),
    offset: input.offset.toString(),
  })

  if (input.action !== 'all') {
    params.set('action', input.action)
  }

  return `/api/presets?${params.toString()}`
}

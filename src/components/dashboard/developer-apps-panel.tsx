import { useEffect, useState, type FormEvent } from 'react'

import { useI18n } from '#/lib/i18n'

type DeveloperApp = {
  appUrl: string
  id: string
  isPublic: boolean
  name: string
  publicOptInAt: string | null
  verificationStatus: string
  verificationToken: string
}

export function DeveloperAppsPanel() {
  const { t } = useI18n()
  const [apps, setApps] = useState<Array<DeveloperApp>>([])
  const [isLoading, setIsLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [name, setName] = useState('')
  const [appUrl, setAppUrl] = useState('')
  const [isPublic, setIsPublic] = useState(false)

  useEffect(() => {
    void refreshApps()
  }, [])

  async function refreshApps() {
    setIsLoading(true)
    try {
      const response = await fetch('/api/apps')
      if (!response.ok) throw new Error('load_failed')
      setApps((await response.json()) as Array<DeveloperApp>)
      setMessage('')
    } catch {
      setMessage(t('apps.createFailed'))
    } finally {
      setIsLoading(false)
    }
  }

  async function createApp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const response = await mutate('POST', {
      appUrl,
      isPublic,
      name,
    })
    if (!response) return

    setApps((current) => upsertApp(current, response))
    setName('')
    setAppUrl('')
    setIsPublic(false)
  }

  async function updateVisibility(app: DeveloperApp) {
    const updated = await mutate('PUT', {
      id: app.id,
      isPublic: !app.isPublic,
    })
    if (updated) setApps((current) => upsertApp(current, updated))
  }

  async function verifyApp(app: DeveloperApp) {
    const updated = await mutate('PATCH', { id: app.id })
    if (updated) setApps((current) => upsertApp(current, updated))
  }

  async function deleteApp(app: DeveloperApp) {
    const response = await fetch('/api/apps', {
      body: JSON.stringify({ id: app.id }),
      headers: { 'content-type': 'application/json' },
      method: 'DELETE',
    })
    if (!response.ok) {
      setMessage(t('apps.createFailed'))
      return
    }
    setApps((current) => current.filter((item) => item.id !== app.id))
  }

  async function mutate(
    method: 'PATCH' | 'POST' | 'PUT',
    body: Record<string, unknown>,
  ) {
    setMessage('')
    const response = await fetch('/api/apps', {
      body: JSON.stringify(body),
      headers: { 'content-type': 'application/json' },
      method,
    })
    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as {
        error?: string
      } | null
      setMessage(payload?.error ?? t('apps.createFailed'))
      return null
    }
    return (await response.json()) as DeveloperApp
  }

  return (
    <section
      className="api-key-panel"
      data-dashboard-apps-panel="true"
      id="apps"
    >
      <div className="dashboard-page-header">
        <div>
          <p className="eyebrow">{t('apps.eyebrow')}</p>
          <h1 className="dashboard-page-title">{t('apps.title')}</h1>
          <p className="muted">{t('apps.subtitle')}</p>
        </div>
      </div>

      <form
        data-dashboard-app-create-form="true"
        onSubmit={createApp}
        style={{ display: 'grid', gap: 12, marginBottom: 24, maxWidth: 720 }}
      >
        <label>
          <span className="or-field-label">{t('apps.name')}</span>
          <input
            className="key-name-input"
            onChange={(event) => setName(event.target.value)}
            required
            value={name}
          />
        </label>
        <label>
          <span className="or-field-label">{t('apps.url')}</span>
          <input
            className="key-name-input"
            onChange={(event) => setAppUrl(event.target.value)}
            placeholder="https://app.example"
            required
            type="url"
            value={appUrl}
          />
        </label>
        <div className="or-toggle-row">
          <div>
            <span className="or-field-label">{t('apps.publicProfile')}</span>
            <p className="or-field-hint">
              {t('apps.publicProfileHint')}
            </p>
          </div>
          <button
            aria-checked={isPublic}
            aria-label={t('apps.publicProfile')}
            className={`or-toggle${isPublic ? ' is-on' : ''}`}
            data-dashboard-app-public-toggle="true"
            onClick={() => setIsPublic((current) => !current)}
            role="switch"
            type="button"
          />
        </div>
        <button className="dashboard-keys-new-btn" type="submit">
          {t('apps.save')}
        </button>
      </form>

      {message ? <p role="alert">{message}</p> : null}
      {isLoading ? <p className="muted">{t('apps.loading')}</p> : null}
      {!isLoading && apps.length === 0 ? (
        <div>
          <strong>{t('apps.empty')}</strong>
          <p className="muted">{t('apps.emptySubtitle')}</p>
        </div>
      ) : null}

      <div className="or-plugin-list">
        {apps.map((app) => (
          <article
            className="or-plugin-row"
            data-dashboard-app-row={app.id}
            key={app.id}
          >
            <div>
              <span className="or-plugin-name">{app.name}</span>
              <span className="or-plugin-desc">{app.appUrl}</span>
              <span className="or-plugin-desc">
                {t('apps.visibility')}: {t(app.isPublic ? 'apps.public' : 'apps.private')}
                {' · '}
                {app.verificationStatus}
              </span>
              <code>{app.verificationToken}</code>
            </div>
            <div className="or-plugin-actions">
              <button
                aria-checked={app.isPublic}
                aria-label={`${t('apps.visibility')}: ${app.name}`}
                className={`or-toggle${app.isPublic ? ' is-on' : ''}`}
                onClick={() => void updateVisibility(app)}
                role="switch"
                type="button"
              />
              <button
                className="or-configure-btn"
                onClick={() => void verifyApp(app)}
                type="button"
              >
                {t('apps.verifyNow')}
              </button>
              <button
                className="or-configure-btn"
                onClick={() => void deleteApp(app)}
                type="button"
              >
                {t('apps.delete')}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

function upsertApp(
  apps: Array<DeveloperApp>,
  updated: DeveloperApp,
): Array<DeveloperApp> {
  const index = apps.findIndex((app) => app.id === updated.id)
  if (index === -1) return [updated, ...apps]
  return apps.map((app) => (app.id === updated.id ? updated : app))
}

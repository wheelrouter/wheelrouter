import { Link } from '@tanstack/react-router'
import { useState } from 'react'

import { useI18n } from '#/lib/i18n'

type DatasetExportActionsProps = {
  endpoint:
    | '/datasets/app-rankings'
    | '/datasets/apps-daily'
    | '/datasets/providers-daily'
    | '/datasets/rankings-daily'
  jsonl?: boolean
  limit: number
  query?: Record<string, string | number | undefined>
  showNavigation?: boolean
}

export function DatasetExportActions({
  endpoint,
  jsonl = false,
  limit,
  query = {},
  showNavigation = true,
}: DatasetExportActionsProps) {
  const { t } = useI18n()
  const [apiKey, setApiKey] = useState('')
  const [error, setError] = useState('')
  const [pendingFormat, setPendingFormat] = useState<string | null>(null)
  const baseQuery = buildDatasetExportQuery({ ...query, limit })
  const examplePath = `${endpoint}?${baseQuery}`
  const exports = [
    { format: 'json', href: `${endpoint}?${baseQuery}`, label: 'JSON' },
    {
      format: 'csv',
      href: `${endpoint}?${buildDatasetExportQuery({ ...query, format: 'csv', limit })}`,
      label: 'CSV',
    },
    ...(jsonl
      ? [
          {
            format: 'jsonl',
            href: `${endpoint}?${buildDatasetExportQuery({ ...query, format: 'jsonl', limit })}`,
            label: 'JSONL',
          },
        ]
      : []),
  ]

  async function downloadExport(href: string, format: string) {
    setError('')
    setPendingFormat(format)
    try {
      const file = await requestDatasetExport(href, apiKey)
      const objectUrl = URL.createObjectURL(file.blob)
      const anchor = document.createElement('a')
      anchor.href = objectUrl
      anchor.download = file.filename
      document.body.append(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(objectUrl)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Dataset export failed.')
    } finally {
      setPendingFormat(null)
    }
  }

  return (
    <>
      {showNavigation ? (
        <>
          <Link className="button-link secondary" to="/datasets">
            {t('common.datasets')}
          </Link>
          <Link className="button-link secondary" to="/api-reference">
            {t('common.apiReference')}
          </Link>
        </>
      ) : null}
      <label className="dataset-export-key">
        <span>API key</span>
        <input
          autoComplete="off"
          onChange={(event) => setApiKey(event.currentTarget.value)}
          placeholder="sk-agw_..."
          type="password"
          value={apiKey}
        />
      </label>
      {exports.map((item) => (
        <button
          className="button-link secondary"
          data-dataset-export-csv={item.format === 'csv' ? 'true' : undefined}
          data-dataset-export-json={item.format === 'json' ? 'true' : undefined}
          data-dataset-export-jsonl={item.format === 'jsonl' ? 'true' : undefined}
          disabled={!apiKey.trim() || pendingFormat !== null}
          key={item.format}
          onClick={() => void downloadExport(item.href, item.format)}
          type="button"
        >
          {pendingFormat === item.format ? `${item.label}...` : item.label}
        </button>
      ))}
      {error ? (
        <span className="dataset-export-error" role="alert">
          {error}
        </span>
      ) : null}
      <code title={t('common.bearerKeyRequired')}>{examplePath}</code>
      <code title={t('common.bearerKeyRequired')}>format=csv{jsonl ? ' | jsonl' : ''}</code>
    </>
  )
}

export async function requestDatasetExport(
  href: string,
  apiKey: string,
  fetcher: typeof fetch = fetch,
) {
  const response = await fetcher(href, {
    headers: {
      Authorization: `Bearer ${apiKey.trim()}`,
    },
  })

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string } | string
    } | null
    const message =
      typeof body?.error === 'string'
        ? body.error
        : body?.error?.message ?? `Dataset export failed (${response.status}).`
    throw new Error(message)
  }

  const disposition = response.headers.get('content-disposition') ?? ''
  const rawFilename = disposition.match(/filename="?([^";]+)"?/i)?.[1] ?? 'dataset-export'
  const filename = rawFilename.split(/[\\/]/).pop() || 'dataset-export'
  return { blob: await response.blob(), filename }
}

function buildDatasetExportQuery(params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue
    search.set(key, String(value))
  }
  return search.toString()
}

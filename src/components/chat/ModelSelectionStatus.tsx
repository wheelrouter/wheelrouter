import { useI18n } from '#/lib/i18n'
import type { useCallableModels } from '#/lib/chat/use-callable-models'

export function ModelSelectionStatus({ catalog, unavailableIds = [] }: {
  catalog: ReturnType<typeof useCallableModels>
  unavailableIds?: string[]
}) {
  const { t } = useI18n()
  const state = catalog.status === 'ready'
    ? catalog.models.length ? 'eligible' : 'empty'
    : catalog.status
  return (
    <div data-model-selection-state={state}>
      <p role="status">{t(`modelSelection.${state}`)}</p>
      {catalog.status === 'signed_out' ? <a href="/login">{t('common.signIn')}</a> : null}
      {catalog.status === 'ready' && unavailableIds.length ? (
        <p role="alert">{t('modelSelection.unavailable')}: <code>{unavailableIds.join(', ')}</code></p>
      ) : null}
      <button type="button" disabled={catalog.status === 'loading'} onClick={catalog.refresh}>
        {t('modelSelection.refresh')}
      </button>
    </div>
  )
}

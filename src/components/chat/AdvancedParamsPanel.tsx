import { RotateCcw } from 'lucide-react'

import { useI18n } from '#/lib/i18n'

export type AdvancedParamsPanelProps = {
  open: boolean
  params: {
    temperature: number
    topP: number
    maxTokens: number
    frequencyPenalty: number
    presencePenalty: number
    seed: number | null
    stop: string
    systemPrompt: string
  }
  onChange: (
    key: 'temperature' | 'topP' | 'maxTokens' | 'frequencyPenalty' | 'presencePenalty',
    value: number,
  ) => void
  onSeedChange: (value: number | null) => void
  onStopChange: (value: string) => void
  onSystemPromptChange: (value: string) => void
  onReset: () => void
}

export function AdvancedParamsPanel({
  open,
  params,
  onChange,
  onSeedChange,
  onStopChange,
  onSystemPromptChange,
  onReset,
}: AdvancedParamsPanelProps) {
  const { t } = useI18n()

  if (!open) {
    return null
  }

  return (
    <div
      className="chat-advanced-params-panel"
      data-chat-advanced-params
    >
      <div className="chat-advanced-params-header">
        <span className="chat-advanced-params-title">{t('chat.advancedParamsTitle')}</span>
        <button
          className="chat-advanced-params-reset"
          data-chat-advanced-params-reset
          onClick={onReset}
          type="button"
        >
          <RotateCcw size={14} />
          {t('chat.advancedParamsReset')}
        </button>
      </div>

      <div className="chat-advanced-params-fields">
        {/* Custom system prompt — per-conversation, sent as a role:system message */}
        <label className="chat-advanced-params-field chat-advanced-params-system-prompt">
          <div className="chat-advanced-params-field-header">
            <span>{t('chat.systemPromptTitle')}</span>
          </div>
          <textarea
            className="chat-advanced-params-system-prompt-input"
            data-chat-system-prompt
            onChange={(e) => onSystemPromptChange(e.target.value)}
            placeholder={t('chat.systemPromptPlaceholder')}
            rows={3}
            value={params.systemPrompt}
          />
          <p className="chat-advanced-params-system-prompt-hint">
            {t('chat.systemPromptHint')}
          </p>
        </label>

        {/* Temperature */}
        <label className="chat-advanced-params-field">
          <div className="chat-advanced-params-field-header">
            <span>{t('chat.advancedParamsTemperature')}</span>
            <input
              className="chat-advanced-params-number"
              max={2}
              min={0}
              onChange={(e) => {
                const v = parseFloat(e.target.value)
                if (Number.isFinite(v)) onChange('temperature', Math.min(2, Math.max(0, v)))
              }}
              step={0.01}
              type="number"
              value={params.temperature}
            />
          </div>
          <input
            className="chat-advanced-params-slider"
            max={2}
            min={0}
            onChange={(e) => onChange('temperature', parseFloat(e.target.value))}
            step={0.01}
            type="range"
            value={params.temperature}
          />
        </label>

        {/* Top P */}
        <label className="chat-advanced-params-field">
          <div className="chat-advanced-params-field-header">
            <span>{t('chat.advancedParamsTopP')}</span>
            <input
              className="chat-advanced-params-number"
              max={1}
              min={0}
              onChange={(e) => {
                const v = parseFloat(e.target.value)
                if (Number.isFinite(v)) onChange('topP', Math.min(1, Math.max(0, v)))
              }}
              step={0.01}
              type="number"
              value={params.topP}
            />
          </div>
          <input
            className="chat-advanced-params-slider"
            max={1}
            min={0}
            onChange={(e) => onChange('topP', parseFloat(e.target.value))}
            step={0.01}
            type="range"
            value={params.topP}
          />
        </label>

        {/* Max Tokens */}
        <label className="chat-advanced-params-field">
          <div className="chat-advanced-params-field-header">
            <span>{t('chat.advancedParamsMaxTokens')}</span>
            <input
              className="chat-advanced-params-number"
              max={32768}
              min={1}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10)
                if (Number.isFinite(v) && v > 0) onChange('maxTokens', Math.min(32768, Math.max(1, v)))
              }}
              step={1}
              type="number"
              value={params.maxTokens}
            />
          </div>
          <input
            className="chat-advanced-params-slider"
            max={32768}
            min={1}
            onChange={(e) => onChange('maxTokens', parseInt(e.target.value, 10))}
            step={1}
            type="range"
            value={params.maxTokens}
          />
        </label>

        {/* Frequency penalty */}
        <label className="chat-advanced-params-field">
          <div className="chat-advanced-params-field-header">
            <span>{t('chat.advancedParamsFrequencyPenalty')}</span>
            <input
              className="chat-advanced-params-number"
              max={2}
              min={-2}
              onChange={(e) => {
                const v = parseFloat(e.target.value)
                if (Number.isFinite(v)) onChange('frequencyPenalty', Math.min(2, Math.max(-2, v)))
              }}
              step={0.1}
              type="number"
              value={params.frequencyPenalty}
            />
          </div>
          <input
            className="chat-advanced-params-slider"
            max={2}
            min={-2}
            onChange={(e) => onChange('frequencyPenalty', parseFloat(e.target.value))}
            step={0.1}
            type="range"
            value={params.frequencyPenalty}
          />
        </label>

        {/* Presence penalty */}
        <label className="chat-advanced-params-field">
          <div className="chat-advanced-params-field-header">
            <span>{t('chat.advancedParamsPresencePenalty')}</span>
            <input
              className="chat-advanced-params-number"
              max={2}
              min={-2}
              onChange={(e) => {
                const v = parseFloat(e.target.value)
                if (Number.isFinite(v)) onChange('presencePenalty', Math.min(2, Math.max(-2, v)))
              }}
              step={0.1}
              type="number"
              value={params.presencePenalty}
            />
          </div>
          <input
            className="chat-advanced-params-slider"
            max={2}
            min={-2}
            onChange={(e) => onChange('presencePenalty', parseFloat(e.target.value))}
            step={0.1}
            type="range"
            value={params.presencePenalty}
          />
        </label>

        {/* Seed — optional; empty = unset */}
        <label className="chat-advanced-params-field">
          <div className="chat-advanced-params-field-header">
            <span>{t('chat.advancedParamsSeed')}</span>
            <input
              className="chat-advanced-params-number"
              data-chat-seed
              onChange={(e) => {
                const raw = e.target.value.trim()
                if (raw === '') {
                  onSeedChange(null)
                  return
                }
                const v = parseInt(raw, 10)
                if (Number.isFinite(v)) onSeedChange(v)
              }}
              placeholder={t('chat.advancedParamsSeedPlaceholder')}
              step={1}
              type="number"
              value={params.seed ?? ''}
            />
          </div>
        </label>

        {/* Stop sequences — comma or newline separated */}
        <label className="chat-advanced-params-field">
          <div className="chat-advanced-params-field-header">
            <span>{t('chat.advancedParamsStop')}</span>
          </div>
          <input
            className="chat-advanced-params-text"
            data-chat-stop
            onChange={(e) => onStopChange(e.target.value)}
            placeholder={t('chat.advancedParamsStopPlaceholder')}
            type="text"
            value={params.stop}
          />
        </label>
      </div>
    </div>
  )
}

import { Sparkles } from 'lucide-react'
import { useI18n } from '#/lib/i18n'

export type ChatCategory = 'flagship' | 'roleplay' | 'coding' | 'reasoning'
export function EmptyState({
  onPickCategory,
  providers,
}: {
  onPickCategory: (category: ChatCategory) => void
  providers: Partial<Record<ChatCategory, string[]>>
}) {
  const { t } = useI18n()
  const categories: ChatCategory[] = [
    'flagship',
    'roleplay',
    'coding',
    'reasoning',
  ]
  return (
    <div className="chat-empty-state" data-chat-empty-state="true">
      <div className="chat-category-grid">
        {categories.map((id) => (
          <button
            className="chat-category-card"
            data-slot="chat-category"
            data-chat-category-card={id}
            key={id}
            onClick={() => onPickCategory(id)}
            type="button"
          >
            <span className="chat-category-card-label">
              {t(`chatReference.${id}`)}
            </span>
            <span className="chat-provider-badges">
              {providers[id]?.length ? (
                providers[id]?.map((provider) => (
                  <span
                    key={provider}
                    className={`chat-provider-badge provider-${provider.toLowerCase().replace(/[^a-z]/g, '')}`}
                    title={provider}
                    aria-label={provider}
                  >
                    {provider.slice(0, 2).toUpperCase()}
                  </span>
                ))
              ) : (
                <span className="chat-provider-badge">
                  <Sparkles size={16} />
                </span>
              )}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

export function PromptSuggestions({
  onUsePrompt,
}: {
  onUsePrompt: (text: string) => void
}) {
  const { t } = useI18n()
  return (
    <div className="chat-prompt-suggestion-row">
      {['carWash', 'decimal', 'strawberry', 'poem', 'anagram'].map((id) => (
        <button
          type="button"
          className="chat-prompt-suggestion-card"
          data-slot="chat-prompt"
          data-chat-prompt-suggestion="true"
          key={id}
          onClick={() => onUsePrompt(t(`chatReference.prompt.${id}.text`))}
        >
          <strong>{t(`chatReference.prompt.${id}.title`)}</strong>
          <span>{t(`chatReference.prompt.${id}.subtitle`)}</span>
        </button>
      ))}
    </div>
  )
}

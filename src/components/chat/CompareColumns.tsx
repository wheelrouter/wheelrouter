import { modelInstanceKey } from '#/lib/chat/model-instances'
import type { ChatMessage } from '#/lib/chat/use-chat-rooms'
import { MessageBubble } from '#/components/chat/MessageBubble'
import { useI18n } from '#/lib/i18n'
import './compare-columns.css'

export type CompareColumnItem = {
  modelId: string
  instanceId?: string
  messages: ChatMessage[]
  streaming: boolean
}

export function CompareColumns(props: {
  columns: Array<CompareColumnItem>
  onRegenerate?: (modelId?: string, modelInstanceId?: string) => void
  modelColors?: Readonly<Record<string, string | undefined>>
  modelNames?: Readonly<Record<string, string | undefined>>
  onEdit?: (messageId: string, content: string) => void
  onDelete?: (messageId: string) => void
  onBranch?: (messageId: string) => void
  actionsDisabled?: boolean
}) {
  const { columns, onRegenerate } = props
  const { t } = useI18n()

  return (
    <div data-chat-compare-columns={columns.length > 1 ? 'multi' : 'single'}>
      {columns.map((column) => {
        // Regenerate is offered only on the column's most recent settled reply.
        const lastAssistantId = [...column.messages]
          .reverse()
          .find((message) => message.role === 'assistant' && message.status !== 'pending')?.id

        return (
          <div
            key={column.instanceId ?? column.modelId}
            aria-label={props.modelNames?.[column.modelId] ?? column.modelId}
            data-chat-compare-column={column.instanceId ?? column.modelId}
            data-chat-compare-column-streaming={column.streaming ? 'true' : 'false'}
            tabIndex={columns.length > 1 ? 0 : undefined}
          >
            {columns.length > 1 && (
              <header data-chat-compare-column-header={column.modelId}>
                <span data-chat-compare-column-model={column.modelId} title={column.modelId}>{props.modelNames?.[column.modelId] ?? column.modelId}</span>
                {column.streaming && (
                  <span data-chat-compare-column-status="streaming" role="status">
                    <span aria-hidden="true" data-chat-compare-column-streaming-indicator="true" />
                    {t('chat.assistantStreaming')}
                  </span>
                )}
              </header>
            )}
            <div data-chat-compare-column-messages={column.modelId}>
              {column.messages.map((message) => (
                <MessageBubble
                  content={message.content}
                  key={message.id}
                  messageId={message.id}
                  modelId={message.modelId}
                  modelName={message.modelId ? props.modelNames?.[message.modelId] : undefined}
                  totalTokens={message.totalTokens}
                  generationId={message.generationId}
                  actionsDisabled={props.actionsDisabled}
                  onEdit={props.onEdit ? (content) => props.onEdit?.(message.id, content) : undefined}
                  onDelete={props.onDelete ? () => props.onDelete?.(message.id) : undefined}
                  onBranch={props.onBranch ? () => props.onBranch?.(message.id) : undefined}
                  modelColor={props.modelColors?.[column.instanceId ?? column.modelId]}
                  onRegenerate={
                    onRegenerate && message.id === lastAssistantId
                      ? () => onRegenerate(message.modelId, modelInstanceKey(message))
                      : undefined
                  }
                  role={message.role}
                  status={message.status}
                  timestamp={message.createdAt}
                  toolCalls={message.toolCalls}
                />
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

import type { ChatMessage } from './use-chat-rooms'
import { modelInstanceKey } from './model-instances'

/** A selected instance owns its column, even when its siblings are hidden or removed. */
export function buildCompareColumns(
  messages: ChatMessage[],
  selectedModels: Array<{ id: string; instanceId?: string }>,
): Array<{ modelId: string; instanceId?: string; messages: ChatMessage[]; streaming: boolean }> {
  if (selectedModels.length === 0) {
    return [{ modelId: '', messages, streaming: [...messages].reverse().find((message) => message.role === 'assistant')?.status === 'pending' }]
  }
  return selectedModels.map((model) => {
    const columnMessages = messages.filter((message) =>
      message.role !== 'assistant' || modelInstanceKey(message) === (model.instanceId ?? model.id),
    )
    const lastAssistant = [...columnMessages].reverse().find((message) => message.role === 'assistant')
    return { modelId: model.id, instanceId: model.instanceId, messages: columnMessages, streaming: lastAssistant?.status === 'pending' }
  })
}

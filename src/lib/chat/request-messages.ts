import { buildChatUserContent, type ChatAttachment } from './chat-attachments'
import type { ChatMessage } from './use-chat-rooms'
import type { AdvancedParams } from './use-advanced-params'

const LANGUAGE_INSTRUCTION =
  'Respond in the same language the user writes in. If the user writes in Chinese (中文), respond in Chinese. If in English, respond in English. Do not respond in Korean or other languages unless explicitly asked.'

export function buildChatRequestMessages(input: {
  content: string
  history: readonly ChatMessage[]
  attachments?: readonly ChatAttachment[]
  systemPrompt?: string
  reuseLastUserMessage?: boolean
}) {
  let history = [...input.history]
  if (input.reuseLastUserMessage) {
    // Retry/regeneration replaces the last prompt in the request, not just in
    // the UI. Exclude its old reply and append the prompt exactly once.
    let lastUser = -1
    for (let index = history.length - 1; index >= 0; index--) {
      if (history[index].role === 'user') { lastUser = index; break }
    }
    if (lastUser >= 0) history = history.slice(0, lastUser)
  }
  return [
    { role: 'system' as const, content: LANGUAGE_INSTRUCTION },
    ...(input.systemPrompt?.trim()
      ? [{ role: 'system' as const, content: input.systemPrompt.trim() }]
      : []),
    ...history.filter(message =>
      (message.role === 'assistant' || message.role === 'user') &&
      message.status !== 'error' && message.status !== 'pending',
    ).slice(-8).map(message => ({ role: message.role, content: message.content })),
    { role: 'user' as const, content: buildChatUserContent(input.content, input.attachments ?? []) },
  ]
}

export function buildOptionalSamplingParams(params: AdvancedParams): Record<string, unknown> {
  const body: Record<string, unknown> = {}
  if (params.frequencyPenalty !== 0) body.frequency_penalty = params.frequencyPenalty
  if (params.presencePenalty !== 0) body.presence_penalty = params.presencePenalty
  if (params.seed !== null && Number.isFinite(params.seed)) body.seed = params.seed
  const stop = params.stop.split(/[,\n]/).map(value => value.trim()).filter(Boolean)
  if (stop.length) body.stop = stop
  return body
}

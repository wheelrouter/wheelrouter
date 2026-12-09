import { describe, expect, it } from 'vitest'
import { buildChatRequestMessages } from './request-messages'
import type { ChatMessage } from './use-chat-rooms'

const history: ChatMessage[] = [
  { id: 'q1', role: 'user', content: 'first', createdAt: '2026-11-01T00:00:00Z', status: 'sent' },
  { id: 'a1', role: 'assistant', content: 'answer', createdAt: '2026-11-01T00:00:01Z', status: 'sent' },
  { id: 'q2', role: 'user', content: 'retry this', createdAt: '2026-11-01T00:00:02Z', status: 'sent' },
  { id: 'a2', role: 'assistant', content: 'old reply', createdAt: '2026-11-01T00:00:03Z', status: 'sent' },
]

describe('merged chat request assembly', () => {
  it('resends the last prompt once and excludes its old answer', () => {
    const messages = buildChatRequestMessages({ content: 'retry this', history, reuseLastUserMessage: true })
    expect(messages.map(message => message.content)).toEqual([
      expect.stringContaining('same language'), 'first', 'answer', 'retry this',
    ])
  })

  it('preserves intentional repeated prompts during a normal send', () => {
    const messages = buildChatRequestMessages({ content: 'retry this', history })
    expect(messages.filter(message => message.content === 'retry this')).toHaveLength(2)
  })

  it('keeps custom and language instructions separate without mutating room history', () => {
    const snapshot = structuredClone(history)
    const messages = buildChatRequestMessages({ content: 'next', history, systemPrompt: '  concise  ' })
    expect(messages[1]).toEqual({ role: 'system', content: 'concise' })
    expect(history).toEqual(snapshot)
  })
})

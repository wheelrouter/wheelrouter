import { describe, expect, it } from 'vitest'
import { buildCompareColumns } from './compare-columns'
import type { ChatMessage } from './use-chat-rooms'

const canonical = 'vendor/model'
const messages: ChatMessage[] = [
  { id: 'user', role: 'user', content: 'Question', createdAt: '' },
  { id: 'original', role: 'assistant', content: 'First answer', modelId: canonical, createdAt: '', status: 'sent' },
  { id: 'duplicate', role: 'assistant', content: 'Second answer', modelId: canonical, modelInstanceId: 'instance-b', createdAt: '', status: 'pending' },
]
describe('Comparison columns preserve instance boundaries', () => {
  it('excludes the original history when only the duplicate remains selected', () => {
    const columns = buildCompareColumns(messages, [{ id: canonical, instanceId: 'instance-b' }])
    expect(columns[0].messages.map((message) => message.id)).toEqual(['user', 'duplicate'])
    expect(columns[0].streaming).toBe(true)
  })
  it('does not leak a hidden duplicate or its pending state into the remaining original column', () => {
    const columns = buildCompareColumns(messages, [{ id: canonical, instanceId: canonical }])
    expect(columns[0].messages.map((message) => message.id)).toEqual(['user', 'original'])
    expect(columns[0].streaming).toBe(false)
  })
  it('preserves complete history after all model selections are cleared', () => {
    expect(buildCompareColumns(messages, [])[0].messages).toEqual(messages)
  })
})

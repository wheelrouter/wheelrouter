import { describe, expect, it } from 'vitest'
import { readChatMessageMetadata } from './message-metadata'

describe('saved display metadata', () => {
  it('retains valid zero and real generation identifiers', () => {
    expect(readChatMessageMetadata({ totalTokens: 0, generationId: 'gen/123' })).toEqual({ totalTokens: 0, generationId: 'gen/123' })
  })
  it('does not turn missing or invalid usage into zero', () => {
    for (const value of [undefined, null, -1, 1.5, NaN, Infinity, '37']) expect(readChatMessageMetadata({ totalTokens: value }).totalTokens).toBeUndefined()
    expect(readChatMessageMetadata({ generationId: '<script>' }).generationId).toBeUndefined()
  })
})

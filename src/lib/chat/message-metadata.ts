/** Display metadata only; never use client-saved values for billing. */
export type ChatMessageMetadata = { totalTokens?: number; generationId?: string }

export function readChatMessageMetadata(value: Record<string, unknown>): ChatMessageMetadata {
  return {
    totalTokens: typeof value.totalTokens === 'number' && Number.isSafeInteger(value.totalTokens) && value.totalTokens >= 0 ? value.totalTokens : undefined,
    generationId: typeof value.generationId === 'string' && value.generationId.length <= 200 && /^[\w./:-]+$/.test(value.generationId) ? value.generationId : undefined,
  }
}

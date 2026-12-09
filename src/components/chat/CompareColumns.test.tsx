// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { CompareColumns } from '#/components/chat/CompareColumns'

afterEach(cleanup)

vi.mock('#/components/chat/MessageBubble', () => ({
  MessageBubble: ({ messageId }: { messageId: string }) => <div data-message-id={messageId} />,
}))

describe('CompareColumns conversation state', () => {
  it('exposes the readable model name and streaming state on each comparison column', () => {
    const { container } = render(
      <CompareColumns
        columns={[
          {
            modelId: 'openai/gpt-5.6-sol',
            messages: [],
            streaming: true,
          },
          {
            modelId: 'anthropic/claude-sonnet-4',
            messages: [],
            streaming: false,
          },
        ]}
        modelNames={{ 'openai/gpt-5.6-sol': 'GPT-5.6 Sol' }}
      />,
    )

    expect(screen.getByText('GPT-5.6 Sol').getAttribute('title')).toBe('openai/gpt-5.6-sol')
    expect(screen.getByRole('status').textContent).toBe('chat.assistantStreaming')
    expect(container.querySelectorAll('[data-chat-compare-column][tabindex="0"]')).toHaveLength(2)
    expect(container.querySelector('[data-chat-compare-column-streaming="false"] [role="status"]')).toBeNull()
  })
})

// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { MessageBubble } from '#/components/chat/MessageBubble'

afterEach(cleanup)

const reply = { content: 'Hello **world**', messageId: 'reply', modelId: 'openai/gpt-5.6-sol', modelName: 'GPT-5.6 Sol', role: 'assistant' as const, status: 'sent' as const, timestamp: '2026-09-21T01:52:22Z' }

describe('reference response card', () => {
  it('keeps the rendered turn, response card, body, and footer hierarchy aligned with component CSS', () => {
    const { container } = render(<MessageBubble {...reply} totalTokens={37} />)
    const turn = container.querySelector('[data-chat-message-role="assistant"].chat-message-turn.assistant')
    const card = turn?.querySelector(':scope > .chat-response-card.assistant')

    expect(card?.querySelector(':scope > .chat-response-body')).toBeTruthy()
    expect(turn?.querySelector(':scope > .chat-turn-footer')).toBeTruthy()
    expect(card?.querySelector('.chat-turn-footer')).toBeNull()
  })

  it('shows a readable model name and places actions outside the card', () => {
    const { container } = render(<MessageBubble {...reply} totalTokens={37} />)
    expect(screen.getByText('GPT-5.6 Sol')).toBeTruthy()
    expect(container.querySelector('.chat-response-header .chat-model-brand-icon')).toBeTruthy()
    expect(container.querySelector('.chat-response-card [data-chat-message-actions]')).toBeNull()
    expect(screen.getByText('37 tok')).toBeTruthy()
    expect(container.textContent).not.toContain('$0')
  })
  it('copies raw markdown and opens metadata without inventing missing usage', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    render(<MessageBubble {...reply} />)
    fireEvent.click(screen.getByLabelText('chat.copyMessage'))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(reply.content))
    fireEvent.click(screen.getByLabelText('chat.messageMore'))
    fireEvent.click(screen.getByText('chat.messageMetadata'))
    expect(screen.getByText('chat.messageUnavailable')).toBeTruthy()
    expect(screen.getByText(reply.modelId)).toBeTruthy()
  })
  it('dismisses overflow with Escape and exposes a real support link', () => {
    render(<MessageBubble {...reply} />)
    fireEvent.click(screen.getByLabelText('chat.messageMore'))
    expect(screen.getByRole('link', { name: 'chat.reportFeedback' }).getAttribute('href')).toBe('/support')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('link', { name: 'chat.reportFeedback' })).toBeNull()
  })
  it('edits only on Save and requires confirmation before deletion', () => {
    const onEdit = vi.fn(), onDelete = vi.fn()
    render(<MessageBubble {...reply} onEdit={onEdit} onDelete={onDelete} />)
    fireEvent.click(screen.getByLabelText('chat.editMessage'))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Edited reply' } })
    expect(onEdit).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('chat.messageSave'))
    expect(onEdit).toHaveBeenCalledWith('Edited reply')
    fireEvent.click(screen.getByLabelText('chat.deleteMessage'))
    expect(onDelete).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('chat.deleteMessage'))
    expect(onDelete).toHaveBeenCalledOnce()
  })
  it('disables mutations during another in-flight request', () => {
    render(<MessageBubble {...reply} actionsDisabled onEdit={vi.fn()} onDelete={vi.fn()} onRegenerate={vi.fn()} />)
    for (const label of ['chat.editMessage', 'chat.deleteMessage', 'chat.regenerate']) expect(screen.getByLabelText(label).hasAttribute('disabled')).toBe(true)
  })
  it('labels streaming and failed assistant turns without exposing actions mid-stream', () => {
    const { container, rerender } = render(<MessageBubble {...reply} content="Partial reply" status="pending" />)
    expect(screen.getByRole('status').textContent).toBe('chat.assistantStreaming')
    expect(container.querySelector('[data-chat-message-status="pending"] .chat-message-status-dot')).toBeTruthy()
    expect(container.querySelector('[data-chat-message-actions]')).toBeNull()

    rerender(<MessageBubble {...reply} content="provider_not_configured" status="error" />)
    expect(screen.getByRole('status').textContent).toBe('chat.requestFailed')
    expect(screen.getByRole('alert')).toBeTruthy()
  })
})

describe('MessageBubble tool calls', () => {
  it('shows a concise configuration error and keeps raw diagnostics collapsed', () => {
    const { container } = render(<MessageBubble
      content="错误码: provider_not_configured\n错误信息: GEMINI_API_KEY is not configured on this gateway."
      messageId="failed-message" modelId="gemini/gemini-2.5-flash"
      role="assistant" status="error" timestamp="2026-09-14T00:00:00Z"
    />)
    expect(screen.getByRole('alert').textContent).toBe('chat.consumerFailureBody.provider_not_configured')
    const details = container.querySelector('details')!
    expect(details.open).toBe(false)
    expect(details.textContent).toContain('GEMINI_API_KEY')
  })
  it('renders a pure tool call as structured requested work', () => {
    const { container } = render(
      <MessageBubble
        content=""
        messageId="message-1"
        modelId="openai/gpt-4.1-mini"
        role="assistant"
        status="sent"
        timestamp="2026-07-18T08:00:00.000Z"
        toolCalls={[
          {
            function: {
              arguments: '{"city":"Paris"}',
              name: 'get_weather',
            },
            id: 'call_weather',
            index: 0,
            type: 'function',
          },
        ]}
      />,
    )

    expect(screen.getByText('get_weather')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('Requested')
    expect(screen.getByText('Arguments')).toBeTruthy()
    expect(
      screen.getByLabelText('get_weather tool arguments').textContent,
    ).toContain('"city": "Paris"')
    expect(
      container.querySelector('[data-chat-tool-call="call_weather"]'),
    ).toBeTruthy()
    expect(
      container.querySelector(
        '[data-chat-tool-call="call_weather"][data-tool-status="requested"] pre[tabindex="0"]',
      ),
    ).toBeTruthy()
  })
})

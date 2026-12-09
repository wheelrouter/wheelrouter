// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { EmptyState } from '#/components/chat/EmptyState'

afterEach(cleanup)

vi.mock('#/lib/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}))

describe('Chat empty-state categories', () => {
  it('offers the reference reasoning category and forwards its selection', () => {
    const onPickCategory = vi.fn()
    const { container } = render(
      <EmptyState
        onPickCategory={onPickCategory}
        providers={{ reasoning: ['openai', 'anthropic'] }}
      />,
    )

    expect(container.querySelector('[data-chat-category-card="recent"]')).toBeNull()
    const reasoning = container.querySelector<HTMLButtonElement>(
      '[data-chat-category-card="reasoning"]',
    )
    expect(reasoning).not.toBeNull()
    expect(screen.getByText('chatReference.reasoning')).toBeTruthy()
    expect(screen.getByLabelText('openai')).toBeTruthy()
    expect(screen.getByLabelText('anthropic')).toBeTruthy()

    fireEvent.click(reasoning!)
    expect(onPickCategory).toHaveBeenCalledWith('reasoning')
  })
})

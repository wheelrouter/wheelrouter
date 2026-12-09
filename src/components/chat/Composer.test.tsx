// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createRef, useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

const translate = (key: string) => key
vi.mock('#/lib/i18n', () => ({
  useI18n: () => ({ t: translate, locale: 'en' }),
}))

import { Composer } from './Composer'
import type { ChatAttachment } from '#/lib/chat/chat-attachments'

afterEach(cleanup)

function renderComposer() {
  const onToggleParams = vi.fn()
  const onDatetimeEnabledChange = vi.fn()
  render(
    <Composer
      balanceLabel="$5"
      canRetry={false}
      costLabel={null}
      disabled={false}
      onChange={vi.fn()}
      onDatetimeEnabledChange={onDatetimeEnabledChange}
      onRetry={vi.fn()}
      onSend={vi.fn()}
      onStop={vi.fn()}
      onToggleParams={onToggleParams}
      paramsActive={false}
      sending={false}
      value=""
    />,
  )
  return { onDatetimeEnabledChange, onToggleParams }
}

it('keeps the compact composer DOM aligned with its scoped layout selectors', () => {
  const { container } = render(
    <Composer
      balanceLabel="$5"
      canRetry={false}
      costLabel={null}
      onChange={vi.fn()}
      onRetry={vi.fn()}
      onSend={vi.fn()}
      onStop={vi.fn()}
      onToggleParams={vi.fn()}
      paramsActive={false}
      sending={false}
      value="Ready to send"
    />,
  )

  const composer = container.querySelector('[data-chat-composer].chat-composer-box')
  const toolbar = composer?.querySelector(':scope > .chat-composer-toolbar')

  expect(composer?.querySelector(':scope > .chat-composer-textarea')).toBeTruthy()
  expect(screen.getByRole('textbox', { name: 'chatReference.ask' }).getAttribute('rows')).toBe('1')
  expect(screen.getByRole('textbox', { name: 'chatReference.ask' }).getAttribute('style')).toContain('min-height: 28px')
  expect(toolbar?.querySelector(':scope > .chat-composer-toolbar-left')).toBeTruthy()
  expect(toolbar?.querySelector(':scope > .chat-composer-toolbar-right')).toBeTruthy()
  expect(toolbar?.querySelector('[data-chat-attach]')).toBeTruthy()
  expect(toolbar?.querySelector('[data-chat-send]')).toBeTruthy()
})

it('exposes the textarea for parent-managed focus recovery', () => {
  const inputRef = createRef<HTMLTextAreaElement>()
  render(
    <Composer
      balanceLabel="$5"
      canRetry={false}
      costLabel={null}
      inputRef={inputRef}
      onChange={vi.fn()}
      onRetry={vi.fn()}
      onSend={vi.fn()}
      onStop={vi.fn()}
      onToggleParams={vi.fn()}
      paramsActive={false}
      sending={false}
      value=""
    />,
  )

  expect(inputRef.current).toBe(
    screen.getByRole('textbox', { name: 'chatReference.ask' }),
  )
})

it('shows the OpenRouter-style add menu without pretending unavailable features work', () => {
  renderComposer()
  fireEvent.click(screen.getByRole('button', { name: 'chat.addContent' }))
  expect(screen.getByRole('menu', { name: 'chat.addContent' })).toBeTruthy()
  expect(screen.getByRole('menuitem', { name: /chat.attachFiles/ }).hasAttribute('disabled')).toBe(true)
  expect(screen.getByRole('menuitem', { name: /chat.generateImage/ }).hasAttribute('disabled')).toBe(true)
  expect(screen.getByRole('menuitem', { name: /chat.createArtifactMenu/ }).hasAttribute('disabled')).toBe(true)
})

it('shows truthful server-tool availability and keeps configuration connected', () => {
  const { onDatetimeEnabledChange, onToggleParams } = renderComposer()
  fireEvent.click(screen.getByRole('button', { name: 'chat.serverTools' }))
  expect(screen.getByRole('switch', { name: /chat.toolWebSearch/ }).hasAttribute('disabled')).toBe(true)
  expect(screen.getByRole('switch', { name: /chat.toolShell/ }).hasAttribute('disabled')).toBe(true)
  const datetime = screen.getByRole('switch', { name: /chat.toolDatetime/ })
  expect(datetime.hasAttribute('disabled')).toBe(false)
  fireEvent.click(datetime)
  expect(onDatetimeEnabledChange).toHaveBeenCalledWith(true)
  expect(screen.getByRole('link', { name: /chat.toolFusion/ }).getAttribute('href')).toBe('/fusion')
  fireEvent.click(screen.getByRole('button', { name: /chat.configure/ }))
  expect(onToggleParams).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('switch', { name: /chat.toolWebSearch/ })).toBeNull()
})

it('keeps the add and tools popovers mutually exclusive', () => {
  renderComposer()
  fireEvent.click(screen.getByRole('button', { name: 'chat.addContent' }))
  fireEvent.click(screen.getByRole('button', { name: 'chat.serverTools' }))
  expect(screen.queryByRole('menu', { name: 'chat.addContent' })).toBeNull()
  expect(screen.getByRole('switch', { name: /chat.toolDatetime/ }).hasAttribute('disabled')).toBe(false)
})

it('exposes real persisted chat-memory controls', () => {
  const onMemoryChange = vi.fn()
  render(
    <Composer
      balanceLabel="$5"
      canRetry={false}
      costLabel={null}
      disabled={false}
      memoryEnabled
      memoryMaxMessages={12}
      onChange={vi.fn()}
      onMemoryChange={onMemoryChange}
      onRetry={vi.fn()}
      onSend={vi.fn()}
      onStop={vi.fn()}
      onToggleParams={vi.fn()}
      paramsActive={false}
      sending={false}
      value=""
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'chat.memory' }))
  expect(screen.getByText('chat.memorySummary')).toBeTruthy()
  fireEvent.click(screen.getByRole('switch', { name: 'chat.memoryToggle' }))
  expect(onMemoryChange).toHaveBeenCalledWith(false, 12)
  fireEvent.change(screen.getByRole('slider', { name: 'chat.memoryMessages' }), { target: { value: '20' } })
  expect(onMemoryChange).toHaveBeenCalledWith(true, 20)
})

it('selects a supported file, shows a ready chip, and removes it', async () => {
  function AttachmentComposer() {
    const [attachments, setAttachments] = useState<ChatAttachment[]>([])
    return (
      <Composer
        acceptedAttachmentKinds={['image']}
        attachments={attachments}
        balanceLabel="$5"
        canRetry={false}
        costLabel={null}
        onAttachmentsChange={setAttachments}
        onChange={vi.fn()}
        onRetry={vi.fn()}
        onSend={vi.fn()}
        onStop={vi.fn()}
        onToggleParams={vi.fn()}
        paramsActive={false}
        sending={false}
        value="describe it"
      />
    )
  }
  render(<AttachmentComposer />)
  fireEvent.click(screen.getByRole('button', { name: 'chat.addContent' }))
  fireEvent.click(screen.getByRole('menuitem', { name: /chat.attachFiles/ }))
  fireEvent.change(screen.getByLabelText('chat.attachFiles'), {
    target: { files: [new File(['image'], 'diagram.png', { type: 'image/png' })] },
  })
  await waitFor(() => expect(screen.getByText('diagram.png')).toBeTruthy())
  expect(screen.getByText(/chat.attachmentReady/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /chat.removeAttachment diagram.png/ }))
  expect(screen.queryByText('diagram.png')).toBeNull()
})

it('lets macOS select common text and code files even when their MIME type is empty', async () => {
  function AttachmentComposer() {
    const [attachments, setAttachments] = useState<ChatAttachment[]>([])
    return (
      <Composer
        acceptedAttachmentKinds={['text']}
        attachments={attachments}
        balanceLabel="$5"
        canRetry={false}
        costLabel={null}
        onAttachmentsChange={setAttachments}
        onChange={vi.fn()}
        onRetry={vi.fn()}
        onSend={vi.fn()}
        onStop={vi.fn()}
        onToggleParams={vi.fn()}
        paramsActive={false}
        sending={false}
        value="summarize"
      />
    )
  }

  render(<AttachmentComposer />)
  const input = screen.getByLabelText('chat.attachFiles')
  fireEvent.change(input, {
    target: { files: [new File(['# Notes'], 'NOTES.md', { type: '' })] },
  })
  await waitFor(() => expect(screen.getByText('NOTES.md')).toBeTruthy())
})

it('keeps a readable Markdown file attached while model capabilities refresh', async () => {
  function AttachmentComposer() {
    const [attachments, setAttachments] = useState<ChatAttachment[]>([])
    return (
      <Composer
        acceptedAttachmentKinds={['image']}
        attachments={attachments}
        balanceLabel="$5"
        canRetry={false}
        costLabel={null}
        onAttachmentsChange={setAttachments}
        onChange={vi.fn()}
        onRetry={vi.fn()}
        onSend={vi.fn()}
        onStop={vi.fn()}
        onToggleParams={vi.fn()}
        paramsActive={false}
        sending={false}
        value="summarize"
      />
    )
  }

  render(<AttachmentComposer />)
  fireEvent.change(screen.getByLabelText('chat.attachFiles'), {
    target: { files: [new File(['# Design'], 'DESIGN.md', { type: 'text/markdown' })] },
  })

  await waitFor(() => expect(screen.getByText('DESIGN.md')).toBeTruthy())
  expect(screen.queryByRole('alert')).toBeNull()
})

it('does not restrict the native picker to a MIME or extension whitelist', () => {
  renderComposer()
  expect(screen.getByLabelText('chat.attachFiles').hasAttribute('accept')).toBe(false)
})

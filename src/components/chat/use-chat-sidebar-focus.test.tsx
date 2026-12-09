// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { useState } from 'react'

import { useChatSidebarFocus } from './use-chat-sidebar-focus'

afterEach(cleanup)

function FocusHarness({ modal = true }: { modal?: boolean }) {
  const [collapsed, setCollapsed] = useState(true)
  const {
    composerInputRef,
    requestFocusAfterSidebarChange,
    sidebarCloseButtonRef,
    sidebarOpenButtonRef,
    sidebarRef,
  } = useChatSidebarFocus(collapsed, modal, () => setCollapsed(true))

  return (
    <>
      {collapsed ? (
        <button
          onClick={() => {
            requestFocusAfterSidebarChange('sidebar')
            setCollapsed(false)
          }}
          ref={sidebarOpenButtonRef}
          type="button"
        >
          Open rooms
        </button>
      ) : (
        <aside ref={sidebarRef}>
          <button
            onClick={() => {
              requestFocusAfterSidebarChange('opener')
              setCollapsed(true)
            }}
            ref={sidebarCloseButtonRef}
            type="button"
          >
            Close rooms
          </button>
          <button
            onClick={() => {
              requestFocusAfterSidebarChange('composer')
              setCollapsed(true)
            }}
            type="button"
          >
            Select room
          </button>
        </aside>
      )}
      <textarea aria-label="Composer" ref={composerInputRef} />
      <button type="button">Main action</button>
    </>
  )
}

it('moves focus into the sidebar and restores it to the opener on dismissal', () => {
  render(<FocusHarness />)

  fireEvent.click(screen.getByRole('button', { name: 'Open rooms' }))
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: 'Close rooms' }),
  )

  fireEvent.click(screen.getByRole('button', { name: 'Close rooms' }))
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: 'Open rooms' }),
  )
})

it('moves focus to the composer after selecting a room', () => {
  render(<FocusHarness />)

  fireEvent.click(screen.getByRole('button', { name: 'Open rooms' }))
  fireEvent.click(screen.getByRole('button', { name: 'Select room' }))

  expect(document.activeElement).toBe(
    screen.getByRole('textbox', { name: 'Composer' }),
  )
})

it('dismisses the mobile sidebar with Escape and restores opener focus', () => {
  render(<FocusHarness />)
  fireEvent.click(screen.getByRole('button', { name: 'Open rooms' }))

  fireEvent.keyDown(document, { key: 'Escape' })

  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: 'Open rooms' }),
  )
})

it('keeps forward and reverse tab focus inside an open mobile sidebar', () => {
  render(<FocusHarness />)
  fireEvent.click(screen.getByRole('button', { name: 'Open rooms' }))

  const first = screen.getByRole('button', { name: 'Close rooms' })
  const last = screen.getByRole('button', { name: 'Select room' })

  expect(fireEvent.keyDown(first, { key: 'Tab', shiftKey: true })).toBe(false)
  expect(document.activeElement).toBe(last)

  expect(fireEvent.keyDown(last, { key: 'Tab' })).toBe(false)
  expect(document.activeElement).toBe(first)

  screen.getByRole('button', { name: 'Main action' }).focus()
  expect(fireEvent.keyDown(document, { key: 'Tab' })).toBe(false)
  expect(document.activeElement).toBe(first)
})

it('does not constrain tab focus for the desktop sidebar', () => {
  render(<FocusHarness modal={false} />)
  fireEvent.click(screen.getByRole('button', { name: 'Open rooms' }))

  const last = screen.getByRole('button', { name: 'Select room' })
  last.focus()
  expect(fireEvent.keyDown(last, { key: 'Tab' })).toBe(true)
  expect(document.activeElement).toBe(last)
})

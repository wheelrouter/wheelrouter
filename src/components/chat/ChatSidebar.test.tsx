// @vitest-environment jsdom

import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { ChatSidebar } from './ChatSidebar'
import type { ChatRoom } from '#/lib/chat/use-chat-rooms'

vi.mock('#/lib/i18n', () => ({
  useI18n: () => ({ locale: 'en-US', t: (key: string) => key }),
}))

afterEach(cleanup)

const rooms: ChatRoom[] = [
  {
    id: 'room-a',
    messages: [],
    modelIds: ['openai/gpt-5.6-sol'],
    title: 'Room Alpha',
    updatedAt: '2026-09-23T08:00:00.000Z',
  },
  {
    id: 'room-b',
    messages: [],
    modelIds: ['anthropic/claude-sonnet'],
    title: 'Room Beta',
    updatedAt: '2026-09-22T08:00:00.000Z',
  },
]

function sidebar(
  activeRoomId: string,
  onSelect: (roomId: string) => void,
  modal = false,
) {
  return <ChatSidebar
    activeRoomId={activeRoomId}
    expanded
    editingRoomId={null}
    editingRoomTitle=""
    footer={null}
    modal={modal}
    onDelete={vi.fn()}
    onEditingRoomTitleChange={vi.fn()}
    onNew={vi.fn()}
    onQuery={vi.fn()}
    onRename={vi.fn()}
    onRenameCancel={vi.fn()}
    onRenameKeyDown={vi.fn()}
    onRenameSave={vi.fn()}
    onSelect={onSelect}
    onToggleSidebar={vi.fn()}
    query=""
    roomActionStatus={null}
    rooms={rooms}
    roomSyncStatus={null}
    visibleRooms={rooms}
  />
}

it('exposes exactly one current room and keeps room selection connected', () => {
  const onSelect = vi.fn()
  const view = render(sidebar('room-a', onSelect))
  const roomA = view.container.querySelector<HTMLButtonElement>('[data-chat-room-row="room-a"] .chat-room-open')!
  const roomB = view.container.querySelector<HTMLButtonElement>('[data-chat-room-row="room-b"] .chat-room-open')!
  const toggle = view.getByRole('button', { name: 'chat.toggleSidebar' })

  expect(view.container.querySelector('#chat-room-sidebar')).not.toBeNull()
  expect(toggle.getAttribute('aria-controls')).toBe('chat-room-sidebar')
  expect(toggle.getAttribute('aria-expanded')).toBe('true')

  expect(view.container.querySelectorAll('.chat-room-open[aria-current="page"]')).toHaveLength(1)
  expect(roomA.getAttribute('aria-current')).toBe('page')
  expect(roomB.hasAttribute('aria-current')).toBe(false)

  fireEvent.click(roomB)
  expect(onSelect).toHaveBeenCalledWith('room-b')

  view.rerender(sidebar('room-b', onSelect))
  expect(view.container.querySelectorAll('.chat-room-open[aria-current="page"]')).toHaveLength(1)
  expect(roomA.hasAttribute('aria-current')).toBe(false)
  expect(roomB.getAttribute('aria-current')).toBe('page')
})

it('only exposes dialog semantics when used as a mobile drawer', () => {
  const view = render(sidebar('room-a', vi.fn()))
  const desktopSidebar = view.container.querySelector('#chat-room-sidebar')!
  expect(desktopSidebar.hasAttribute('role')).toBe(false)
  expect(desktopSidebar.hasAttribute('aria-modal')).toBe(false)

  view.rerender(sidebar('room-a', vi.fn(), true))
  const mobileSidebar = view.container.querySelector('#chat-room-sidebar')!
  expect(mobileSidebar.getAttribute('role')).toBe('dialog')
  expect(mobileSidebar.getAttribute('aria-modal')).toBe('true')
  expect(mobileSidebar.getAttribute('aria-label')).toBe('common.chat')
})

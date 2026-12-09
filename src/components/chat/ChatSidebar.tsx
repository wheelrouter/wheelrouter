import {
  Fragment,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react'
import {
  Check,
  CheckCircle2,
  MessageSquareText,
  PanelLeft,
  Pencil,
  Search,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react'

import { useI18n } from '#/lib/i18n'
import type { ChatRoom } from '#/lib/chat/use-chat-rooms'

export type ChatSidebarProps = {
  expanded: boolean
  closeButtonRef?: Ref<HTMLButtonElement>
  modal: boolean
  sidebarRef?: Ref<HTMLElement>
  onToggleSidebar: () => void
  footer: ReactNode
  rooms: Array<ChatRoom>
  activeRoomId: string
  onNew: () => void
  onSelect: (roomId: string) => void
  onRename: (room: ChatRoom) => void
  onDelete: (roomId: string | string[]) => void
  query: string
  onQuery: (query: string) => void
  // Editing state — owned by useChatRooms, threaded through here so the
  // rename input can be rendered inline inside the sidebar.
  editingRoomId: string | null
  editingRoomTitle: string
  onEditingRoomTitleChange: (title: string) => void
  onRenameKeyDown: (
    event: KeyboardEvent<HTMLInputElement>,
    roomId: string,
  ) => void
  onRenameSave: (roomId: string) => void
  onRenameCancel: () => void
  roomActionStatus: string | null
  roomSyncStatus: string | null
  visibleRooms: Array<ChatRoom>
}

export function ChatSidebar({
  expanded,
  closeButtonRef,
  modal,
  sidebarRef,
  onToggleSidebar,
  footer,
  onNew,
  onSelect,
  onRename,
  onDelete,
  query,
  onQuery,
  editingRoomId,
  editingRoomTitle,
  onEditingRoomTitleChange,
  onRenameKeyDown,
  onRenameSave,
  onRenameCancel,
  roomActionStatus,
  roomSyncStatus,
  visibleRooms,
  activeRoomId,
}: ChatSidebarProps) {
  const { t, locale } = useI18n()
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const month = (date: string) =>
    new Date(date).toLocaleDateString(locale, {
      month: 'long',
      year: 'numeric',
    })

  return (
    <aside
      aria-label={modal ? t('common.chat') : undefined}
      aria-modal={modal || undefined}
      className="chat-sidebar"
      data-chat-room-sidebar="true"
      id="chat-room-sidebar"
      ref={sidebarRef}
      role={modal ? 'dialog' : undefined}
    >
      <div className="chat-sidebar-brand">
        <span className="chat-sidebar-title">{t('common.chat')}</span>
        <button
          aria-controls="chat-room-sidebar"
          aria-expanded={expanded}
          aria-label={t('chat.toggleSidebar')}
          className="chat-icon-button"
          onClick={onToggleSidebar}
          ref={closeButtonRef}
          type="button"
        >
          <PanelLeft size={18} />
        </button>
      </div>

      <button
        className="chat-new-room"
        data-chat-new-room="true"
        onClick={onNew}
        type="button"
      >
        <SquarePen size={16} />
        {t('chat.newChat')}
        <span>⌘/</span>
      </button>

      <label className="chat-room-search">
        <Search size={18} />
        <input
          aria-label={t('chat.searchRooms')}
          onChange={(event) => onQuery(event.target.value)}
          placeholder={t('chat.searchRooms')}
          value={query}
        />
      </label>

      <div className="chat-room-count">
        <span>
          {visibleRooms.length} {t('chat.rooms')}
        </span>
        <button
          type="button"
          onClick={() => {
            setSelecting(!selecting)
            setSelected([])
          }}
        >
          {t(selecting ? 'chat.roomRenameCancel' : 'chat.select')}
        </button>
      </div>
      <div
        className="chat-room-sync"
        data-chat-room-server-sync={
          roomSyncStatus ?? t('chat.roomSyncLocalOnly')
        }
      >
        <CheckCircle2 size={15} />
        <span>{roomSyncStatus ?? t('chat.roomSyncLocalOnly')}</span>
      </div>
      {roomActionStatus ? (
        <p
          className="chat-room-action-status"
          data-chat-room-action-status="true"
        >
          {roomActionStatus}
        </p>
      ) : null}

      {selecting && selected.length > 0 && (
        <button
          className="chat-delete-selected"
          type="button"
          onClick={() => {
            if (window.confirm(t('chatReference.deleteConfirm'))) {
              onDelete(selected)
              setSelected([])
              setSelecting(false)
            }
          }}
        >
          {t('chatReference.deleteSelected')} ({selected.length})
        </button>
      )}
      <div className="chat-room-list">
        {visibleRooms.map((room, index) => {
          const isActiveRoom = room.id === activeRoomId
          const isEditingRoom = editingRoomId === room.id

          return (
            <Fragment key={room.id}>
              {(index === 0 ||
                month(room.updatedAt) !==
                  month(visibleRooms[index - 1].updatedAt)) && (
                <div className="chat-room-month">{month(room.updatedAt)}</div>
              )}
              <div
                className={`chat-room-row ${isActiveRoom ? 'active' : ''}`}
                data-chat-room-row={room.id}
                key={room.id}
              >
                {selecting && (
                  <input
                    type="checkbox"
                    aria-label={room.title}
                    checked={selected.includes(room.id)}
                    onChange={(event) =>
                      setSelected((current) =>
                        event.target.checked
                          ? [...current, room.id]
                          : current.filter((id) => id !== room.id),
                      )
                    }
                  />
                )}
                {isEditingRoom ? (
                  <label className="chat-room-title-edit">
                    <MessageSquareText size={17} />
                    <input
                      aria-label={t('chat.roomRenameInput')}
                      autoFocus
                      data-chat-room-title-input="true"
                      onChange={(event) =>
                        onEditingRoomTitleChange(event.target.value)
                      }
                      onKeyDown={(event) => onRenameKeyDown(event, room.id)}
                      value={editingRoomTitle}
                    />
                  </label>
                ) : (
                  <button
                    aria-current={isActiveRoom ? 'page' : undefined}
                    className="chat-room-open"
                    onClick={() => onSelect(room.id)}
                    type="button"
                  >
                    <MessageSquareText size={17} />
                    <span>{room.title}</span>
                    <small>{room.modelIds[0]}</small>
                  </button>
                )}

                <div className="chat-room-actions">
                  {isEditingRoom ? (
                    <>
                      <button
                        aria-label={t('chat.roomRenameSave')}
                        data-chat-room-rename-save="true"
                        onClick={() => onRenameSave(room.id)}
                        type="button"
                      >
                        <Check size={15} />
                      </button>
                      <button
                        aria-label={t('chat.roomRenameCancel')}
                        onClick={onRenameCancel}
                        type="button"
                      >
                        <X size={15} />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        aria-label={t('chat.roomRename')}
                        data-chat-room-rename="true"
                        onClick={() => onRename(room)}
                        type="button"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        aria-label={t('chat.roomDelete')}
                        data-chat-room-delete="true"
                        onClick={() => void onDelete(room.id)}
                        type="button"
                      >
                        <Trash2 size={15} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </Fragment>
          )
        })}
        {visibleRooms.length === 0 ? (
          <p className="muted" data-chat-room-empty="true">
            {t('chat.noMatchingRooms')}
          </p>
        ) : null}
      </div>
      {footer}
    </aside>
  )
}

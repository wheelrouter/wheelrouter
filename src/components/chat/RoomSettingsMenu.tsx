import {
  Copy,
  Download,
  EllipsisVertical,
  Eraser,
  FileText,
  MonitorCog,
  SlidersHorizontal,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import roomSettingsMenuStyles from "./room-settings-menu.css?url";

type RoomSettingsAction =
  | "parameters"
  | "displayPreferences"
  | "duplicateRoom"
  | "exportRoom"
  | "getMarkdown"
  | "importRoom"
  | "clearModels"
  | "clearChat";

export type RoomSettingsMenuLabels = {
  menu: string;
  parameters: string;
  displayPreferences: string;
  duplicateRoom: string;
  exportRoom: string;
  getMarkdown: string;
  importRoom: string;
  clearModels: string;
  clearChat: string;
  confirmClearModels: string;
  confirmClearChat: string;
  cancel: string;
  confirm: string;
};

export type RoomSettingsMenuProps = {
  labels: RoomSettingsMenuLabels;
  onOpenParameters: () => void;
  onOpenDisplayPreferences: () => void;
  onDuplicateRoom: () => void;
  onExportRoom: () => void;
  onGetMarkdown: () => void;
  onImportRoom: (file: File) => void;
  onClearModels: () => void;
  onClearChat: () => void;
  disabled?: boolean | Partial<Record<RoomSettingsAction, boolean>>;
};

function actionDisabled(
  disabled: RoomSettingsMenuProps["disabled"],
  action: RoomSettingsAction,
) {
  return disabled === true || (typeof disabled === "object" && disabled[action]);
}

export function RoomSettingsMenu({
  labels,
  onOpenParameters,
  onOpenDisplayPreferences,
  onDuplicateRoom,
  onExportRoom,
  onGetMarkdown,
  onImportRoom,
  onClearModels,
  onClearChat,
  disabled = false,
}: RoomSettingsMenuProps) {
  const id = useId();
  const menuId = `${id}-room-settings-menu`;
  const confirmationTitleId = `${id}-room-settings-confirmation`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const clearModelsRef = useRef<HTMLButtonElement>(null);
  const clearChatRef = useRef<HTMLButtonElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<
    "clearModels" | "clearChat" | null
  >(null);

  function close(restoreFocus = false) {
    setOpen(false);
    setConfirmation(null);
    if (restoreFocus) triggerRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: PointerEvent) {
      if (!(event.target instanceof Node)) return;
      if (
        !popoverRef.current?.contains(event.target) &&
        !triggerRef.current?.contains(event.target)
      ) {
        close(true);
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      close(true);
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (confirmation) {
      confirmRef.current?.focus();
      return;
    }
    popoverRef.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')
      ?.focus();
  }, [confirmation, open]);

  useEffect(() => {
    if (disabled === true && open) close(true);
  }, [disabled, open]);

  const confirmLabel =
    confirmation === "clearModels"
      ? labels.confirmClearModels
      : labels.confirmClearChat;

  function moveMenuFocus(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled)',
      ),
    );
    if (items.length === 0) return;
    event.preventDefault();
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    const nextIndex =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? items.length - 1
          : event.key === "ArrowDown"
            ? (currentIndex + 1 + items.length) % items.length
            : (currentIndex - 1 + items.length) % items.length;
    items[nextIndex]?.focus();
  }

  return (
    <div className="chat-room-settings">
      <link
        rel="stylesheet"
        href={roomSettingsMenuStyles}
        precedence="chat-room-settings-menu"
      />
      <button
        ref={triggerRef}
        type="button"
        className="chat-room-settings-trigger"
        aria-label={labels.menu}
        aria-haspopup="menu"
        aria-controls={menuId}
        aria-expanded={open}
        data-chat-room-settings-trigger="true"
        disabled={disabled === true}
        onClick={() => {
          if (open) close();
          else setOpen(true);
        }}
      >
        <EllipsisVertical size={18} aria-hidden="true" />
      </button>

      {open ? (
        <div
          ref={popoverRef}
          id={menuId}
          className="chat-room-settings-popover"
          data-chat-room-settings-popover="true"
        >
          {confirmation ? (
            <div
              className="chat-room-settings-confirmation"
              role="alertdialog"
              aria-modal="false"
              aria-labelledby={confirmationTitleId}
              data-chat-room-settings-confirmation={confirmation}
            >
              <p id={confirmationTitleId}>{confirmLabel}</p>
              <div className="chat-room-settings-confirmation-actions">
                <button
                  type="button"
                  className="chat-room-settings-cancel"
                  onClick={() => {
                    const returnTarget =
                      confirmation === "clearModels"
                        ? clearModelsRef.current
                        : clearChatRef.current;
                    setConfirmation(null);
                    requestAnimationFrame(() => returnTarget?.focus());
                  }}
                >
                  {labels.cancel}
                </button>
                <button
                  ref={confirmRef}
                  type="button"
                  className="chat-room-settings-confirm"
                  onClick={() => {
                    if (confirmation === "clearModels") onClearModels();
                    else onClearChat();
                    close(true);
                  }}
                >
                  {labels.confirm}
                </button>
              </div>
            </div>
          ) : (
            <div
              role="menu"
              aria-label={labels.menu}
              data-chat-room-settings-menu="true"
              onKeyDown={moveMenuFocus}
            >
              <button
                type="button"
                role="menuitem"
                data-chat-room-settings-action="parameters"
                disabled={actionDisabled(disabled, "parameters")}
                onClick={() => {
                  onOpenParameters();
                  close(true);
                }}
              >
                <SlidersHorizontal size={16} aria-hidden="true" />
                {labels.parameters}
              </button>
              <button
                type="button"
                role="menuitem"
                data-chat-room-settings-action="display-preferences"
                disabled={actionDisabled(disabled, "displayPreferences")}
                onClick={() => {
                  onOpenDisplayPreferences();
                  close(true);
                }}
              >
                <MonitorCog size={16} aria-hidden="true" />
                {labels.displayPreferences}
              </button>
              <button
                type="button"
                role="menuitem"
                data-chat-room-settings-action="duplicate-room"
                disabled={actionDisabled(disabled, "duplicateRoom")}
                onClick={() => {
                  onDuplicateRoom();
                  close(true);
                }}
              >
                <Copy size={16} aria-hidden="true" />
                {labels.duplicateRoom}
              </button>
              <button
                type="button"
                role="menuitem"
                data-chat-room-settings-action="export-room"
                disabled={actionDisabled(disabled, "exportRoom")}
                onClick={() => {
                  onExportRoom();
                  close(true);
                }}
              >
                <Download size={16} aria-hidden="true" />
                {labels.exportRoom}
              </button>
              <button
                type="button"
                role="menuitem"
                data-chat-room-settings-action="get-markdown"
                disabled={actionDisabled(disabled, "getMarkdown")}
                onClick={() => {
                  onGetMarkdown();
                  close(true);
                }}
              >
                <FileText size={16} aria-hidden="true" />
                {labels.getMarkdown}
              </button>
              <button
                type="button"
                role="menuitem"
                data-chat-room-settings-action="import-room"
                disabled={actionDisabled(disabled, "importRoom")}
                onClick={() => importInputRef.current?.click()}
              >
                <Upload size={16} aria-hidden="true" />
                {labels.importRoom}
              </button>
              <input
                ref={importInputRef}
                className="chat-room-settings-file-input"
                type="file"
                accept="application/json,.json"
                data-chat-room-settings-import-input="true"
                tabIndex={-1}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  if (!file) return;
                  onImportRoom(file);
                  close(true);
                }}
              />
              <button
                ref={clearModelsRef}
                type="button"
                role="menuitem"
                data-chat-room-settings-action="clear-models"
                disabled={actionDisabled(disabled, "clearModels")}
                onClick={() => setConfirmation("clearModels")}
              >
                <Eraser size={16} aria-hidden="true" />
                {labels.clearModels}
              </button>
              <button
                ref={clearChatRef}
                type="button"
                role="menuitem"
                className="chat-room-settings-destructive"
                data-chat-room-settings-action="clear-chat"
                disabled={actionDisabled(disabled, "clearChat")}
                onClick={() => setConfirmation("clearChat")}
              >
                <Trash2 size={16} aria-hidden="true" />
                {labels.clearChat}
              </button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

import { useEffect, useId, useRef, useState } from "react";

import "./session-history-control.css";

export type SessionHistoryControlProps = {
  enabled: boolean;
  disabled?: boolean;
  signedIn: boolean;
  labels: {
    title: string;
    description: string;
    enabled: string;
    disabled: string;
    existingHistoryUnchanged: string;
    deleteSavedHistory: string;
    confirmDeleteSavedHistory: string;
    cancel: string;
    confirm: string;
    exportAccountHistory: string;
    exportAccountHistorySignInRequired: string;
    exportingAccountHistory: string;
    accountHistoryExported: string;
    accountHistoryExportFailed: string;
  };
  onEnabledChange: (enabled: boolean) => void;
  onDeleteSavedHistory: () => void;
};

export function SessionHistoryControl({
  enabled,
  disabled = false,
  signedIn,
  labels,
  onEnabledChange,
  onDeleteSavedHistory,
}: SessionHistoryControlProps) {
  const titleId = useId();
  const descriptionId = useId();
  const existingHistoryId = useId();
  const statusId = useId();
  const confirmationTitleId = useId();
  const exportStatusId = useId();
  const deleteTriggerRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const restoreDeleteTriggerFocusRef = useRef(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [exportStatus, setExportStatus] = useState<
    "idle" | "loading" | "success" | "error"
  >("idle");

  const exportStatusLabel = !signedIn
    ? labels.exportAccountHistorySignInRequired
    : exportStatus === "loading"
      ? labels.exportingAccountHistory
      : exportStatus === "success"
        ? labels.accountHistoryExported
        : exportStatus === "error"
          ? labels.accountHistoryExportFailed
          : "";

  async function exportAccountHistory() {
    if (!signedIn || disabled || exportStatus === "loading") return;

    setExportStatus("loading");
    try {
      const response = await fetch("/api/chat/rooms/export", {
        credentials: "same-origin",
        headers: { accept: "application/json" },
        method: "GET",
      });
      if (!response.ok)
        throw new Error(`Chat history export failed (${response.status})`);

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = getDownloadFilename(
        response.headers.get("content-disposition"),
      );
      anchor.hidden = true;
      document.body.append(anchor);
      try {
        anchor.click();
      } finally {
        anchor.remove();
        URL.revokeObjectURL(objectUrl);
      }
      setExportStatus("success");
    } catch {
      setExportStatus("error");
    }
  }

  function closeConfirmation(restoreFocus = false) {
    restoreDeleteTriggerFocusRef.current = restoreFocus;
    setConfirmingDelete(false);
  }

  useEffect(() => {
    if (!confirmingDelete) return;

    cancelRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      closeConfirmation(true);
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [confirmingDelete]);

  useEffect(() => {
    if (confirmingDelete || !restoreDeleteTriggerFocusRef.current) return;
    restoreDeleteTriggerFocusRef.current = false;
    deleteTriggerRef.current?.focus();
  }, [confirmingDelete]);

  useEffect(() => {
    if (disabled && confirmingDelete) closeConfirmation();
  }, [disabled, confirmingDelete]);

  return (
    <div
      className="chat-session-history-control"
      data-chat-session-history="control"
    >
      <div className="chat-session-history-copy">
        <strong id={titleId}>{labels.title}</strong>
        <span id={descriptionId}>{labels.description}</span>
        <span className="chat-session-history-existing" id={existingHistoryId}>
          {labels.existingHistoryUnchanged}
        </span>
      </div>
      <div className="chat-session-history-action">
        <span
          aria-live="polite"
          className="chat-session-history-status"
          data-chat-session-history="status"
          id={statusId}
        >
          {enabled ? labels.enabled : labels.disabled}
        </span>
        <button
          aria-checked={enabled}
          aria-describedby={`${descriptionId} ${existingHistoryId} ${statusId}`}
          aria-labelledby={titleId}
          className="chat-session-history-switch"
          data-chat-session-history="switch"
          disabled={disabled}
          onClick={() => onEnabledChange(!enabled)}
          role="switch"
          type="button"
        >
          <span aria-hidden="true" className="chat-session-history-thumb" />
        </button>
      </div>
      <div className="chat-session-history-secondary-actions">
        <span
          aria-live="polite"
          className="chat-session-history-export-status"
          data-chat-session-history="export-status"
          id={exportStatusId}
        >
          {exportStatusLabel}
        </span>
        <button
          aria-describedby={exportStatusId}
          className="chat-session-history-export"
          data-chat-session-history="export"
          disabled={disabled || !signedIn || exportStatus === "loading"}
          onClick={() => void exportAccountHistory()}
          type="button"
        >
          {labels.exportAccountHistory}
        </button>
        <button
          ref={deleteTriggerRef}
          className="chat-session-history-delete"
          data-chat-session-history="delete"
          disabled={disabled}
          onClick={() => setConfirmingDelete(true)}
          type="button"
        >
          {labels.deleteSavedHistory}
        </button>
      </div>
      {confirmingDelete ? (
        <div
          aria-labelledby={confirmationTitleId}
          aria-modal="false"
          className="chat-session-history-confirmation"
          data-chat-session-history="delete-confirmation"
          role="alertdialog"
        >
          <p id={confirmationTitleId}>{labels.confirmDeleteSavedHistory}</p>
          <div className="chat-session-history-confirmation-actions">
            <button
              ref={cancelRef}
              className="chat-session-history-cancel"
              onClick={() => closeConfirmation(true)}
              type="button"
            >
              {labels.cancel}
            </button>
            <button
              className="chat-session-history-confirm"
              onClick={() => {
                onDeleteSavedHistory();
                closeConfirmation(true);
              }}
              type="button"
            >
              {labels.confirm}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function getDownloadFilename(contentDisposition: string | null) {
  const encodedFilename = contentDisposition?.match(
    /filename\*=UTF-8''([^;]+)/i,
  )?.[1];
  if (encodedFilename) {
    try {
      return decodeURIComponent(encodedFilename.replace(/^"|"$/g, ""));
    } catch {
      // Fall through to a plain filename or the stable local fallback.
    }
  }

  const plainFilename = contentDisposition?.match(
    /filename=(?:"([^"]+)"|([^;]+))/i,
  );
  return (
    plainFilename?.[1]?.trim() ??
    plainFilename?.[2]?.trim() ??
    "chat-history.json"
  );
}

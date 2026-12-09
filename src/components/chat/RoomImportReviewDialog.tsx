import { useEffect, useId, useRef } from "react";

export type RoomImportReviewDialogProps = {
  labels: {
    cancel: string;
    confirm: string;
    messages: string;
    models: string;
    notice: string;
    title: string;
  };
  room: {
    messageCount: number;
    modelCount: number;
    title: string;
  };
  onCancel: () => void;
  onConfirm: () => void;
};

const focusableSelector = [
  "button:not([disabled])",
  "[href]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

export function RoomImportReviewDialog({
  labels,
  room,
  onCancel,
  onConfirm,
}: RoomImportReviewDialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const onCancelRef = useRef(onCancel);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  useEffect(() => {
    returnFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    confirmRef.current?.focus();

    function keepFocusInDialog(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancelRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const controls = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(focusableSelector) ??
          [],
      );
      const first = controls[0];
      const last = controls.at(-1);
      if (!first || !last) return;
      const activeElement = document.activeElement;
      if (!dialogRef.current?.contains(activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", keepFocusInDialog);
    return () => {
      document.removeEventListener("keydown", keepFocusInDialog);
      document.body.style.overflow = previousOverflow;
      returnFocusRef.current?.focus();
    };
  }, []);

  return (
    <div
      className="chat-room-import-backdrop"
      data-chat-room-import-review="true"
      role="presentation"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <section
        ref={dialogRef}
        className="chat-room-import-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h2 id={titleId}>{labels.title}</h2>
        <strong>{room.title}</strong>
        <p>
          {room.messageCount} {labels.messages} · {room.modelCount}{" "}
          {labels.models}
        </p>
        <p>{labels.notice}</p>
        <div className="chat-room-import-actions">
          <button type="button" onClick={onCancel}>
            {labels.cancel}
          </button>
          <button ref={confirmRef} type="button" onClick={onConfirm}>
            {labels.confirm}
          </button>
        </div>
      </section>
    </div>
  );
}

import { useEffect, useId, useRef } from "react";

import "./display-preferences-dialog.css";

export type ChatDisplayPreferences = {
  density: "comfortable" | "compact";
  lineWidth: "standard" | "wide";
};

export type DisplayPreferencesDialogLabels = {
  title: string;
  description: string;
  density: string;
  comfortable: string;
  compact: string;
  lineWidth: string;
  standard: string;
  wide: string;
  close: string;
};

type DisplayPreferencesDialogProps = {
  open: boolean;
  value: ChatDisplayPreferences;
  labels: DisplayPreferencesDialogLabels;
  onChange: (next: ChatDisplayPreferences) => void;
  onClose: () => void;
};

const focusableSelector = [
  "button:not([disabled])",
  "[href]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

export function DisplayPreferencesDialog({
  open,
  value,
  labels,
  onChange,
  onClose,
}: DisplayPreferencesDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;

    returnFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    closeButtonRef.current?.focus();

    function getFocusableControls() {
      return Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(focusableSelector) ??
          [],
      );
    }

    function keepFocusInDialog(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;

      const controls = getFocusableControls();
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

    function recaptureEscapedFocus(event: FocusEvent) {
      if (dialogRef.current?.contains(event.target as Node)) return;
      const first = getFocusableControls()[0];
      (first ?? dialogRef.current)?.focus();
    }

    document.addEventListener("keydown", keepFocusInDialog);
    document.addEventListener("focusin", recaptureEscapedFocus);

    return () => {
      document.removeEventListener("keydown", keepFocusInDialog);
      document.removeEventListener("focusin", recaptureEscapedFocus);
      document.body.style.overflow = previousOverflow;
      returnFocusRef.current?.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="chat-display-preferences-backdrop"
      data-chat-display-preferences="backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        aria-describedby={descriptionId}
        aria-labelledby={titleId}
        aria-modal="true"
        className="chat-display-preferences-dialog"
        data-chat-display-preferences="dialog"
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        <header className="chat-display-preferences-header">
          <div>
            <h2 id={titleId}>{labels.title}</h2>
            <p id={descriptionId}>{labels.description}</p>
          </div>
          <button
            aria-label={labels.close}
            className="chat-display-preferences-close"
            onClick={onClose}
            ref={closeButtonRef}
            type="button"
          >
            <span aria-hidden="true">×</span>
          </button>
        </header>

        <fieldset className="chat-display-preferences-group">
          <legend>{labels.density}</legend>
          <div className="chat-display-preferences-options">
            <label>
              <input
                checked={value.density === "comfortable"}
                name="chat-display-density"
                onChange={() => onChange({ ...value, density: "comfortable" })}
                type="radio"
                value="comfortable"
              />
              <span>{labels.comfortable}</span>
            </label>
            <label>
              <input
                checked={value.density === "compact"}
                name="chat-display-density"
                onChange={() => onChange({ ...value, density: "compact" })}
                type="radio"
                value="compact"
              />
              <span>{labels.compact}</span>
            </label>
          </div>
        </fieldset>

        <fieldset className="chat-display-preferences-group">
          <legend>{labels.lineWidth}</legend>
          <div className="chat-display-preferences-options">
            <label>
              <input
                checked={value.lineWidth === "standard"}
                name="chat-display-line-width"
                onChange={() => onChange({ ...value, lineWidth: "standard" })}
                type="radio"
                value="standard"
              />
              <span>{labels.standard}</span>
            </label>
            <label>
              <input
                checked={value.lineWidth === "wide"}
                name="chat-display-line-width"
                onChange={() => onChange({ ...value, lineWidth: "wide" })}
                type="radio"
                value="wide"
              />
              <span>{labels.wide}</span>
            </label>
          </div>
        </fieldset>
      </section>
    </div>
  );
}

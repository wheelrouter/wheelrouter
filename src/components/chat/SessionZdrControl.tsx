import { useId } from "react";

import "./session-zdr-control.css";

export type SessionZdrControlProps = {
  enabled: boolean;
  disabled?: boolean;
  labels: {
    title: string;
    description: string;
    enabled: string;
    disabled: string;
  };
  onChange: (enabled: boolean) => void;
};

export function SessionZdrControl({
  enabled,
  disabled = false,
  labels,
  onChange,
}: SessionZdrControlProps) {
  const titleId = useId();
  const descriptionId = useId();
  const statusId = useId();

  return (
    <div
      className="chat-session-zdr-control"
      data-chat-session-zdr="control"
    >
      <div className="chat-session-zdr-copy">
        <strong id={titleId}>{labels.title}</strong>
        <span id={descriptionId}>{labels.description}</span>
      </div>
      <div className="chat-session-zdr-action">
        <span
          aria-live="polite"
          className="chat-session-zdr-status"
          data-chat-session-zdr="status"
          id={statusId}
        >
          {enabled ? labels.enabled : labels.disabled}
        </span>
        <button
          aria-checked={enabled}
          aria-describedby={`${descriptionId} ${statusId}`}
          aria-labelledby={titleId}
          className="chat-session-zdr-switch"
          data-chat-session-zdr="switch"
          disabled={disabled}
          onClick={() => onChange(!enabled)}
          role="switch"
          type="button"
        >
          <span aria-hidden="true" className="chat-session-zdr-thumb" />
        </button>
      </div>
    </div>
  );
}

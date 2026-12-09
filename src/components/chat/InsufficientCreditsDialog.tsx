import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { useI18n } from "#/lib/i18n";

export function InsufficientCreditsDialog({
  onClose,
  onFreeModels,
}: {
  onClose: () => void;
  onFreeModels: () => void;
}) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={dialogRef}
      className="chat-credits-dialog"
      aria-labelledby="chat-credits-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <button
        className="chat-credits-close"
        aria-label={t("chatCredits.close")}
        onClick={onClose}
        type="button"
      >
        <X size={18} />
      </button>
      <h2 id="chat-credits-title">{t("chatCredits.title")}</h2>
      <p>{t("chatCredits.body")}</p>
      <a className="chat-credits-buy" href="/dashboard#credits">
        {t("chatCredits.buy")}
      </a>
      <div className="chat-credits-divider">
        <span />
        {t("chatCredits.or")}
        <span />
      </div>
      <button
        className="chat-credits-free"
        type="button"
        onClick={onFreeModels}
      >
        {t("chatCredits.free")}
      </button>
    </dialog>
  );
}

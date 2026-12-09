import { useEffect, useRef, useState } from "react";
import { authClient } from "#/lib/auth-client";
import { useI18n } from "#/lib/i18n";

export function AccountProfileEditor({
  name,
  email,
}: {
  name: string;
  email: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <button
        className="or-outline-btn"
        type="button"
        onClick={() => {
          setDraft(name);
          setError("");
          setOpen(true);
        }}
      >
        {t("section.prefManage")}
      </button>
      {open && (
        <ModalSurface
          title={t("dashboard.profile")}
          onClose={() => setOpen(false)}
        >
          <form
            className="account-profile-form"
            onSubmit={async (event) => {
              event.preventDefault();
              setBusy(true);
              setError("");
              try {
                const result = await authClient.updateUser({
                  name: draft.trim(),
                });
                if (result.error)
                  setError(
                    result.error.message ?? t("profileSummary.saveError"),
                  );
                else {
                  setOpen(false);
                  window.location.reload();
                }
              } catch {
                setError(t("profileSummary.saveError"));
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              {t("workspaceList.name")}
              <input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                maxLength={100}
                required
              />
            </label>
            <label>
              {t("profileSummary.email")}
              <input value={email} readOnly type="email" />
            </label>
            {error && <p role="alert">{error}</p>}
            <button type="submit" disabled={busy || !draft.trim()}>
              {t("profileSummary.save")}
            </button>
          </form>
        </ModalSurface>
      )}
    </>
  );
}

function ModalSurface({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useI18n();
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="account-profile-dialog"
      onCancel={onClose}
      aria-label={title}
    >
      <button
        data-slot="profile-close"
        className="profile-dialog-close"
        type="button"
        aria-label={t("profileSummary.close")}
        onClick={onClose}
      >
        ×
      </button>
      <h2>{title}</h2>
      {children}
    </dialog>
  );
}

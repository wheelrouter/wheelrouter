import { Archive, EllipsisVertical } from "lucide-react";
import { useI18n } from "#/lib/i18n";

type Workspace = {
  id: string;
  name: string;
  description: string | null;
  daily_budget: number | null;
  weekly_budget: number | null;
  monthly_budget: number | null;
  lifetime_budget: number | null;
};
export function WorkspaceListTable({
  workspaces,
  keys,
  defaultWorkspaceId,
  onOpen,
  onKeys,
  onSettings,
}: {
  workspaces: Workspace[];
  keys: { workspaceId: string | null }[];
  defaultWorkspaceId: string | undefined;
  onOpen: (id: string) => void;
  onKeys: (id: string) => void;
  onSettings: (id: string) => void;
}) {
  const { t, locale } = useI18n();
  const money = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  });
  return (
    <div className="workspace-list-scroll">
      <table className="workspace-list-table">
        <thead>
          <tr>
            {["name", "description", "budget", "keys", "actions"].map((key) => (
              <th key={key} scope="col">
                {key === "actions" ? (
                  <span className="sr-only">{t("workspaceList.actions")}</span>
                ) : (
                  t(`workspaceList.${key}`)
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {workspaces.map((ws) => {
            const count = keys.filter(
              (key) =>
                key.workspaceId === ws.id ||
                (!key.workspaceId && ws.id === defaultWorkspaceId),
            ).length;
            const budgets = (
              ["daily", "weekly", "monthly", "lifetime"] as const
            ).flatMap((interval) =>
              ws[`${interval}_budget`] === null
                ? []
                : [
                    `${money.format(ws[`${interval}_budget`]!)} ${t(`workspaceList.${interval}`)}`,
                  ],
            );
            return (
              <tr key={ws.id}>
                <td>
                  <button
                    data-slot="workspace-name"
                    className="workspace-name-link"
                    onClick={() => onOpen(ws.id)}
                  >
                    <Archive size={17} />
                    <span>{ws.name}</span>
                  </button>
                </td>
                <td
                  className="workspace-description"
                  title={ws.description ?? undefined}
                >
                  {ws.description || (
                    <em>{t("workspaceList.noDescription")}</em>
                  )}
                </td>
                <td className="workspace-budget">
                  {budgets.length
                    ? budgets.map((value) => <span key={value}>{value}</span>)
                    : t("workspaceList.noLimit")}
                </td>
                <td>
                  <button
                    data-slot="workspace-keys"
                    className="workspace-key-count"
                    aria-label={`${ws.name}: ${t("workspaceList.keys")}`}
                    onClick={() => onKeys(ws.id)}
                  >
                    {count}
                  </button>
                </td>
                <td>
                  <details className="workspace-row-actions">
                    <summary
                      aria-label={`${ws.name}: ${t("workspaceList.actions")}`}
                    >
                      <EllipsisVertical size={18} />
                    </summary>
                    <div>
                      <button
                        data-slot="workspace-action"
                        onClick={(event) => {
                          event.currentTarget
                            .closest("details")
                            ?.removeAttribute("open");
                          onOpen(ws.id);
                        }}
                      >
                        {t("workspaceList.open")}
                      </button>
                      <button
                        data-slot="workspace-action"
                        onClick={(event) => {
                          event.currentTarget
                            .closest("details")
                            ?.removeAttribute("open");
                          onSettings(ws.id);
                        }}
                      >
                        {t("dashboard.preferences")}
                      </button>
                    </div>
                  </details>
                </td>
              </tr>
            );
          })}
          {workspaces.length === 0 && (
            <tr>
              <td colSpan={5} className="workspace-empty">
                {t("workspaceList.empty")}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

import { Link } from "@tanstack/react-router";
import {
  Archive,
  ChartNoAxesColumn,
  ChevronDown,
  CreditCard,
  FlaskConical,
  List,
  LogOut,
  Monitor,
  Moon,
  Settings,
  Sun,
  UserRound,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { authClient } from "#/lib/auth-client";
import { useI18n } from "#/lib/i18n";

const ACCOUNT_MENU_LINKS = [
  {
    to: "/dashboard",
    hash: "workspaces",
    label: "dashboard.workspaces",
    icon: Archive,
  },
  {
    to: "/dashboard",
    hash: "profile",
    label: "dashboard.profile",
    icon: UserRound,
  },
  {
    to: "/dashboard",
    hash: "usage",
    label: "dashboard.activity",
    icon: ChartNoAxesColumn,
  },
  { to: "/dashboard", hash: "logs", label: "dashboard.logs", icon: List },
  {
    to: "/dashboard",
    hash: "credits",
    label: "dashboard.credits",
    icon: CreditCard,
  },
  {
    to: "/dashboard",
    hash: "preferences",
    label: "dashboard.preferences",
    icon: Settings,
  },
] as const;

export function HeaderAccountMenu() {
  const { t } = useI18n();
  const { theme, setTheme } = useTheme();
  const { data: session, isPending } = authClient.useSession();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pointerTypeRef = useRef("mouse");
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const user = !isPending ? session?.user : null;
  const cancelClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  };
  useEffect(() => {
    setMounted(true);
    return cancelClose;
  }, []);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !wrapRef.current?.contains(event.target)
      )
        setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  if (!mounted || isPending)
    return (
      <span className="home-signup auth-placeholder" aria-hidden="true">
        {t("common.signIn")}
      </span>
    );
  if (!user)
    return (
      <Link className="home-signup" to="/login">
        {t("common.signIn")}
      </Link>
    );
  const display =
    user.name ?? user.email?.split("@")[0] ?? t("accountMenu.personal");
  const avatar = (
    <span className="site-header-avatar-initials">
      {(user.name?.[0] ?? user.email?.[0] ?? "U").toLowerCase()}
    </span>
  );
  const close = () => {
    cancelClose();
    setOpen(false);
  };

  return (
    <div
      className="site-header-avatar-wrap"
      ref={wrapRef}
      onPointerEnter={(event) => {
        pointerTypeRef.current = event.pointerType;
        if (event.pointerType !== "touch") {
          cancelClose();
          setOpen(true);
        }
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== "touch")
          closeTimer.current = setTimeout(() => setOpen(false), 180);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) close();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          close();
          triggerRef.current?.focus();
        }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          setOpen(true);
          requestAnimationFrame(() => {
            const items = Array.from(
              wrapRef.current?.querySelectorAll<HTMLElement>(
                '[role="menuitem"], [role="menuitemradio"]',
              ) ?? [],
            );
            const index = items.indexOf(document.activeElement as HTMLElement);
            const next =
              event.key === "ArrowDown"
                ? (index + 1) % items.length
                : index <= 0
                  ? items.length - 1
                  : index - 1;
            items[next]?.focus();
          });
        }
      }}
    >
      <button
        ref={triggerRef}
        data-slot="account-trigger"
        aria-label={`${t("accountMenu.personal")}: ${display}`}
        aria-expanded={open}
        aria-haspopup="menu"
        className="site-header-avatar-btn"
        onClick={(event) => {
          cancelClose();
          setOpen((value) =>
            event.detail === 0 || pointerTypeRef.current === "touch"
              ? !value
              : true,
          );
        }}
        type="button"
      >
        {avatar}
        <span className="site-header-avatar-label">
          {t("accountMenu.personal")}
        </span>
        <ChevronDown size={13} className={open ? "account-chevron-open" : ""} />
      </button>
      {open && (
        <div
          className="site-header-avatar-menu"
          role="menu"
          aria-label={t("accountMenu.personal")}
        >
          <Link
            className="site-header-avatar-menu-item account-personal-row"
            to="/dashboard"
            hash="profile"
            role="menuitem"
            onClick={close}
          >
            {avatar}
            <span>{t("accountMenu.personal")}</span>
            <Settings size={15} />
          </Link>
          <div className="site-header-avatar-menu-divider" />
          {ACCOUNT_MENU_LINKS.map(({ to, hash, label, icon: Icon }) => (
            <Link
              key={`${to}-${label}`}
              className="site-header-avatar-menu-item"
              hash={hash}
              to={to}
              role="menuitem"
              onClick={close}
            >
              <Icon size={17} />
              <span>{t(label)}</span>
            </Link>
          ))}
          <Link
            className="site-header-avatar-menu-item"
            to="/labs"
            role="menuitem"
            onClick={close}
          >
            <FlaskConical size={17} />
            <span>{t("common.labs")}</span>
          </Link>
          <button
            data-slot="account-signout"
            className="site-header-avatar-menu-item site-header-avatar-menu-signout"
            type="button"
            role="menuitem"
            onClick={() => {
              close();
              void authClient.signOut({
                fetchOptions: {
                  onSuccess: () => {
                    window.location.href = "/";
                  },
                },
              });
            }}
          >
            <LogOut size={17} />
            <span>{t("common.signOut")}</span>
          </button>
          <div
            className="account-theme-controls"
            role="group"
            aria-label={t("accountMenu.theme")}
          >
            {(
              [
                { value: "light", icon: Sun },
                { value: "dark", icon: Moon },
                { value: "system", icon: Monitor },
              ] as const
            ).map(({ value, icon: Icon }) => (
              <button
                key={value}
                data-slot="account-theme"
                type="button"
                role="menuitemradio"
                aria-checked={(theme ?? "system") === value}
                aria-label={t(`accountMenu.${value}`)}
                title={t(`accountMenu.${value}`)}
                onClick={() => setTheme(value)}
              >
                <Icon size={18} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

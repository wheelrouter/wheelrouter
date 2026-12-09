// @vitest-environment jsdom

import React, { act } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const authState = vi.hoisted(() => ({
  session: null as null | {
    user: {
      email: string;
      name?: string | null;
    };
  },
  isPending: false,
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    hash,
    to,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & {
    hash?: string;
    to: string;
  }) => (
    <a href={`${to}${hash ? `#${hash}` : ""}`} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("#/lib/auth-client", () => ({
  authClient: {
    signOut: vi.fn(),
    useSession: () => ({
      data: authState.session,
      isPending: authState.isPending,
    }),
  },
}));

vi.mock("#/lib/i18n", () => ({
  useI18n: () => ({
    t: (key: string) =>
      ({
        "common.signUp": "Sign Up",
        "common.signIn": "Sign in",
        "common.signOut": "Sign out",
        "common.workspaces": "Workspaces",
        "accountMenu.personal": "Personal",
        "accountMenu.light": "Light",
        "accountMenu.dark": "Dark",
        "accountMenu.system": "System",
        "dashboard.workspaces": "Workspaces",
        "dashboard.profile": "Profile",
        "dashboard.activity": "Activity",
        "dashboard.logs": "Logs",
        "dashboard.credits": "Credits",
        "dashboard.preferences": "Preferences",
      })[key] ?? key,
  }),
}));

import { HeaderAccountMenu } from "./header-account-menu";

const roots: Root[] = [];

async function hydrateAccountMenu() {
  const recoverableErrors: unknown[] = [];
  const container = document.createElement("div");
  container.innerHTML = renderToString(<HeaderAccountMenu />);
  document.body.append(container);

  expect(container.innerHTML).toContain("auth-placeholder");
  expect(container.querySelector("a")).toBeNull();

  await act(async () => {
    roots.push(
      hydrateRoot(container, <HeaderAccountMenu />, {
        onRecoverableError: (error) => recoverableErrors.push(error),
      }),
    );
  });

  return { container, recoverableErrors };
}

afterEach(async () => {
  await act(async () => {
    roots.splice(0).forEach((root) => root.unmount());
  });
  document.body.innerHTML = "";
  authState.session = null;
  authState.isPending = false;
});

describe("HeaderAccountMenu hydration", () => {
  it("keeps the server and initial client trees aligned before effects", async () => {
    const { container, recoverableErrors } = await hydrateAccountMenu();

    expect(recoverableErrors).toEqual([]);
    expect(container.querySelector(".auth-placeholder")).toBeNull();
    expect(container.querySelector('a[href="/login"]')?.textContent).toBe(
      "Sign in",
    );
    expect(container.querySelector('a[href="/register"]')).toBeNull();
  });

  it("reveals the logged-in avatar only after hydration completes", async () => {
    authState.session = {
      user: {
        email: "ada@example.com",
        name: "Ada Lovelace",
      },
    };

    const { container, recoverableErrors } = await hydrateAccountMenu();

    expect(recoverableErrors).toEqual([]);
    expect(container.querySelector('a[href="/login"]')).toBeNull();
    expect(
      container.querySelector<HTMLButtonElement>(".site-header-avatar-btn")
        ?.textContent,
    ).toContain("Personal");
    expect(
      container.querySelector(".site-header-avatar-initials")?.textContent,
    ).toBe("a");
  });
});

it("opens by pointer and closes on Escape", async () => {
  authState.session = { user: { email: "ada@example.com", name: "Ada" } };
  const { container } = await hydrateAccountMenu();
  const trigger = container.querySelector<HTMLButtonElement>(
    ".site-header-avatar-btn",
  )!;
  await act(async () => {
    trigger.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
  });
  expect(container.querySelector('[role="menu"]')).not.toBeNull();
  expect(
    container.querySelectorAll('a[href="/dashboard#profile"]'),
  ).toHaveLength(2);
  expect(container.querySelectorAll('a[href^="/dashboard#"]')).toHaveLength(7);
  await act(async () => {
    trigger.dispatchEvent(
      new MouseEvent("click", { bubbles: true, detail: 1 }),
    );
  });
  expect(container.querySelector('[role="menu"]')).not.toBeNull();
  await act(async () => {
    trigger.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  });
  expect(container.querySelector('[role="menu"]')).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

it("routes each account-menu entry to its matching personal Dashboard section", async () => {
  authState.session = { user: { email: "ada@example.com", name: "Ada" } };
  const { container } = await hydrateAccountMenu();
  const trigger = container.querySelector<HTMLButtonElement>(
    ".site-header-avatar-btn",
  )!;
  await act(async () => {
    trigger.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
  });

  const menuLinks = Array.from(
    container.querySelectorAll<HTMLAnchorElement>('[role="menuitem"][href]'),
  );
  const expectedDestinations = [
    ["Workspaces", "/dashboard#workspaces"],
    ["Profile", "/dashboard#profile"],
    ["Activity", "/dashboard#usage"],
    ["Logs", "/dashboard#logs"],
    ["Credits", "/dashboard#credits"],
    ["Preferences", "/dashboard#preferences"],
  ] as const;

  for (const [label, href] of expectedDestinations) {
    const link = menuLinks.find((item) => item.textContent?.trim() === label);
    expect(link, `${label} menu link`).toBeDefined();
    expect(link?.getAttribute("href")).toBe(href);
  }

  expect(
    menuLinks
      .filter((link) => link.getAttribute("href") !== "/labs")
      .every((link) => link.getAttribute("href")?.startsWith("/dashboard#")),
  ).toBe(true);
  expect(
    container
      .querySelector<HTMLAnchorElement>(".account-personal-row")
      ?.getAttribute("href"),
  ).toBe("/dashboard#profile");
});

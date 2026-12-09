# Sub-project C — User Workbench / 个人主页: Requirements

- Date: 2026-06-25
- Branch: `onboarding-wizard` (workbench work will branch separately when implementation starts)
- Status: Draft — awaiting Tech Lead review
- Owner: PM
- Related:
  - `docs/superpowers/specs/2026-06-24-normal-user-journey-design.md` (parent journey map — stage 6 + 5b)
  - `docs/team/onboarding-wizard/A-requirements.md` (sibling sub-project, format template)
  - North-star reference: OpenRouter `/workspaces` UX

---

## 1. Problem & Goal

A normal user who has finished onboarding (sub-project A) and tasted value in the chat playground (sub-project B) has nowhere to go to **manage their own use of the gateway**. The backend already carries everything a personal workbench needs — `listWorkspaces` / `updateWorkspaceBudget` server functions, the full `workspaces-api.server` surface (workspace CRUD, per-interval budgets, member add/remove), `ensureDefaultWorkspaceForUser` auto-provisioning a workspace at signup, the credits wallet + ledger, the usage/activity engines, per-key and per-workspace spend limits (`getApiKeySpendLimit`, `getWorkspaceSpendLimit`), and `sk-agw_` API key issuance — but **none of the workspace surface is exposed in the UI**. `src/routes/workspaces/` is API endpoints only; there is no page.

The existing `dashboard.tsx` (~11.7k lines) is **not** the answer: it is an operator / billing-ops console (`billingOps*` sections, `operator_note`, `next_operator_step`, support launchpads, ledger CSV exports, remediation handoffs). It is built for someone investigating and running the platform, not for an end user asking "what's my balance, what are my keys, what did I spend, and how do I plug this into Cursor?"

The goal of sub-project C is to build the **user-facing workbench** — an OpenRouter `/workspaces`-style "my gateway" home — that surfaces the existing workspace, credits, usage, and API-key backend into one coherent personal control surface, plus the "how to connect external tools" (stage 5b) guidance. Success means a normal user can, without touching the operator dashboard, switch between workspaces, see and manage members and roles, set per-workspace budgets, read their own usage/spend, manage their API keys, and copy a working external-integration snippet.

---

## 2. Target Users

| Segment | Description | Primary goal in workbench |
|---------|-------------|---------------------------|
| **Individual** | Solo developer/researcher using the gateway for personal projects | See balance + spend, manage own keys, copy an integration snippet into Cursor/ChatBox/code |
| **Small team owner** | A user who created a workspace and wants to add collaborators and cap spend | Add/remove members, assign roles, set a per-workspace monthly budget |
| **Returning technical user** | Already onboarded; comes back to check usage and adjust limits | Read activity by model/provider/key, top up, tune budgets and alerts |

For MVP every user is the **admin of their own auto-provisioned workspace** (member rows are created with `role: 'admin'` for the owner). Workspace membership exists in the schema (`workspace_member`, keyed by text `user_id`), but a full invite-by-email flow is an open question (OQ3) — MVP may scope members management to display + remove + add-by-known-user-id, with richer invites deferred.

This is **not** for platform operators. The operator/billing-ops persona is served by the existing dashboard and is explicitly out of scope (section 4).

---

## 3. Workbench Surfaces — User Stories & Acceptance Criteria

The workbench is organized as a single route (e.g. `/workspaces` or `/workbench` — see OQ1) with a persistent **workspace switcher** in the header and tabbed/section content beneath it. The surfaces below map to the OpenRouter `/workspaces` north-star.

### Surface 1 — Workspace List & Switcher

**User story:** As a user with one or more workspaces, I want to see all my workspaces and switch the active one, so that every other surface (members, budgets, usage, keys) is scoped to the workspace I'm currently looking at.

**Acceptance criteria:**

- Given a signed-in user,
  When the workbench loads,
  Then it calls `listWorkspaces` (which itself calls `ensureDefaultWorkspaceForUser`, so at least one workspace always exists) and renders a switcher listing each workspace by `name`, with the current selection highlighted.
- Given the user has exactly one workspace (the common new-user case),
  When the workbench loads,
  Then that workspace is auto-selected and the switcher still renders (collapsed/simple) so the mental model "I am inside a workspace" is established.
- Given the user selects a different workspace from the switcher,
  Then all dependent surfaces (members, budgets, usage, keys scoped to workspace) re-scope to the selected workspace without a full page reload.
- Given the user wants a new workspace,
  When they click "New workspace" and provide a name (slug auto-derived or entered),
  Then `createOpenRouterWorkspaceForUser` is called (via the existing API surface) and the new workspace appears selected. (Create may be **Post-MVP** — see backlog; MVP can rely on the auto-provisioned default.)
- Given zh-CN locale,
  Then the switcher, workspace names' surrounding chrome, and the "New workspace" action use Chinese strings from the i18n layer.

**Backend reuse:** `listWorkspaces` (`src/lib/workspaces.ts`), `ensureDefaultWorkspaceForUser` + `listOpenRouterWorkspacesForUser` + `createOpenRouterWorkspaceForUser` (`src/lib/workspaces.server.ts`), API route `GET /workspaces` list (note: the list route wiring should be confirmed — see OQ6).

---

### Surface 2 — Members & Roles (per workspace)

**User story:** As the admin of a workspace, I want to see who is in it and their role, and add or remove members, so I can control who can use the workspace's credits and keys.

**Acceptance criteria:**

- Given the active workspace,
  When the Members section renders,
  Then it lists each `workspace_member` with `user_id` and `role` (`admin` / `member`), with the current user clearly marked.
- Given the admin adds a member,
  When they submit one or more user identifiers,
  Then `addOpenRouterWorkspaceMembersForUser` is called via `POST /workspaces/$id/members/add`; the owner (`userId === workspace owner`) is always `admin`, others default to `member`; duplicates are de-duped server-side (`onConflictDoNothing`).
- Given the admin removes a member,
  When they confirm removal,
  Then `removeOpenRouterWorkspaceMembersForUser` is called via `POST /workspaces/$id/members/remove`; **the owner cannot be removed** (server already filters out `memberUserId === userId`); the UI must reflect this (no remove control on the owner row).
- Given a removal of a non-member id,
  Then the UI handles `removed_count: 0` gracefully (no error toast for a no-op).
- Given the i18n requirement,
  Then role labels, add/remove actions, and confirmation copy are localized.

**Note / dependency:** the backend identifies members by raw `user_id` text, not email. There is **no invite-by-email flow today**. MVP must either (a) expose add-by-user-id (poor UX, but matches backend) or (b) defer add entirely and ship read + remove first. This is OQ3 and a hard input the Architect must resolve before this surface ships.

**Backend reuse:** `addOpenRouterWorkspaceMembersForUser`, `removeOpenRouterWorkspaceMembersForUser`, the `workspace_member` schema (text `user_id`, `role` default `member`).

---

### Surface 3 — Budgets / Spend Limits (per interval)

**User story:** As a workspace admin, I want to set a monthly budget cap on the workspace, so spend can't run away, and I want to see when I'm approaching it.

**Acceptance criteria:**

- Given the active workspace,
  When the Budgets section renders,
  Then it shows the current monthly budget via `listOpenRouterWorkspaceBudgetsForUser` (`GET /workspaces/$id/budgets`), displayed in USD (the backend stores `monthly_budget_micro_usd`; the API returns both `monthly_budget` USD and the micro field).
- Given the admin sets or changes the monthly limit,
  When they enter a USD amount and save,
  Then `upsertOpenRouterWorkspaceBudgetForUser` is called via the per-interval route (`PUT /workspaces/$id/budgets/$interval` with `interval=monthly`); only `monthly` is currently supported server-side and the UI must not offer other intervals (the backend rejects non-monthly with a 400).
- Given the admin clears the budget,
  When they remove the limit,
  Then `deleteOpenRouterWorkspaceBudgetForUser` is called and the workspace returns to unlimited (`monthly_budget_micro_usd = null`).
- Given a workspace budget is set,
  Then the section should surface current-period spend against the cap (a progress indicator) using usage data — the backend already enforces `getWorkspaceSpendLimit` at request time, so the same signal can drive the display.
- Given an invalid amount (negative, non-numeric, above the $1,000,000 cap the backend clamps to),
  Then the UI validates inline and does not submit garbage.
- Given i18n, all budget labels, the interval word ("monthly"), and validation messages are localized.

**Backend reuse:** `listOpenRouterWorkspaceBudgetsForUser`, `upsertOpenRouterWorkspaceBudgetForUser`, `deleteOpenRouterWorkspaceBudgetForUser`, `updateWorkspaceBudgetForUser`, and `updateWorkspaceBudget` server fn (`src/lib/workspaces.ts`); `getWorkspaceSpendLimit` (`src/lib/usage.server.ts`) for spend-vs-cap display. Money is micro-USD (`readNullableUsdMicroAmount` handles conversion, clamps at 1,000,000 USD).

---

### Surface 4 — Usage & Spend (Activity)

**User story:** As a user, I want to see what I've spent and where (by model, provider, and key), and my remaining credit balance, so I understand my consumption and know when to top up.

**Acceptance criteria:**

- Given the workbench loads,
  Then it shows the user's current **credit balance** (USD, from the credits wallet/ledger via the credits summary surface) prominently — this is the single most important number for a returning user.
- Given the Activity section renders,
  Then it shows usage/spend over a selectable period, sourced from the activity summary engine (`handleActivitySummaryRequest`), with breakdown by model, by provider, and by API key, consistent with the journey map's stage-6 expectation ("按模型/provider/key 筛选花费").
- Given the user has no usage yet (brand-new account),
  Then the section shows an empty state with a CTA pointing back to the chat playground (sub-project B) or the integration snippet (surface 6), not a broken/empty chart.
- Given the balance is low,
  Then the section surfaces a "Top up" CTA and (read-only display of) any configured low-balance alert / auto-top-up settings (`credit-wallet-controls`). Editing auto-top-up may be Post-MVP; display is MVP.
- Given i18n, all metric labels, period selectors, and empty-state copy are localized.

**Backend reuse:** `handleActivitySummaryRequest` (`src/lib/activity-api.server.ts`), `handleCreditsSummaryRequest` (`src/lib/credits-api.server.ts`), `getUsageQuotaForUser` (`src/lib/usage.server.ts`), credit ledger/wallet (`credits.server.ts`, `credit-ledger.ts`), `credit-wallet-controls.ts` for alert/auto-top-up display. **Reuse the data engines, not the operator dashboard's presentation.**

---

### Surface 5 — API Keys

**User story:** As a user, I want to manage my `sk-agw_` API keys — see them, create new ones with a spend cap, disable or revoke them — so I can control external access to the gateway under my account.

**Acceptance criteria:**

- Given the workbench loads,
  Then the Keys section lists the user's keys via `listApiKeysForCurrentUser` showing prefix + last-4 (never plaintext), status (active/disabled), and per-key spend limit if set.
- Given the user creates a key,
  When they name it and optionally set a per-key spend limit / allowed models,
  Then `createApiKeyForCurrentUser` is called, the plaintext is shown **once** with a copy button (same one-time-reveal contract as the onboarding wizard, sub-project A), and is then cleared from client memory.
- Given the user disables a key,
  Then `setApiKeyDisabledForCurrentUser` toggles it; given revoke, `revokeApiKeyForCurrentUser` revokes it (irreversible, with a confirm).
- Given the user edits a key's spend cap or allowed models,
  Then `updateApiKeyControlsForUser` / `updateApiKeyAllowedModelsForCurrentUser` is called.
- Given the relationship between keys and workspaces, the UI should make clear which workspace a key bills against (OpenRouter scopes keys to workspaces) — confirm the current backend key↔workspace association before claiming workspace-scoped keys (OQ4).
- Given i18n, all labels, the one-time-reveal warning, and confirm dialogs are localized.

**Security note (carry over from A-security R1):** plaintext keys must never be logged, persisted in plaintext, or rendered after the one-time reveal. Reuse the same isolated `key-reveal` discipline established in sub-project A.

**Backend reuse:** `listApiKeysForCurrentUser`, `createApiKeyForCurrentUser`, `revokeApiKeyForCurrentUser`, `setApiKeyDisabledForCurrentUser`, `updateApiKeyControlsForUser`, `updateApiKeyAllowedModelsForCurrentUser`, `listApiKeyAuditEventsForCurrentUser` (`src/lib/api-keys.server.ts`), `getApiKeySpendLimit` (`src/lib/usage.server.ts`).

---

### Surface 6 — Connect / External Integration Guide (Stage 5b)

**User story:** As a technical user who has a key, I want a clear "how do I plug this into my tools" panel — base URL, key placement, and copy-paste snippets — so I can use the gateway from Cursor, ChatBox, or my own code.

**Acceptance criteria:**

- Given the user is on the workbench,
  Then a "Connect" panel shows the live `base_url` (the OpenAI-compatible `/v1` endpoint per AGENTS.md north-star) and a `sk-agw_` key prefix placeholder.
- Given the panel renders,
  Then it provides copy-paste snippets in at least: OpenAI Python SDK (the AGENTS.md north-star sample), TypeScript SDK, and REST (curl), plus a short "paste this into Cursor / ChatBox" instruction with base URL + key fields.
- Given the user clicks copy on a snippet,
  Then the snippet (with their key prefix as placeholder, never a live plaintext key auto-filled) is copied.
- Given i18n, all instructions are localized; the code snippets themselves are language-neutral.

**Backend reuse:** none beyond reading the configured `base_url`. This is the front-end realization of the journey map's stage 5b ("没有'怎么接入'引导") and overlaps conceptually with the wizard's step-2 code samples (sub-project A) — reuse those snippet templates where possible.

---

## 4. Out of Scope / Non-Goals

The following are explicitly excluded from Sub-project C:

| Item | Rationale |
|------|-----------|
| **Operator / billing-ops console** (`dashboard.tsx` `billingOps*`, support launchpads, ledger CSV exports, remediation handoffs, `operator_note` / `next_operator_step`) | This is the platform-operator persona. The workbench is the end-user persona. **Do not duplicate, move, or re-skin the operator dashboard.** The boundary: workbench = "manage my own usage"; dashboard = "run/investigate the platform." |
| The onboarding wizard itself | Sub-project A |
| The chat playground | Sub-project B (already built) |
| Invite-by-email member flow with email delivery | Backend keys members by raw `user_id`; email invites are a larger feature (OQ3) — defer beyond MVP unless Architect scopes a minimal version |
| Non-monthly budget intervals (weekly/daily/per-key new intervals) | Backend only supports `monthly` today; would require schema + engine work |
| Editing auto-top-up / low-balance alert thresholds | Display is MVP; editing is Post-MVP (re-uses billing settings) |
| Stripe top-up checkout flow build-out | Reuse existing billing surfaces; the workbench links to top-up, it does not re-implement checkout |
| Workspace-level observability / IO-logging config (`is_observability_*`, destinations) | Advanced/operator-adjacent; not a normal-user day-1 need |
| OAuth PKCE third-party app authorization management | Separate integration path; surface only if trivial, otherwise defer |
| Enterprise data-policy / custom domain controls | Enterprise roadmap |

---

## 5. Edge Cases

### Single-workspace new user
- The most common case: one auto-provisioned "Default" workspace, owner is the only member, no budget set, no usage yet. Every surface must have a clean empty/zero state (no broken charts, no "0 members" looking like an error). The switcher should still render so the workspace mental model is present.

### Workspace switching mid-action
- If the user is editing a budget or adding a member and switches workspace, in-flight edits must not leak across workspaces. The active workspace id must be the single source of truth for every scoped call.

### Owner self-removal / last-admin
- The backend already prevents the owner from removing themselves (`removableUserIds` filters out `memberUserId === userId`). The UI must not render a remove control on the owner row, and must not let a workspace end up with zero admins.

### Member identity (no email directory)
- Members are raw `user_id` strings. Displaying only opaque ids is poor UX. The Architect must decide whether to join against the Better Auth `user` table to show name/email for known users, and how to handle external/unknown ids (the schema comment explicitly anticipates "future Google/Slack/enterprise directories").

### Budget cap reached
- When workspace spend hits the monthly cap, the gateway already enforces it via `getWorkspaceSpendLimit` (requests get blocked upstream). The workbench must surface this state clearly ("budget reached — raise the cap or top up") rather than letting the user wonder why requests fail.

### Money units
- All money is integer micro-USD in the DB. Every display must convert to USD (the API layer already returns `monthly_budget` in USD; balances/spend likewise). No floating-point arithmetic on raw micro values in the UI beyond the API-provided USD fields.

### One-time key reveal
- A newly created key's plaintext shows once and is then unrecoverable (same contract as the wizard). If the user navigates away before copying, they must create a new key — the UI must warn before dismiss.

### Already-operator user
- A platform operator visiting the workbench should still see their own personal workspace/keys/usage (the workbench is per-user). The workbench does not gate by role; it simply never shows operator-only billing-ops controls.

---

## 6. i18n Requirement

Consistent with AGENTS.md and the sibling sub-projects:

| Locale | Requirement |
|--------|-------------|
| `en` (English) | Default; all copy written first in English |
| `zh-CN` (Simplified Chinese) | All workbench copy (section titles, switcher, member roles, budget labels, activity metrics, key management, connect-guide instructions, empty states, validation, confirm dialogs) must route through the existing i18n layer (`src/lib/i18n.tsx`). No hard-coded Chinese one-offs. |

Code snippets in the Connect panel are language-neutral and exempt; their surrounding instructions are not.

---

## 7. Success Metrics

| Metric | Definition | Target (PM to set after first cohort) |
|--------|------------|----------------------------------------|
| Workbench reach rate | % of onboarded users who open the workbench within 7 days | Baseline |
| Balance-check frequency | Median visits/user/week to the activity surface | Baseline |
| External-integration copy rate | % of technical users who copy a Connect snippet | > 25% of technical users |
| Budget-set rate | % of multi-member workspaces that set a monthly budget | Baseline |
| Self-serve key management | % of key create/disable/revoke actions done in workbench vs operator dashboard | Trend toward workbench |
| Operator-dashboard mis-visits | % of normal users who land on `dashboard.tsx` (should drop once workbench exists) | Decreasing |

Instrumentation: surface views and key actions (workspace switch, budget save, member add/remove, key create/revoke, snippet copy) should fire analytics events; the event schema is the Architect's concern.

---

## 8. Prioritized Backlog

### MVP (must ship with the workbench)

| # | Item |
|---|------|
| M1 | Workbench route + persistent workspace switcher driven by `listWorkspaces` |
| M2 | Activity/spend surface (by model/provider/key) + prominent credit balance (read engines, not operator dashboard) |
| M3 | API keys surface: list, create (one-time reveal + copy), disable, revoke, per-key spend cap |
| M4 | Per-workspace monthly budget: view/set/clear via the budgets API, USD display, spend-vs-cap indicator |
| M5 | Members surface: list + remove (owner protected); add scoped per OQ3 resolution |
| M6 | Connect / external-integration panel (base_url + OpenAI/TS/REST snippets) — stage 5b |
| M7 | Empty/zero states for the single-workspace new user across all surfaces |
| M8 | i18n en + zh-CN for all workbench copy |
| M9 | Hard boundary: zero operator/billing-ops controls leak into the workbench |

### Post-MVP / Later

| # | Item | Rationale |
|---|------|-----------|
| L1 | Create / rename / delete workspace from the UI | Auto-provisioned default covers MVP |
| L2 | Invite-by-email member flow with email delivery | Needs identity/invite infra beyond raw user_id |
| L3 | Edit auto-top-up + low-balance alert thresholds | Display is MVP; editing reuses billing settings |
| L4 | Non-monthly budget intervals | Requires schema + enforcement work |
| L5 | Key audit-event timeline per key | `listApiKeyAuditEventsForCurrentUser` exists; nice-to-have |
| L6 | Workspace default model / provider-sort preferences | Backend fields exist (`default_text_model`, `default_provider_sort`); power-user polish |
| L7 | Workspace-scoped observability/IO-logging config | Advanced/operator-adjacent |
| L8 | OAuth PKCE third-party app authorizations management | Separate integration path |

---

## 9. Open Questions for Tech Lead / Architect

| # | Question | Impact if unresolved |
|---|----------|----------------------|
| OQ1 | **Route & relationship to dashboard**: Should the workbench live at `/workspaces` (matching OpenRouter, but currently an API-only namespace), a new `/workbench`, or replace the consumer-facing part of `/dashboard`? How do we keep it cleanly separated from the operator `dashboard.tsx` without confusing navigation? | Blocks M1, M9 |
| OQ2 | **Operator vs user boundary**: What is the exact rule for which controls are operator-only? Is it role-based (some users are operators), or is `dashboard.tsx` simply a separate ops tool we stop linking normal users to? This determines whether the workbench needs any role gating at all. | Blocks M9; affects nav/IA |
| OQ3 | **Member management UX without email**: The backend keys members by raw `user_id` (text) with no invite-by-email. For MVP do we (a) ship add-by-user-id, (b) ship read+remove only, or (c) build a minimal invite layer? And should the UI join `workspace_member.user_id` against the Better Auth `user` table to show names/emails? | Blocks M5 |
| OQ4 | **Key ↔ workspace association**: OpenRouter scopes API keys to a workspace and bills the workspace. Does the current `apiKey` schema associate keys with a workspace, or are keys purely per-user today? If per-user, do we display keys workspace-scoped or account-wide in the workbench? | Blocks M3 framing |
| OQ5 | **Spend-vs-budget data source**: To show "current-period spend against the monthly cap," what is the authoritative read path — does `getWorkspaceSpendLimit` expose current spend, or do we aggregate from the activity engine? Is there a ready per-workspace spend summary, or does the Architect need to add one? | Blocks M4 spend indicator |
| OQ6 | **Workspace list route wiring**: `listWorkspaces` server fn exists, but `src/routes/workspaces/` shows only `$id*` routes — is there a list (`GET /workspaces`) endpoint, or does the page call the server fn directly? Confirm the data path for the switcher. | Blocks M1 |
| OQ7 | **Credit balance & top-up reuse**: Which existing surface owns the canonical balance + top-up CTA (`handleCreditsSummaryRequest`, billing settings, Stripe checkout)? The workbench should link to / embed the existing top-up flow, not re-implement it — where does it point? | Blocks M2 top-up CTA |
| OQ8 | **Activity engine shape**: Does `handleActivitySummaryRequest` already return per-model / per-provider / per-key breakdowns and selectable periods in a user-friendly shape, or is its current output operator-oriented? May need a consumer-facing projection. | Blocks M2 |
| OQ9 | **Connect snippet reuse**: Sub-project A's wizard step-2 builds TS/REST samples (`buildFirstSuccessCurlCommand` etc.). Can the workbench Connect panel share those snippet builders, and where should the shared snippet module live? | Affects M6 reuse / DRY |

---

*This document covers requirements only. Implementation approach, route structure, component design, the operator/user boundary mechanism, and any schema additions are delegated to the Architect and Tech Lead.*

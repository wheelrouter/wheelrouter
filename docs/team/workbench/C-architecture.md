# Sub-project C — User Workbench / 个人主页: Architecture Design

- Date: 2026-06-25
- Branch: `onboarding-wizard` (workbench implementation will branch separately)
- Status: Draft — awaiting Tech Lead review
- Author: Architect
- Related:
  - Requirements: `docs/team/workbench/C-requirements.md` (PM)
  - Threat model: `docs/team/workbench/C-security.md` (Security)
  - Sibling sub-project A (format/quality template): `docs/team/onboarding-wizard/A-architecture.md`
  - Journey map: `docs/superpowers/specs/2026-06-24-normal-user-journey-design.md` (stage 5b + 6)
  - North-star reference: OpenRouter `/workspaces`

---

## 0. Grounding — What Already Exists (read before designing)

Every fact below was confirmed by reading source. The workbench is a **frontend over
owner-scoped server functions**; it adds almost no new backend, and the new backend it
*does* add must preserve one invariant (§7 R1).

| Concern | Reality in code | File |
|---|---|---|
| Session-auth workspace reads/writes | `listWorkspaces` (GET), `updateWorkspaceBudget` (POST) — both `readCurrentSession()` then owner-scoped helper | `src/lib/workspaces.ts` |
| REST `/workspaces/$id*` endpoints | **API-key auth** (`requireWorkspaceManagementKey` → `authenticateApiRequest` + forced `canManageKeys`), NOT session | `src/routes/workspaces/*`, `src/lib/workspaces-api.server.ts` |
| Owner-scoping (IDOR closure) | All workspace fetches go through `getWorkspaceRowForUser(userId, idOrSlug)` = `and(eq(workspace.userId, userId), or(eq(id), eq(slug)))` | `src/lib/workspaces.server.ts:549` |
| Auth model | **Owner-only.** The single authz bit is `workspace.userId`. `workspace_member.role` (admin/member) exists but is **never read for authorization** | `src/db/schema.ts:407`, `workspaces.server.ts` |
| Key ↔ workspace | `apiKey.workspaceId` (nullable `text`, indexed `api_key_workspace_id_idx`) **exists** — keys ARE workspace-assignable, but nullable; `apiKey.userId` is the hard owner | `src/db/schema.ts:382` |
| Usage ↔ workspace | `usage_event` has **no** `workspaceId`; per-workspace spend is derived via `usage_event ⋈ api_key ON usageEvent.apiKeyId = apiKey.id` filtered by `apiKey.workspaceId` | `src/db/schema.ts:212`, `usage.server.ts:707` |
| Per-workspace spend already computed | `getWorkspaceSpendLimit({userId, workspaceId})` already does that exact owner-scoped join — **but returns spend only when a budget is set** (returns `costMicroUsd30d: 0` when budget null) | `src/lib/usage.server.ts:670` |
| Members read with PII | `listOpenRouterOrganizationMembersForUser` returns email + first/last name + role, owner-scoped | `src/lib/organization-members.server.ts:17` |
| Member writes | `addOpenRouterWorkspaceMembersForUser` / `removeOpenRouterWorkspaceMembersForUser` — by raw `user_id` text, **no email invite**; owner can't be removed | `workspaces.server.ts:327,370` |
| Credits balance | `getOrCreateCreditWallet(userId)` (`balanceMicroUsd`); `handleCreditsSummaryRequest` | `credits.server.ts:143`, `credits-api.server.ts:3` |
| Activity/spend engine | `handleActivitySummaryRequest`; `getUsageQuotaForUser` | `activity-api.server.ts:3`, `usage.server.ts:539` |
| Key management (session) | `listApiKeysForCurrentUser`, `createApiKeyForCurrentUser` (one-time plaintext), `revokeApiKeyForCurrentUser`, `setApiKeyDisabledForCurrentUser`, `updateApiKeyControlsForUser` | `src/lib/api-keys.server.ts` |
| i18n | `useI18n()` → `t(key)` = `messages[locale][key] ?? messages.en[key] ?? key`; en + zh-CN | `src/lib/i18n.tsx` |
| Frontend conventions (from A) | route owns `validateSearch` + thin `beforeLoad` session guard; injection-decoupled shell + step/section map; client hook (`use-*-state.ts`); own CSS files (not `styles.css`); shared `types.ts` client/server boundary | `src/routes/onboarding.tsx`, `src/components/onboarding/*` |

**One-line for the build squad:** C reuses owner-scoped session server fns. The only way to
create a vuln is a NEW loader/server fn that reads/writes `workspace` by a client-supplied id
*without* the `eq(workspace.userId, session.user.id)` predicate. Don't do that (§7 R1).

---

## 1. Route Map & Operator Boundary (resolves OQ1, OQ2, M9)

### 1.1 Route choice

**Decision:** Put the workbench at **`/workbench`** with a nested detail at
**`/workbench/$workspaceId`**, NOT at `/workspaces` and NOT inside `/dashboard`.

Rationale:

- **`/workspaces` is taken** by the OpenRouter-compatible REST namespace (`src/routes/workspaces/$id*.ts`), which is **API-key authenticated**. Adding a session-auth UI page under that prefix mixes two auth models in one route tree and invites the exact "wrong-auth handler" confusion Security flags. Keep the REST namespace pure.
- **`/dashboard` is the operator persona** (~11.7k lines, `billingOps*`, `operator_note`, `next_operator_step`, ledger CSV, remediation handoffs). The hard boundary (M9) is cleanest when the workbench is a *physically separate route file* with its own components and CSS — there is no shared parent layout from which an operator control could leak in.
- A fresh `/workbench` namespace lets us mirror the A pattern exactly (own route, own `src/components/workbench/*`, own CSS) with zero risk of importing dashboard sections.

```
Route: /workbench                    -> list + switcher landing (auto-redirects to active workspace)
Route: /workbench/$workspaceId       -> the tabbed workbench for one workspace
File:  src/routes/workbench.tsx               (index / switcher shell)
File:  src/routes/workbench/$workspaceId.tsx  (per-workspace detail)
```

> Alternative considered: single `/workbench` route with the active workspace in a `?ws=` search
> param. Rejected — a path param (`$workspaceId`) is the idiomatic TanStack way, deep-links cleanly,
> and keeps the active workspace as the single source of truth for every scoped call (edge case
> "workspace switching mid-action"). **Open for Tech Lead** (OQ-A) if they prefer search-param scoping.

### 1.2 Operator boundary enforcement (M9, OQ2)

The auth model is **owner-only**, not role-based — there is no "operator role" bit in the schema.
So the boundary is **structural, not gated**:

1. **No shared code path.** `/workbench` imports nothing from `dashboard.tsx` or its `billingOps*`
   modules. The workbench reuses *data engines* (`handleActivitySummaryRequest`,
   `handleCreditsSummaryRequest`, `getOrCreateCreditWallet`, the workspace server fns) but **never**
   the operator presentation layer. Reuse the engine, re-render the view.
2. **No operator surfaces.** No `operator_note` / `next_operator_step` / support-launchpad / ledger-CSV
   / remediation controls render in `/workbench`. A QA check should grep the workbench bundle for
   `billingOps`, `operator_note`, `next_operator_step` and assert zero hits.
3. **The workbench is per-user and ungated by role** (PM "already-operator user" edge case): an
   operator visiting `/workbench` simply sees *their own* personal workspace/keys/usage. We do not
   add role gating because there is no role to gate on — adding one is out of scope (see OQ-D).

Navigation: link normal users to `/workbench` from the chat playground (B) and the onboarding step-5
"Go to Dashboard" CTA (A) should be re-pointed to `/workbench` (flag to Tech Lead — that CTA currently
says dashboard; the user-facing home is now the workbench). Stop linking normal users to `/dashboard`.

### 1.3 Auth guard (mirror A, scoped to the route)

Both route files get a thin `beforeLoad` (NOT a `__root.tsx` guard — that would break public routes):

```ts
beforeLoad: async () => {
  const session = await getCurrentSession()   // src/lib/session.ts (client-safe server fn)
  if (!session) throw redirect({ to: '/login' })
}
```

`/workbench/$workspaceId` additionally validates that `$workspaceId` resolves for the session user —
but **via the owner-scoped data path**, never a raw id lookup. The detail loader calls the new
`getWorkbenchWorkspace` server fn (§3) which internally uses `getWorkspaceRowForUser(session.user.id, id)`;
a non-owned / unknown id resolves to `null` → the loader throws `notFound()` (renders the not-found
component). This keeps IDOR closed and returns the equivalent of 404, never 403 (Security R1).

---

## 2. Component Breakdown

All under `src/components/workbench/` (mirrors `src/components/onboarding/*` and `src/components/chat/*`).

| File | Responsibility |
|---|---|
| `WorkbenchShell.tsx` | Page chrome: header with **WorkspaceSwitcher**, section/tab nav, active-workspace context; renders the active section. Owns nothing workspace-specific beyond the active id. |
| `WorkspaceSwitcher.tsx` | Lists `listWorkspaces().data` by `name`; highlights active; "New workspace" action (Post-MVP L1, hidden for MVP); navigates to `/workbench/$id` on select. Renders even with one workspace (mental model). |
| `ActivityPanel.tsx` | Surface 4. Prominent credit **balance** (USD) + period-selectable spend, broken down by model / provider / key. Empty state → CTA to chat (B) / Connect panel. Low-balance → "Top up" CTA linking the existing billing top-up (OQ-C). |
| `BudgetPanel.tsx` | Surface 3. Shows current monthly budget (USD) + **spend-vs-cap** progress; set / change / clear (monthly only). Inline USD validation. |
| `MembersPanel.tsx` | Surface 2. Lists members (name/email when resolvable, role read-only); owner row marked, no remove control; add (per OQ3 resolution = add-by-known-user-id for MVP); remove non-owner. **Owner-view only** (Security R3). |
| `KeysPanel.tsx` | Surface 5. Lists user keys (prefix + last4, status, per-key cap); create (one-time reveal, reuse A's key-reveal discipline); disable / revoke (confirm); edit cap / allowed models. |
| `ConnectPanel.tsx` | Surface 6 (stage 5b). `base_url` + `sk-agw_` prefix placeholder; copy-paste OpenAI Python / TS / curl snippets; "paste into Cursor/ChatBox" instructions. Reuses A's snippet builders (OQ-E). |
| `EmptyState.tsx` | Shared zero-state primitive for the single-workspace new user across panels (M7). |
| `types.ts` | Shared client/server contract types (mirrors `onboarding/types.ts`) — see §3.4. Declared client-side; never imports `*.server.ts`. |
| `use-workbench-state.ts` | Client hook: holds active workspace id, fetches section data via the `/api/workbench/*` endpoints + reused fns, drives switching. One-time plaintext key held in memory only. |

CSS: **own files, not `styles.css`** — `workbench-shell.css` (chrome + switcher) and `workbench-panels.css`
(section bodies), each imported by the route/components. Palette mirrors the chat module exactly (the same
palette A adopted): surface `#f8f8fa`, ink `#1b1c22`, muted `#6b6f7b`, hairline `#e2e3e9` / `#eef0f4`,
accent indigo `#4f46e5` (hover `#4338ca`, tint `#eef0ff`). Dense, scannable, responsive, mobile guardrails.

---

## 3. Data Flow & Server Functions

### 3.1 Reuse (no new code) — direct session server-fn / engine calls

| Surface | Reused path | Notes |
|---|---|---|
| Switcher / list | `listWorkspaces()` (`workspaces.ts`) | Already session-auth + `ensureDefaultWorkspaceForUser`; guarantees ≥1 workspace. **Resolves OQ6**: the page calls the server fn directly; there is NO `GET /workspaces` list route (the REST namespace only has `$id*`), and we must NOT add a session-auth list under `/workspaces`. |
| Budget read/write | `updateWorkspaceBudget()` (`workspaces.ts`) for set; for view/clear, see §3.2 (the existing list/upsert/delete budget helpers are REST-only today, so we expose session wrappers) | Money via `readNullableUsdMicroAmount`, clamps $1e6, micro-USD int |
| Activity / spend | `handleActivitySummaryRequest` (`activity-api.server.ts`), `getUsageQuotaForUser` (`usage.server.ts`) | Confirm consumer-facing shape (OQ-B / PM OQ8) |
| Balance | `getOrCreateCreditWallet(userId)` / `handleCreditsSummaryRequest` (`credits-api.server.ts`) | `balanceMicroUsd` → USD display |
| Keys | `listApiKeysForCurrentUser`, `createApiKeyForCurrentUser`, `revokeApiKeyForCurrentUser`, `setApiKeyDisabledForCurrentUser`, `updateApiKeyControlsForUser`, `updateApiKeyAllowedModelsForCurrentUser` (`api-keys.server.ts`) | All already session-auth + per-user. One-time plaintext reuse A's reveal discipline |
| Members read | `listOpenRouterOrganizationMembersForUser(userId)` (`organization-members.server.ts`) | Owner-scoped; PII-minimize at the UI (Security R4) |
| Members write | `addOpenRouterWorkspaceMembersForUser`, `removeOpenRouterWorkspaceMembersForUser` (`workspaces.server.ts`) | By raw `user_id`; owner protected |

### 3.2 NEW server functions (all in `src/lib/workbench.server.ts`)

These exist only because the relevant logic is today reachable **only via the API-key REST path**
(`workspaces-api.server.ts`), and the workbench is session-auth. Each is a thin session wrapper that
**reuses the existing owner-scoped `*ForUser` helpers** — it adds NO new DB query against `workspace`.

```ts
// Owner-scoped fetch of one workspace for the detail route loader.
// MUST go through getWorkspaceRowForUser(userId, id); unknown/non-owned -> null -> notFound().
export const getWorkbenchWorkspace = createServerFn({ method: 'GET' })
  .inputValidator((i: { workspaceId: string }) => i)
  .handler(/* readCurrentSession() -> getOpenRouterWorkspaceForUser(userId, workspaceId) */)
  // returns OpenRouterWorkspace | null

// Session wrapper over listOpenRouterWorkspaceBudgetsForUser (REST-only today).
export const getWorkbenchBudget = createServerFn({ method: 'GET' })
  .inputValidator((i: { workspaceId: string }) => i)
  .handler(/* readCurrentSession() -> listOpenRouterWorkspaceBudgetsForUser(userId, workspaceId) */)

// Session wrapper over upsert/delete budget. POST (state change) — CSRF/same-origin (Security R6).
export const setWorkbenchBudget = createServerFn({ method: 'POST' })
  .inputValidator((i: { workspaceId: string; monthlyBudgetUsd: string | null }) => i)
  .handler(/* readCurrentSession() -> updateWorkspaceBudgetForUser(userId, workspaceId, ...) */)

// Per-workspace spend, INDEPENDENT of whether a budget is set.
// See §3.3 — getWorkspaceSpendLimit returns spend only when a budget exists, so we need this.
export const getWorkbenchWorkspaceSpend = createServerFn({ method: 'GET' })
  .inputValidator((i: { workspaceId: string; window?: 'monthly' }) => i)
  .handler(/* readCurrentSession() -> owner-scoped usage_event ⋈ api_key join (see §3.3) */)

// Session-auth member read/add/remove wrappers over the existing owner-scoped fns.
export const listWorkbenchMembers   // GET  -> listOpenRouterOrganizationMembersForUser(userId, workspaceId), PII-minimized
export const addWorkbenchMember     // POST -> addOpenRouterWorkspaceMembersForUser(userId, workspaceId, [userId])
export const removeWorkbenchMember  // POST -> removeOpenRouterWorkspaceMembersForUser(userId, workspaceId, [userId])
```

> Why server fns and not new REST routes: the workbench is a session-cookie UI. We deliberately do
> **not** create new UI entry points on the API-key REST path (Security R6). If Tech Lead prefers
> `createFileRoute` server handlers under `src/routes/api/workbench/*` (A's pattern), that is equivalent
> as long as the session gate + owner-scoped helper are preserved — see OQ-E.

### 3.3 The one genuinely new query — per-workspace spend (resolves PM OQ5)

`getWorkspaceSpendLimit` (`usage.server.ts:670`) already computes per-workspace spend with the correct
owner-scoped join:

```
usage_event ⋈ api_key ON usage_event.api_key_id = api_key.id
WHERE usage_event.user_id = :userId AND api_key.workspace_id = :workspaceId AND created_at >= :since
```

**But** it short-circuits to `costMicroUsd30d: 0` when no budget is set. For the Activity/Budget panels
we need spend regardless of budget. `getWorkbenchWorkspaceSpend` runs the **same join, same owner-scoping**,
unconditionally — i.e. refactor the budget-independent aggregate out of `getWorkspaceSpendLimit` into a
shared helper `sumWorkspaceSpendMicroUsd({ userId, workspaceId, since })` and call it from both. This:

- Keeps owner-scoping (`usage_event.user_id = session.user.id`) — Security R1 holds.
- Returns `{ workspaceId, costMicroUsd, sinceIso }`; UI converts micro-USD → USD.
- Caveat: spend attribution is **by key's current `workspaceId`**. A key reassigned to another workspace
  re-buckets its historical spend (no `workspaceId` snapshot on `usage_event`). Acceptable for MVP display;
  flag as OQ-B if exactness matters.

### 3.4 Client/server contract types (`src/components/workbench/types.ts`)

Mirrors `onboarding/types.ts`: declared client-side, never imports server modules. Key shapes
(reuse existing return types where possible — `OpenRouterWorkspace`, `OpenRouterWorkspaceBudget`):

```ts
export type WorkbenchSection = 'activity' | 'budget' | 'members' | 'keys' | 'connect'

export type WorkbenchMember = {            // PII-minimized projection of the org-member row
  userId: string
  role: 'admin' | 'member'
  displayName: string | null               // resolved name; null for unknown/external ids (OQ3)
  isOwner: boolean                          // drives "no remove control" on owner row
  // NOTE: email intentionally omitted from the default projection (Security R4). Include only
  // if the panel actually needs it AND it is kept out of URLs/logs/cacheable artifacts.
}

export type WorkbenchWorkspaceSpend = {
  workspaceId: string
  costMicroUsd: number
  budgetMicroUsd: number | null             // null = unlimited
  remainingMicroUsd: number | null
}

// One-time key reveal — reuse A's discriminated KeyRevealResult contract exactly.
```

The active workspace id is the **single source of truth** for every scoped fetch (edge case:
switching mid-action must not leak in-flight edits across workspaces — the hook keys all section
state by `workspaceId` and discards stale responses on switch).

---

## 4. Surface → Backend Wiring Summary

| Surface (M#) | Read | Write | New? |
|---|---|---|---|
| Switcher (M1) | `listWorkspaces()` | — (create = L1 Post-MVP) | Reuse |
| Activity (M2) | `handleActivitySummaryRequest`, `getOrCreateCreditWallet`/credits summary, `getWorkbenchWorkspaceSpend` | — (top-up CTA links existing billing, OQ-C) | 1 new fn (spend) |
| Keys (M3) | `listApiKeysForCurrentUser` | `createApiKeyForCurrentUser` (one-time reveal), `revoke*`, `setApiKeyDisabled*`, `updateApiKeyControls*` | Reuse |
| Budget (M4) | `getWorkbenchBudget` (wraps `listOpenRouterWorkspaceBudgetsForUser`), `getWorkbenchWorkspaceSpend` | `setWorkbenchBudget` (wraps `updateWorkspaceBudgetForUser`) | session wrappers |
| Members (M5) | `listWorkbenchMembers` (wraps org-members, PII-min) | `addWorkbenchMember`, `removeWorkbenchMember` | session wrappers |
| Connect (M6) | read `base_url` env (`BETTER_AUTH_URL`); reuse A snippet builders | — | Reuse |

---

## 5. Resolving PM's Backend Gaps (OQ3, OQ4)

### OQ4 — Key ↔ workspace association: **CONFIRMED workspace-assignable, scope MVP to account-wide list**

`apiKey.workspaceId` exists (nullable text, indexed). Keys are *assignable* to a workspace but the hard
owner is `apiKey.userId`. The operator dashboard already lets users set a key's workspace
(`dashboard.tsx` `workspaceInputs`). **Decision for the workbench KeysPanel (MVP):** list the user's
keys **account-wide** (all of the signed-in user's keys), and **display each key's workspace assignment
as a column/badge** (from `apiKey.workspaceId`). Do NOT hard-scope the keys list to the active workspace
for MVP — a user's keys are a per-account asset and hiding keys assigned elsewhere is confusing. Optional
filter "show only this workspace's keys" is a nice-to-have. Re-assigning a key's workspace from the
workbench is Post-MVP (operator dashboard already covers it). This keeps M3 framing honest about the
backend instead of pretending keys are strictly workspace-scoped.

### OQ3 — Member management without email: **MVP = read + remove + add-by-known-user-id; defer email invites (L2)**

The backend keys members by raw `user_id` text with no invite-by-email. Decision:

- **Read:** `listWorkbenchMembers` resolves `user_id` → display name **by joining the Better Auth `user`
  table** (the existing org-members fn already does this) so known users show a name; unknown/external ids
  show the truncated id with an "external" tag (the schema comment anticipates future directories).
- **Remove:** non-owner removal (owner protected server-side and in UI).
- **Add:** add-by-known-user-id for MVP (matches the backend; modest UX). A proper invite-by-email flow
  (email lookup → `user.id`, or a pending-invite table + email delivery) is **L2 Post-MVP** — it needs new
  identity/invite infra and is explicitly out of MVP scope.
- **Roles are READ-ONLY display** (admin = owner, member = others). **No change-role control** — the
  backend has no role-based authz and `client` can't set role anyway (Security R3). A change-role control
  would be a dead/misleading control.

---

## 6. i18n & CSS Conventions

- **i18n (M8):** all workbench copy (section titles, switcher, role labels, budget labels + validation,
  activity metric labels + period selectors, key management + one-time-reveal warning + confirms, connect
  instructions, empty states) routes through `useI18n()` / `t(key)`. Suggested namespace: `workbench.*`
  (e.g. `workbench.activity.balanceLabel`, `workbench.members.roleAdmin`). Both `en` and `zh-CN` maps in
  `src/lib/i18n.tsx`. Code snippets in ConnectPanel are language-neutral (exempt); their surrounding
  instructions are not. No hard-coded Chinese one-offs.
- **CSS:** own files (`workbench-shell.css`, `workbench-panels.css`), imported by components — NOT
  `styles.css`. Chat-module palette (§2). Dense/scannable/responsive with mobile guardrails, per AGENTS.md.

---

## 7. Security Baseline (folded from C-security.md — non-negotiable)

The threat model's headline: **C is a frontend over already-IDOR-closed owner-scoped fns.** The build
squad's security job is "don't break the invariant," not "build new defenses."

| Ref | Mandate the design enforces |
|---|---|
| **R1** (🔴) | Every NEW server fn / loader: (1) first line `readCurrentSession()`, no session → 401/redirect; (2) reach `workspace` **only** via `getWorkspaceRowForUser` / `getOpenRouterWorkspaceForUser` / `resolveOpenRouterWorkspaceIdForUser` / a `*ForUser(session.user.id, idOrSlug)` helper. **Forbidden:** any `db.select/update/delete` on `workspace` keyed only by a client-supplied `id` without `eq(workspace.userId, session.user.id)`. Unauthorized/unknown → **404 / notFound()** (never 403 — don't leak existence). The §3.2 wrappers and §3.3 spend query all obey this. |
| **R2** | Budget writes only via the owner-scoped `updateWorkspaceBudgetForUser` path (`readNullableUsdMicroAmount` validates: rejects ≤0/non-numeric, clamps $1e6). No new unvalidated money write path. |
| **R3** | Members UI **owner-view only**. Role is read-only display; **no change-role control**. Add goes through `normalizeMemberUserIds`. Don't render "manage a workspace I'm only a member of" entry points (those writes 404). |
| **R4** | Member list = owner-scoped `listWorkbenchMembers`; **PII-minimize** — keep email/name out of URLs, logs, and cacheable artifacts; default projection omits email (§3.4). |
| **R6** | All write server fns are POST + CSRF / same-origin (reuse Better Auth same-origin/cookie strategy). No `sk-agw_` management-key UI entry point in the workbench; everything is session-auth. |

QA acceptance (from C-security §8): cross-user read/write of another user's `workspace.id`/`slug` → 404,
no data leak; unauthenticated → 401/redirect; static check finds no new `workspace`-by-`id`-only query;
member email/name absent from URLs/logs/`.artifacts/`; client cannot set/modify member role.

---

## 8. Reuse vs. Net-New

| Item | Reuse / New | Notes |
|---|---|---|
| `listWorkspaces`, `updateWorkspaceBudget` (`workspaces.ts`) | **Reuse** | Session-auth, owner-scoped |
| `*ForUser` workspace/budget/member helpers (`workspaces.server.ts`) | **Reuse** | Called by new session wrappers |
| `getOrCreateCreditWallet`, `handleCreditsSummaryRequest` | **Reuse** | Balance |
| `handleActivitySummaryRequest`, `getUsageQuotaForUser` | **Reuse** | Activity (confirm consumer shape OQ-B) |
| `listApiKeysForCurrentUser` + key mutate fns (`api-keys.server.ts`) | **Reuse** | Per-user, session-auth, one-time reveal |
| `listOpenRouterOrganizationMembersForUser` | **Reuse** | Owner-scoped; PII-min at UI |
| A's key-reveal discipline + snippet builders | **Reuse** | DRY with sub-project A (OQ-E) |
| `useI18n` / `src/lib/i18n.tsx` | **Reuse** | `workbench.*` namespace |
| `sumWorkspaceSpendMicroUsd` helper | **New (refactor)** | Extract from `getWorkspaceSpendLimit`; shared budget-independent spend |
| `src/lib/workbench.server.ts` (8 session wrappers + spend) | **New** | All reuse owner-scoped helpers |
| `src/routes/workbench.tsx`, `src/routes/workbench/$workspaceId.tsx` | **New** | Route + session guard + loader |
| `src/components/workbench/*` (9 files) | **New** | Shell + 6 panels + EmptyState + hook |
| `src/components/workbench/types.ts` | **New** | Client/server contract |
| `workbench-shell.css`, `workbench-panels.css` | **New** | Own CSS, chat palette |

**Net-new:** ~14 source files + 2 CSS. **No schema change, no migration** (every needed column exists).
**Existing files touched:** `src/lib/i18n.tsx` (add `workbench.*` keys); re-point the A step-5 / B
playground "home" CTA to `/workbench` (Tech Lead's call).

---

## 9. Open Questions / Risks for Tech Lead

| # | Question / Risk | Severity | Recommendation |
|---|---|---|---|
| **OQ-A** | Active-workspace as path param (`/workbench/$workspaceId`) vs search param (`?ws=`). | Low | Path param (idiomatic, deep-links, single source of truth). Confirm. |
| **OQ-B** | Does `handleActivitySummaryRequest` already return per-model/provider/key breakdowns + selectable periods in a **consumer-facing** shape, or is it operator-oriented (PM OQ8)? And is the spend-attribution-by-current-`workspaceId` caveat (§3.3) acceptable for MVP? | Medium | If operator-shaped, add a thin consumer projection in `workbench.server.ts` (reuse the engine, re-shape the output) rather than re-skinning the dashboard. |
| **OQ-C** | Canonical balance + **top-up** owner — which existing surface does the "Top up" CTA point to (`handleCreditsSummaryRequest` / billing settings / Stripe checkout)? Workbench must **link/embed**, not re-implement (PM OQ7). | Medium | Tech Lead names the target URL/flow; workbench just links it. |
| **OQ-D** | Auth model is **owner-only**; `workspace_member.role` is display-only (never authz). If product wants real member-can-manage semantics, that's role-based authz = a **bigger backend change** (every write must consult membership, not just `workspace.userId`). | Medium | Out of scope for C. Keep roles display-only for MVP; if real RBAC is wanted, file a separate backend issue. |
| **OQ-E** | New backend as **`createServerFn` in `workbench.server.ts`** (this design) vs `createFileRoute` API handlers under `src/routes/api/workbench/*` (A's pattern). Also: where do the shared A/C **snippet builders** live (DRY for Connect panel + wizard step 2)? | Low | Either is fine if session-gate + owner-scope preserved. Suggest a shared `src/lib/integration-snippets.ts` for the snippet builders. |
| **R-int4** | (carried from Security R2 — NOT C's to fix) `monthlyBudgetMicroUsd` is `integer` (int4, ~2.1e9) but budget clamps to $1e6 = 1e12 micro → overflow at high budgets. | Low | Backlog (bigint or lower cap). Workbench UI must not nudge users toward huge budgets. |
| **OQ-F** | Re-pointing the onboarding step-5 / chat "home" CTA from `/dashboard` to `/workbench`. | Low | Confirm with PM/Tech Lead; the workbench is the new normal-user home. |

# Sub-project A — Onboarding Wizard: Requirements

- Date: 2026-06-24
- Branch: `onboarding-wizard`
- Status: Draft — awaiting Tech Lead review
- Owner: PM
- Related: `docs/superpowers/specs/2026-06-24-normal-user-journey-design.md` (parent journey map)

---

## 1. Problem & Goal

New users who complete sign-up land in the product with no guidance on what to do next. The backend is comprehensive — Better Auth handles identity, `getOrCreateCreditWallet` seeds a free starting balance ($5 in micro-USD by default via `FREE_STARTING_CREDITS_MICRO_USD`), `ensureDefaultWorkspaceForUser` auto-provisions a workspace, and `createApiKeyForUser` can issue a `sk-agw_` key immediately — but none of this is surfaced as a coherent onboarding path. The `getPersonalOnboardingReadinessForUser` engine already computes what is ready and what is blocked, but there is no wizard front-end wired to it. The goal of Sub-project A is to build a 5-step modal wizard that runs once after first sign-up, stitches the existing backend pieces together into a visible sequence, and leaves every new user holding a working API key with at least one successful code sample in hand — within roughly 5 minutes of account creation. Success means the user arrives at the dashboard already onboarded, not confused.

---

## 2. Target Users

| Segment | Description | Primary goal in wizard |
|---------|-------------|------------------------|
| **Individual** | Solo developer or researcher, signing up for personal use | Get a working API key and run the first request as fast as possible |
| **Organization** | Someone signing up on behalf of a team or company | Same fast-path for now; org/team features come in a later release |

For MVP, both segments follow the identical wizard flow. The account-type choice (step 1) records the user's intent for future personalization and analytics but does not branch the wizard logic. Full organization management (team seats, role-based access, org-wide billing) is explicitly out of scope for this sub-project.

---

## 3. Wizard Steps — User Stories & Acceptance Criteria

### Step 1 — Welcome & Account Type

**User story:** As a new user landing in the product for the first time, I want to understand what this gateway does and declare whether I am using it individually or for an organization, so that the product can tailor future features appropriately.

**Acceptance criteria:**

- Given a user has just completed sign-up (email/password, Google, WeChat, or Slack OAuth — all providers configured in `src/lib/auth.ts`),
  When the wizard renders,
  Then the user sees a headline ("Welcome — The unified API for every AI model"), three value cards (Unified access / Smart routing / Pay as you go), and a prompt "How will you be using this gateway?"
- Given the welcome screen is displayed,
  When the user clicks "Individual" or "Organization",
  Then their choice is recorded (e.g. persisted to the user profile or a lightweight metadata field) and the wizard advances to step 2.
- Given the user has not yet made a selection,
  When they attempt to advance,
  Then the Continue button is disabled or shows an inline validation message.
- Given the wizard is rendered in zh-CN locale,
  Then all copy on this screen uses Chinese strings from the i18n layer (no hard-coded English one-offs — per AGENTS.md constraint).

**Backend reuse:** None required beyond the active session from Better Auth. The account-type value can be stored as a user metadata field; the Architect will decide the exact schema.

---

### Step 2 — Workspace Ready & API Key Reveal

**User story:** As a new user who has declared their account type, I want to be shown that a workspace and API key have already been set up for me, and I want to see the key one time so I can copy it, because I cannot retrieve the plaintext again after this moment.

**Acceptance criteria:**

- Given step 1 is complete,
  When step 2 renders,
  Then the wizard calls the onboarding readiness endpoint (backed by `getPersonalOnboardingReadinessForUser`) and displays: the auto-created workspace name (`default_workspace.name`), a masked API key string (`sk-agw_••••••••` with the last 4 chars shown via `keyLast4`), and a one-time "Copy key" button that copies the plaintext key to clipboard.
- Given the user has no active API key yet (readiness engine `api_key_acquisition.status === 'key_missing'`),
  When step 2 renders,
  Then the wizard calls `createApiKeyForUser` server-side before displaying — the key is created automatically, not manually by the user. The plaintext (`plaintextKey`) is returned from `createApiKeyForUser` and held in memory only for this render; it is not persisted in plain text.
- Given the user already has an active key (e.g. returned to the wizard),
  When step 2 renders,
  Then no new key is created; the existing key's prefix and last-4 are shown with a note that the full key was shown at creation time.
- Given the user has copied the key,
  When they click Continue or close the copy modal,
  Then the plaintext is cleared from client memory and the wizard advances to step 3.
- Given the step renders the "Make your first request" panel,
  Then it shows a code sample in two tabs — TypeScript and REST (curl) — using the live `base_url` and the `sk-agw_` key prefix as a placeholder. The REST tab uses the `curl_command` template from `first_success_smoke` in the readiness response (`buildFirstSuccessCurlCommand`). The TypeScript tab follows the north-star SDK pattern from AGENTS.md.
- Given zh-CN locale,
  Then all labels and instructions on this step are in Chinese.

**Backend reuse:**
- `ensureDefaultWorkspaceForUser` — already called inside `getPersonalOnboardingReadinessForUser`; workspace is guaranteed to exist.
- `createApiKeyForUser` (from `src/lib/api-keys.server.ts`) — called server-side if no active key exists.
- `getPersonalOnboardingReadinessForUser` (from `src/lib/personal-onboarding-readiness.server.ts`) — provides `default_workspace`, `api_key_acquisition`, `first_success_smoke.curl_command`, and `next_best_action`.
- `getOrCreateCreditWallet` — called inside readiness engine; the starting credits grant is already recorded in the ledger as a "Free starting credits" entry.

---

### Step 3 — Add a Payment Method (Skippable)

**User story:** As a new user, I want the option to add a payment method now so that I can top up credits later without interruption, but I also want to be able to skip this step and do it later from the billing settings.

**Acceptance criteria:**

- Given step 2 is complete,
  When step 3 renders,
  Then the user sees a form with at minimum: full name, country (dropdown), and postal code fields, plus a "Save payment method" primary action.
- Given the user fills the form and submits,
  Then the wizard calls `createPaymentMethodSetupSessionForCurrentUser` from `src/lib/billing.server.ts`, which creates a Stripe setup-mode Checkout session, and redirects the user to Stripe's hosted page with `success_url` and `cancel_url` pointing back into the wizard flow (step 4).
- Given the user clicks "I'll do this later" (skip link),
  When they confirm,
  Then the wizard advances to step 4 without any Stripe call, and no payment method is stored.
- Given the user returns from Stripe's success URL,
  Then the wizard resumes at step 4, and `paymentMethodConfigured` in `getBillingStatusForCurrentUser` is `true`.
- Given the user returns from Stripe's cancel URL,
  Then the wizard resumes at step 3 with no error state shown for the "do this later" path (the user can skip again).
- Given Stripe is not configured (no `STRIPE_SECRET_KEY` env var — `getStripe()` returns null),
  Then this step is silently skipped and the wizard auto-advances to step 4 with no error shown to the user.
- Given zh-CN locale,
  Then all labels use Chinese strings.

**Backend reuse:**
- `createPaymentMethodSetupSessionForCurrentUser` (from `src/lib/billing.server.ts`) — handles Stripe customer creation and setup-session creation.
- `getBillingStatusForCurrentUser` — provides `paymentMethodConfigured` to confirm whether setup succeeded.

---

### Step 4 — Discovery Survey

**User story:** As the product team, we want to know how new users first heard about the gateway, so that we can make informed marketing decisions. As a new user, I want to answer a single quick question before reaching the dashboard.

**Acceptance criteria:**

- Given step 3 is complete (or skipped),
  When step 4 renders,
  Then the user sees the question "Where did you first hear about us?" with exactly these single-choice options:
  X / Twitter, LinkedIn, YouTube, Newsletter, Conference, Friend or Colleague, Google, ChatGPT / Perplexity / Claude, Other.
- Given the user selects an option,
  Then the selection is enabled and visually highlighted.
- Given the user clicks Continue,
  Then the selected answer is persisted (the Architect decides the storage mechanism — user metadata, a dedicated survey table, or an analytics event) and the wizard advances to step 5.
- Given the user does not select any option and clicks Continue,
  Then the wizard still advances (the survey is optional — no blocking validation).
- Given the user clicks "Skip" (if a skip link is provided),
  Then no answer is recorded and the wizard advances to step 5.
- Given zh-CN locale,
  Then all copy on this step uses Chinese strings.

**Backend reuse:** Minimal. Survey storage is a lightweight write that can be implemented as a user metadata field or a dedicated `onboarding_survey` table (Architect decision). No existing server module covers this today.

---

### Step 5 — Completion ("You're all set!")

**User story:** As a user who has completed the wizard, I want a clear confirmation that I am ready, with direct links to start using the product, so I feel confident and know exactly where to go next.

**Acceptance criteria:**

- Given all prior steps are complete or skipped,
  When step 5 renders,
  Then the user sees a success headline ("You're all set!"), a brief summary of what was set up (workspace name, key prefix, starting credit balance in USD), and two primary actions:
  "Go to Dashboard" (navigates to `/dashboard`) and "Read the Docs" (navigates to the documentation URL).
- Given the user clicks "Go to Dashboard",
  Then they are redirected to `/dashboard` and the wizard does not render again on subsequent visits.
- Given the user clicks "Read the Docs",
  Then the docs link opens in a new tab and the wizard remains open for the user to then click "Go to Dashboard".
- Given the wizard completion is stored (see edge cases below),
  Then re-visiting the wizard URL or the dashboard for an already-onboarded user does not re-trigger the wizard.
- Given the readiness engine `status === 'ready'` (all five steps in `buildReadinessSteps` pass),
  Then the completion screen surfaces the "Run the first model request in Playground" next action (`next_best_action.href === '/playground'`) as a third optional CTA, because the user now has credits and a key.
- Given zh-CN locale,
  Then all copy uses Chinese strings.

**Backend reuse:**
- `getPersonalOnboardingReadinessForUser` — provides `credits.balance_micro_usd` (display as USD) and `default_workspace.name` for the summary.
- Wizard completion state: a boolean flag on the user record or in a `user_onboarding` table (Architect decision). The wizard gate should call the readiness engine or a lightweight completion check on each dashboard load to decide whether to render the wizard overlay.

---

## 4. Out of Scope / Non-Goals

The following are explicitly excluded from Sub-project A:

| Item | Rationale |
|------|-----------|
| Full organization / team management | Inviting members, role-based access, org billing — deferred to a later release |
| Dashboard itself (usage, key management, billing history) | Sub-project C |
| Station chat playground | Sub-project B (already built) |
| API key per-model scope configuration | Users can create scoped keys from the dashboard after onboarding; the wizard key is unrestricted for simplicity |
| BYOK (Bring Your Own Key) setup | Advanced configuration, not a day-1 onboarding concern |
| Auto top-up configuration | Available in billing settings post-onboarding; not needed to complete the wizard |
| OAuth PKCE flow for third-party apps | A separate integration path documented in Sub-project C |
| Free `:free` model tier routing logic | Gateway-level concern, not wizard concern |
| Custom domain / enterprise data policy | Enterprise roadmap |

---

## 5. Edge Cases

### Skip payment, complete later
- User skips step 3. Wizard completes normally. On the dashboard, the readiness engine's `credits_empty` blocker may surface if the free starting credits are depleted — that is handled by the dashboard's existing readiness banner (Sub-project C), not the wizard.
- The Stripe `success_url` and `cancel_url` must survive a wizard re-entry: if the user is mid-Stripe redirect and refreshes, they return to step 3 (not step 1).

### Abandon mid-wizard and return
- If a user closes the browser mid-wizard, the wizard should resume at the last completed step when they next sign in. Wizard progress (current step + account type + key already created flag) must be persisted server-side, not only in browser state. The readiness engine already tracks `has_active_key` and `has_positive_balance` so recovery is derivable from the backend state.
- If the user abandons after step 2 (key created) but before step 5 (completion), the key already exists. On return to step 2, the wizard must not create a second key — it reads `api_key_acquisition.status` from the readiness engine first.

### Already-onboarded user
- A user who completed the wizard and visits `/onboarding` directly must be redirected to `/dashboard`. The completion flag (see step 5 acceptance criteria) gates the wizard render.
- An admin or ops user who already has keys and credits and reaches this branch via some path should also be skipped directly to dashboard — the readiness engine's `status === 'ready'` can serve as the guard.

### OAuth vs email signup
- Google, WeChat, and Slack OAuth logins (configured in `src/lib/auth.ts`) all route through the same Better Auth session system. The wizard must fire identically for all auth providers; it must not rely on a "new password account" flag.
- For OAuth users, the name field from the provider (set by Better Auth) should pre-populate any display name shown in the wizard.

### No provider runtime keys configured
- The readiness engine's `provider_runtime` step (`buildReadinessSteps`) checks for at least one configured provider API key. If none is configured, `next_best_action` will not be "run playground" — it will be a provider configuration action. The wizard itself does not expose provider key configuration (that is an ops concern). The step 5 completion CTA for Playground should conditionally render only when `readiness.status === 'ready'` to avoid sending users to a playground that cannot serve requests.

### Stripe not configured
- When `STRIPE_SECRET_KEY` is absent, `getStripe()` returns null and billing functions return an error object. Step 3 must auto-skip in this case (see acceptance criteria above). The wizard must not render a broken payment form.

### Race condition on key creation
- If two concurrent requests both determine "no active key" and both call `createApiKeyForUser`, the user ends up with two keys. This is acceptable (keys are independent) but the wizard should only display the key from the creation call it initiated. The Architect should consider an idempotency guard (e.g., inserting with a `onboarding_key_created` metadata flag).

---

## 6. i18n Requirement

The wizard must support two locales from day one, consistent with AGENTS.md:

| Locale | Requirement |
|--------|-------------|
| `en` (English) | Default; all copy written first in English |
| `zh-CN` (Simplified Chinese) | All wizard copy must be translated via the existing i18n layer — no hard-coded Chinese one-offs |

All wizard copy (headlines, body text, button labels, survey options, error messages) must route through the project's existing i18n mechanism (referenced in `src/lib/i18n.tsx` per AGENTS.md). No raw string literals for user-visible copy. The locale should be derived from the user's browser preference or their profile setting, consistent with how the rest of the product handles locale selection.

---

## 7. Success Metrics

| Metric | Definition | Target (to be set by PM after first 30-day cohort) |
|--------|------------|-----------------------------------------------------|
| Time-to-first-key (TTFK) | Elapsed seconds from sign-up completion to the moment the user copies their API key | Median < 3 min |
| Wizard completion rate | % of new users who reach step 5 ("You're all set!") | > 70% within first session |
| First-request rate | % of users who make at least one successful API call (`/v1/chat/completions` with their key) within 24 hours of sign-up | > 30% |
| Payment method attachment rate | % of users who complete step 3 (add payment) vs skip | Baseline to be established |
| Survey completion rate | % of users who select an option in step 4 | Baseline to be established |
| Wizard abandonment by step | % of users who exit at each step without completing | Baseline, used to identify friction points |
| Return-and-complete rate | % of users who abandoned and then returned to finish | > 40% of abandoners |

Instrumentation: Each step transition and the final completion event should fire an analytics event. The event schema is the Architect's concern; the wizard front-end just fires it.

---

## 8. Prioritized Backlog

### MVP (must ship with the wizard)

| # | Item |
|---|------|
| M1 | Step 1 — account type selection (Individual / Organization), persisted |
| M2 | Step 2 — workspace display + auto key creation + one-time key reveal + copy button |
| M3 | Step 2 — TypeScript and REST code sample tabs using live key prefix |
| M4 | Step 3 — payment method form wired to `createPaymentMethodSetupSessionForCurrentUser` + "I'll do this later" skip |
| M5 | Step 3 — graceful no-op when Stripe is not configured |
| M6 | Step 4 — single-choice survey with Continue (no blocking) |
| M7 | Step 5 — completion screen with Go to Dashboard + Read the Docs CTAs |
| M8 | Wizard completion flag — prevents re-triggering for already-onboarded users |
| M9 | Mid-wizard resume — server-persisted progress so abandoning and returning works |
| M10 | i18n — en + zh-CN for all wizard copy |
| M11 | Readiness gate — Step 5 Playground CTA conditional on `readiness.status === 'ready'` |

### Post-MVP / Later

| # | Item | Rationale |
|---|------|-----------|
| L1 | Organization branch — org name input, domain, initial team invite | Deferred; org management is a later release |
| L2 | Animated progress indicator between steps | Polish |
| L3 | Interactive code sample with live "Run" button wired to Playground | Nice-to-have; requires Playground (sub-project B) integration |
| L4 | Referral / promo code input during step 1 | Marketing feature, not core onboarding |
| L5 | Deeper free-credits explainer (what models are available for free) | Nice contextual detail |
| L6 | Auto top-up configuration during step 3 | Power user feature; can be offered post-step-5 from billing settings |
| L7 | Locale preference selection within the wizard | Product-wide i18n preference is a larger initiative |
| L8 | Step analytics dashboard for PM visibility | Requires analytics infrastructure |

---

## 9. Open Questions for Tech Lead / Architect

| # | Question | Impact if unresolved |
|---|----------|----------------------|
| OQ1 | **Wizard completion & progress persistence**: Should wizard state (current step, account type, survey answer, key-already-created flag) live in a new `user_onboarding` Drizzle table, or as JSON metadata on the existing user record? Drizzle schema + migration needed either way. | Blocks M8, M9 |
| OQ2 | **Key creation timing**: Should the key be created server-side when the user reaches step 2, or when they land on step 1 (eagerly)? Eager creation avoids a loading state on step 2 but creates a key even if the user abandons at step 1. | Blocks M2 |
| OQ3 | **Step 2 key reveal UX**: The one-time plaintext is returned from `createApiKeyForUser.plaintextKey`. If the wizard is a multi-page server-rendered flow (SSR), how is the plaintext transferred to the client without logging it? Should step 2 be a client-only component holding the key in memory only? | Security concern; blocks M2 |
| OQ4 | **Stripe redirect re-entry into wizard**: After Stripe redirects back to `success_url` or `cancel_url`, the wizard must know which step to resume at. What URL pattern and query params should the wizard use to encode step state? (`/onboarding?step=3&stripe=success`) | Blocks M4 |
| OQ5 | **Survey storage**: Is a dedicated `onboarding_survey` table needed, or is a JSON blob on the user record sufficient for the initial product? Does the team need row-level queryability for analytics? | Blocks M6 |
| OQ6 | **Wizard route**: Should the wizard live at `/onboarding` (a dedicated route) or as a modal overlay injected by the root layout when the completion flag is absent? The modal approach is less disruptive but harder to deep-link to a specific step. | Architectural decision; affects M8, M9 |
| OQ7 | **No provider runtime keys**: If no upstream provider API key is configured (`provider_runtime.total_configured === 0`), the readiness engine blocks. Should the wizard surface a message to the user (unlikely for end-users but possible on a fresh self-hosted install), or is provider config always an ops responsibility pre-launch? | Affects step 5 CTA logic (M11) |
| OQ8 | **"Read the Docs" URL**: What is the canonical docs URL to link from step 5? Is it the same domain (`/docs`), a separate hosted docs site, or a future Sub-project C page? | Blocks M7 |

---

*This document covers requirements only. Implementation approach, route structure, component design, and schema decisions are delegated to the Architect and Tech Lead.*

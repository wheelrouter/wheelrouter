# Sub-project A — Onboarding Wizard: Architecture Design

- Date: 2026-06-24
- Branch: `onboarding-wizard`
- Status: Draft — awaiting Tech Lead review
- Author: Architect
- Related:
  - Requirements: `docs/team/onboarding-wizard/A-requirements.md`
  - Journey map: `docs/superpowers/specs/2026-06-24-normal-user-journey-design.md`
  - Sub-project B (built): `docs/superpowers/specs/2026-06-24-chatroom-refactor-design.md`

---

## 1. Component / Route Map

### 1.1 Route

The wizard lives at a **dedicated route** `/onboarding` (answers OQ6 from requirements). Rationale:

- It can be deep-linked with `?step=N` and `?stripe=success|cancelled` query params for Stripe re-entry (OQ4).
- It is simpler to redirect already-onboarded users away from `/onboarding` than to conditionally suppress an overlay in the root layout.
- The root layout (`src/routes/__root.tsx`) adds a single `beforeLoad` guard: if the user is authenticated and `wizardCompletedAt` is set, redirect to `/dashboard`. If the user is unauthenticated, redirect to `/login`.

**New file:** `src/routes/onboarding.tsx`

```
Route: /onboarding?step=1|2|3|4|5&stripe=success|cancelled
File:  src/routes/onboarding.tsx
```

The `register.tsx` signup callback (currently lands at the root `/`) will be updated to redirect to `/onboarding` on first authentication. Concretely: `src/routes/register.tsx` already delegates to `<Auth view="signUp" />` from Better Auth's `auth-client`. The Better Auth `onSuccess` callback (or a `callbackURL` param passed to sign-up) should point to `/onboarding`. No change to Better Auth itself is needed — just pass `callbackURL: '/onboarding'` to the sign-up call in `src/components/auth/auth.tsx`.

### 1.2 Wizard Step Components

All under `src/components/onboarding/` (follows the sub-project B pattern of `src/components/chat/`):

| File | Responsibility |
|---|---|
| `WizardShell.tsx` | Modal-style full-screen container; progress dots (1–5); Back/Continue footer; orchestrates step render |
| `Step1Welcome.tsx` | Value cards; Individual/Organization radio; i18n |
| `Step2WorkspaceKey.tsx` | Workspace name display; masked key + one-time copy button; TS/REST code sample tabs |
| `Step3Payment.tsx` | Payment form fields; Stripe redirect trigger; "I'll do this later" skip; graceful no-op when Stripe absent |
| `Step4Survey.tsx` | Single-choice radio group of 9 options; optional — Continue always enabled |
| `Step5Complete.tsx` | Summary (workspace, key prefix, credit balance in USD); "Go to Dashboard" + "Read the Docs" CTAs; conditional Playground CTA |

Supporting hook: `src/lib/onboarding/use-wizard-state.ts` — client-side hook wrapping the server state and driving transitions.

### 1.3 State Machine

```
State: IDLE → STEP_1 → STEP_2 → STEP_3 → STEP_4 → STEP_5 → DONE
                 ↕         ↕        ↕        ↕
              (back)     (back)   (back)   (back)
                                  (skip)   (skip)
```

Transitions:

| From | Event | To | Guard |
|---|---|---|---|
| IDLE | page load, user authenticated, wizard not complete | STEP_1 | `wizardCompletedAt IS NULL` |
| STEP_1 | Continue clicked | STEP_2 | `accountType` selected |
| STEP_2 | Continue clicked | STEP_3 | always (key confirmed by server before render) |
| STEP_3 | "Save payment method" | Stripe redirect → return to STEP_4 | `stripe=success` query param |
| STEP_3 | "I'll do this later" | STEP_4 | always |
| STEP_3 | Stripe not configured | STEP_4 | auto-advance on render, no user action |
| STEP_4 | Continue or Skip | STEP_5 | always (survey optional) |
| STEP_5 | "Go to Dashboard" | DONE → redirect `/dashboard` | server marks `wizardCompletedAt` |
| ANY | browser refresh | resume at `onboardingStep` from server | — |
| ANY | back button in footer | prev step | step >= 2 |

**Progress dots:** 5 dots displayed in `WizardShell`. Step 3 is auto-advance-only when Stripe is absent — dot renders but is skipped instantly (not shown to user as a step).

**Resume after abandon:** The `onboardingStep` column (see §4) is written server-side at each transition via `POST /api/onboarding/state`. On fresh page load the wizard reads the stored step via `GET /api/onboarding/state` and renders at that step.

### 1.4 Where Wizard State Lives

| State | Storage | Rationale |
|---|---|---|
| `accountType` ("individual"\|"organization") | `userOnboarding.accountType` column (new table, see §4) | Must survive sessions; needed for future personalization |
| `onboardingStep` (1–5) | `userOnboarding.currentStep` column | Resume-after-abandon; server-authoritative |
| `wizardCompletedAt` | `userOnboarding.completedAt` timestamp | Gate guard; null = not done |
| `surveySource` | `userOnboarding.surveySource` column | Analytics; see §4 |
| Plaintext API key | **Client memory only** (React state in `Step2WorkspaceKey`) | Never persisted; cleared on Continue/unmount |
| Stripe redirect step | `?step=3&stripe=success|cancelled` query param | Stateless; re-entry point |

---

## 2. Backend Wiring Per Step

### Step 1 — Account Type

**Server fn:** `recordOnboardingAccountType` (new, in `src/lib/onboarding.server.ts`)

- Called via `POST /api/onboarding/state` with `{ step: 1, accountType: 'individual'|'organization' }`.
- Upserts `userOnboarding` row (see §4); sets `accountType` and advances `currentStep` to 2.
- Returns updated `OnboardingState`.

**Existing reuse:** `readCurrentSession` from `src/lib/session.server.ts` (line 1) for auth gate.

### Step 2 — Workspace Ready & API Key Reveal

**Trigger:** Client calls `GET /api/onboarding/state` when entering step 2. The server fn `getOnboardingState` (new) calls `getPersonalOnboardingReadinessForUser` (`src/lib/personal-onboarding-readiness.server.ts`, line 465). The readiness engine already calls:

- `ensureDefaultWorkspaceForUser` (`src/lib/workspaces.server.ts`, line 87) — workspace guaranteed before response.
- `getOrCreateCreditWallet` (`src/lib/credits.server.ts`, line 143) — seeds `DEFAULT_FREE_CREDITS_MICRO_USD` (5_000_000 micro-USD = $5) and writes a "Free starting credits" ledger entry.
- `listApiKeysForUser` (`src/lib/api-keys.server.ts`, line 38) — used to compute `api_key_acquisition.status`.

**Key creation (answering OQ2 and OQ3):** Key is created **lazily on entering step 2**, not eagerly on step 1. Flow:

1. Server fn `getOnboardingState` checks `readiness.api_key_acquisition.status`.
2. If `status === 'key_missing'`: calls `createApiKeyForUser(userId, { name: 'Onboarding key' })` (`src/lib/api-keys.server.ts`, line 407). This returns `{ ...key, plaintextKey }` where `plaintextKey` is the `sk-agw_`-prefixed random bytes (line 421: `createPlaintextApiKey()`). Only the SHA-256 hash is stored (`hashApiKey`, line 9); plaintext is never written to the DB.
3. The `plaintextKey` is included in the JSON response from the server fn **once, inline with the step-2 state payload**. The API route is session-authenticated and HTTPS-only; this is the same security model OpenRouter uses.
4. If `status === 'key_ready'`: no new key is created; `plaintextKey` is `null` in the response. The client shows the prefix + last-4 with a "Key was shown at creation time" note.
5. The server fn sets `userOnboarding.onboardingKeyId` = newly created key's `id` (for idempotency — prevents double creation on retry, answering OQ2 race condition).

**One-time reveal UX (OQ3):** `Step2WorkspaceKey` holds `plaintextKey` in a `useRef` / `useState`. On Continue or component unmount the ref is cleared. The key is never written to `localStorage`, `sessionStorage`, or the URL. This is a **client-only component** (`'use client'` / no SSR for the key reveal section) so the plaintext is not logged by server-side rendering.

**Code sample tabs:** The `first_success_smoke` object from the readiness response provides `curl_command` (built by `buildFirstSuccessCurlCommand` at `src/lib/personal-onboarding-readiness.server.ts`, line 1129). The TypeScript tab uses the north-star pattern from `AGENTS.md` lines 22–29:

```ts
import OpenAI from 'openai'
const client = new OpenAI({ apiKey: '<your sk-agw_ key>', baseURL: '<base_url>/v1' })
```

`<base_url>` is `process.env.BETTER_AUTH_URL` (same env var used by `createPaymentMethodSetupSessionForCurrentUser` at `src/lib/billing.server.ts`, line 225).

### Step 3 — Payment Method

**Existing server fn (confirmed):** `createPaymentMethodSetupSessionForCurrentUser` exists at `src/lib/billing.server.ts`, line 258. Signature:

```ts
export async function createPaymentMethodSetupSessionForCurrentUser(): Promise<
  { url: string; links: BillingCheckoutLinks } | { error: string; links: BillingCheckoutLinks }
>
```

It calls `getOrCreateStripeCustomer` (line 537), then `stripe.checkout.sessions.create` in `mode: 'setup'` (line 275). `success_url` is currently `${authUrl}/billing?payment_method=success` (line 282).

**Wizard override:** The wizard must pass a wizard-specific `success_url` and `cancel_url`. Since the existing fn hardcodes these, the wizard calls a new thin wrapper:

```
POST /api/onboarding/payment-method-setup
```

This endpoint calls a new server fn `createPaymentMethodSetupSessionForWizard` (in `src/lib/onboarding.server.ts`) that delegates to the same Stripe logic but passes:

```
success_url: `${authUrl}/onboarding?step=4&stripe=success`
cancel_url:  `${authUrl}/onboarding?step=3&stripe=cancelled`
```

When `getStripe()` returns `null` (no `STRIPE_SECRET_KEY`), the endpoint returns `{ skipped: true }` and the client auto-advances to step 4.

**Stripe re-entry (OQ4):** The `onboarding.tsx` route reads `?step` and `?stripe` search params in its `loader`. If `step=4&stripe=success`, it shows step 4. If `step=3&stripe=cancelled`, it resumes step 3 with no error. The server updates `currentStep` accordingly via `recordOnboardingProgress`.

### Step 4 — Survey

**New storage needed** (see §4). Server fn `recordOnboardingSurvey` (new, `src/lib/onboarding.server.ts`):

- Called via `POST /api/onboarding/survey`.
- Validates `source` against the 9 allowed values.
- Writes to `userOnboarding.surveySource` and advances `currentStep` to 5.
- Returns `{ ok: true }`.

If user clicks "Skip" or "Continue" with no selection, the client calls the same endpoint with `source: null`.

### Step 5 — Completion

**Server fn `completeOnboarding`** (new, `src/lib/onboarding.server.ts`):

- Called via `POST /api/onboarding/complete`.
- Sets `userOnboarding.completedAt = NOW()`.
- Returns updated `OnboardingState`.

After this call, the dashboard `beforeLoad` guard (which reads `wizardCompletedAt`) will not re-trigger the wizard.

**"Go to Dashboard"** navigates to `/dashboard`. On load, `dashboard.tsx`'s existing `beforeLoad` (`src/routes/dashboard.tsx`, line 1054) already redirects unauthenticated users to `/login`. No change needed there.

**Playground CTA (M11):** Conditionally rendered only when the readiness response has `status === 'ready'` (i.e., `buildReadinessSteps` returns all-true, `src/lib/personal-onboarding-readiness.server.ts`, line 542). This guards against the no-provider-keys case (OQ7).

**"Read the Docs" URL (OQ8):** Use `/docs` (the existing route at `src/routes/docs.tsx`) for MVP. Opens in `target="_blank"`.

---

## 3. New Interface Contracts

### 3.1 New Server Functions (all in `src/lib/onboarding.server.ts`)

```ts
// Upserts the userOnboarding row for the current session user.
// Called at every step transition.
export async function recordOnboardingProgress(input: {
  step: 1 | 2 | 3 | 4 | 5
  accountType?: 'individual' | 'organization'
}): Promise<OnboardingState>

// Returns current wizard state including readiness snapshot for step 2.
// If no active key and step >= 2, creates the key and stores its id.
export async function getOnboardingState(): Promise<OnboardingState & {
  readiness: PersonalOnboardingReadiness
  plaintextKey: string | null  // non-null only on first key creation
}>

// Records the survey answer (nullable = skipped).
export async function recordOnboardingSurvey(input: {
  source: SurveySource | null
}): Promise<{ ok: true }>

// Marks wizard complete; sets completedAt.
export async function completeOnboarding(): Promise<OnboardingState>

// Stripe setup session with wizard-specific redirect URLs.
export async function createPaymentMethodSetupSessionForWizard(): Promise<
  { url: string } | { skipped: true } | { error: string }
>
```

**Return type `OnboardingState`:**

```ts
type SurveySource =
  | 'twitter_x'
  | 'linkedin'
  | 'youtube'
  | 'newsletter'
  | 'conference'
  | 'friend_or_colleague'
  | 'google'
  | 'chatgpt_perplexity_claude'
  | 'other'

type OnboardingState = {
  object: 'user_onboarding_state'
  userId: string
  accountType: 'individual' | 'organization' | null
  currentStep: 1 | 2 | 3 | 4 | 5
  onboardingKeyId: string | null   // DB id of the auto-created key (for idempotency)
  surveySource: SurveySource | null
  completedAt: string | null       // ISO timestamp; null = not done
}
```

### 3.2 New API Endpoints (all under `src/routes/api/onboarding/`)

| Method | Path | Handler | Auth |
|---|---|---|---|
| `GET` | `/api/onboarding/state` | `getOnboardingState` | session |
| `POST` | `/api/onboarding/state` | `recordOnboardingProgress` | session |
| `POST` | `/api/onboarding/survey` | `recordOnboardingSurvey` | session |
| `POST` | `/api/onboarding/complete` | `completeOnboarding` | session |
| `POST` | `/api/onboarding/payment-method-setup` | `createPaymentMethodSetupSessionForWizard` | session |

New route files (TanStack Start `createFileRoute` pattern, following `src/routes/api/onboarding/readiness.ts`):
- `src/routes/api/onboarding/state.ts`
- `src/routes/api/onboarding/survey.ts`
- `src/routes/api/onboarding/complete.ts`
- `src/routes/api/onboarding/payment-method-setup.ts`

The existing `src/routes/api/onboarding/readiness.ts` is reused unchanged; `getOnboardingState` calls it internally.

### 3.3 Client Hook

`src/lib/onboarding/use-wizard-state.ts`:

```ts
// Thin wrapper around fetch calls to the onboarding API endpoints.
// Drives WizardShell step transitions and holds plaintextKey in memory.
export function useWizardState(): {
  state: OnboardingState | null
  readiness: PersonalOnboardingReadiness | null
  plaintextKey: string | null        // cleared after step 2 Continue
  isLoading: boolean
  advance(payload?: Partial<OnboardingState>): Promise<void>
  back(): void
  recordSurvey(source: SurveySource | null): Promise<void>
  complete(): Promise<void>
  triggerPaymentSetup(): Promise<{ url: string } | { skipped: true }>
}
```

---

## 4. Data Model — Minimal Schema Changes

### 4.1 New Table: `user_onboarding`

**Decision (answers OQ1 and OQ5):** Use a dedicated table (not a JSON blob on `user`). Rationale:
- SQL-queryable `surveySource` for analytics without JSON parsing.
- `onboardingKeyId` FK enables idempotency check without a full `listApiKeysForUser` call.
- Consistent with the project's existing pattern of small, purpose-built tables (e.g., `support_action_log`, `stripe_webhook_event`).

```ts
// src/db/schema.ts addition (after existing tables)
export const userOnboarding = pgTable('user_onboarding', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: 'cascade' }),
  accountType: text('account_type'),          // 'individual' | 'organization' | null
  currentStep: integer('current_step').notNull().default(1),
  onboardingKeyId: text('onboarding_key_id'), // FK to api_key.id — for idempotency
  surveySource: text('survey_source'),        // SurveySource | null
  completedAt: timestamp('completed_at'),     // null = wizard not finished
  createdAt: timestamp('created_at').notNull(),
  updatedAt: timestamp('updated_at').notNull(),
})
```

**No FK constraint on `onboardingKeyId`** — the key may later be revoked by the user; we only need the id for idempotency during wizard execution.

### 4.2 Migration

**Next migration file:** `drizzle/0050_onboarding_wizard.sql`

```sql
CREATE TABLE IF NOT EXISTS "user_onboarding" (
  "id"                TEXT PRIMARY KEY,
  "user_id"           TEXT NOT NULL UNIQUE REFERENCES "user"("id") ON DELETE CASCADE,
  "account_type"      TEXT,
  "current_step"      INTEGER NOT NULL DEFAULT 1,
  "onboarding_key_id" TEXT,
  "survey_source"     TEXT,
  "completed_at"      TIMESTAMP,
  "created_at"        TIMESTAMP NOT NULL,
  "updated_at"        TIMESTAMP NOT NULL
);
```

No changes to any existing table. The `user` table (`src/db/schema.ts`, line 11) is intentionally left untouched — adding columns to Better Auth's managed `user` table risks conflicts with future Better Auth upgrades.

---

## 5. Reuse vs. Net-New

| Item | Reuse or New | Notes |
|---|---|---|
| `getPersonalOnboardingReadinessForUser` | **Reuse** (`src/lib/personal-onboarding-readiness.server.ts`, line 465) | Called inside `getOnboardingState`; provides workspace, credits, key status |
| `ensureDefaultWorkspaceForUser` | **Reuse** (`src/lib/workspaces.server.ts`, line 87) | Called by readiness engine; no direct call needed |
| `getOrCreateCreditWallet` | **Reuse** (`src/lib/credits.server.ts`, line 143) | Called by readiness engine; seeds free credits |
| `createApiKeyForUser` | **Reuse** (`src/lib/api-keys.server.ts`, line 407) | Called by `getOnboardingState` on first key creation; `plaintextKey` surfaced once |
| `readCurrentSession` | **Reuse** (`src/lib/session.server.ts`, line 4) | Auth gate in all new server fns |
| `createPaymentMethodSetupSessionForCurrentUser` | **Partial reuse** (`src/lib/billing.server.ts`, line 258) | Reuse Stripe logic; new `createPaymentMethodSetupSessionForWizard` wraps it with wizard redirect URLs |
| `GET /api/onboarding/readiness` | **Reuse** (`src/routes/api/onboarding/readiness.ts`) | Unchanged |
| `buildFirstSuccessCurlCommand` | **Reuse** (`src/lib/personal-onboarding-readiness.server.ts`, line 1129) | REST tab code sample |
| Better Auth session / `auth.ts` | **Reuse** | No changes to auth config |
| `useI18n` / `src/lib/i18n.tsx` | **Reuse** | All wizard copy routes through existing i18n layer |
| `src/routes/onboarding.tsx` | **New** | Wizard route |
| `src/components/onboarding/*.tsx` | **New** | 6 components (WizardShell + 5 steps) |
| `src/lib/onboarding/use-wizard-state.ts` | **New** | Client state hook |
| `src/lib/onboarding.server.ts` | **New** | 5 server fns |
| `src/routes/api/onboarding/state.ts` | **New** | GET + POST handlers |
| `src/routes/api/onboarding/survey.ts` | **New** | POST handler |
| `src/routes/api/onboarding/complete.ts` | **New** | POST handler |
| `src/routes/api/onboarding/payment-method-setup.ts` | **New** | POST handler |
| `drizzle/0050_onboarding_wizard.sql` | **New** | 1 table, no existing table changes |
| `userOnboarding` table in `src/db/schema.ts` | **New** | Appended to existing schema |

**Total net-new files:** 11 source files + 1 migration SQL.
**Total existing files modified:** `src/db/schema.ts` (append table), `src/components/auth/auth.tsx` (add `callbackURL: '/onboarding'` to sign-up).

---

## 6. Open Questions / Risks for Tech Lead

| # | Question / Risk | Severity | Recommendation |
|---|---|---|---|
| **R1** | **Plaintext key in HTTP response body** | High | The `GET /api/onboarding/state` response includes `plaintextKey` only when a new key is freshly created. This travels over HTTPS (Railway TLS). However, any server-side logging middleware that logs response bodies would capture it. **Action:** Confirm no response-body logging is active; add an explicit comment in the endpoint handler noting the sensitive field. Consider returning the plaintext only via a short-lived (30s TTL) server-sent event or a separate one-time endpoint `GET /api/onboarding/key-reveal` to further limit exposure window. |
| **R2** | **Stripe redirect breaks wizard step state** | High | After Stripe redirects back, the only state carrier is the URL query string (`?step=4&stripe=success`). If the user manually edits the URL, they can fake a "success" return. The server must verify the payment method was actually configured via `getBillingStatusForCurrentUser().paymentMethodConfigured` on step-4 load — not trust the query param alone. |
| **R3** | **Double key creation race** | Medium | If two tab refreshes hit `getOnboardingState` simultaneously both seeing `key_missing`, two keys are created. Mitigation: `userOnboarding.onboardingKeyId` is checked first — the server fn reads the row and only creates a key if `onboardingKeyId IS NULL`. Use `SELECT ... FOR UPDATE` (Drizzle: `.for('update')`) to serialize the check-and-create within a transaction. |
| **R4** | **`callbackURL` on OAuth providers** | Medium | OAuth providers (Google, WeChat, Slack, per `src/lib/auth.ts`) may not honour a `callbackURL` passed by the client; Better Auth typically derives the redirect from the configured `redirectURL` in the provider setup. Tech Lead must verify how Better Auth handles post-OAuth redirect for new sign-ups specifically, and whether `onAfterSignUp` hook or a session cookie check on dashboard load is a safer gate. |
| **R5** | **Wizard for existing users on branch cut** | Low | Users who signed up before this branch ships have no `userOnboarding` row. The wizard gate must treat a missing row as "not completed" — i.e., the default is to show the wizard. For existing users with keys and positive balance, `readiness.status === 'ready'` means they would see the wizard on next login. Consider a one-time backfill migration that inserts `user_onboarding` rows with `completed_at = NOW()` for all users who have at least one active API key at the time of deploy. |
| **R6** | **Step 3 Stripe form fields vs hosted Checkout** | Low | The requirements specify "full name, country, postal code" fields in the wizard UI. However, `createPaymentMethodSetupSessionForCurrentUser` creates a Stripe-hosted Checkout session (offsite redirect). The wizard UI form fields before the redirect are cosmetic only — Stripe's hosted page collects the actual payment data. The wizard form can either be removed (just show a button) or kept as a pre-flight visual. This is a UX decision for Tech Lead / PM but the form fields cannot substitute for Stripe's actual collection. |
| **R7** | **i18n key namespace** | Low | All new wizard copy must be added to both `en` and `zh-CN` translation maps in `src/lib/i18n.tsx`. Suggested prefix: `onboarding.*` (e.g., `onboarding.step1.headline`). Tech Lead should allocate the namespace and confirm the translation process (auto-translate draft → human review). |
| **R8** | **`/docs` as "Read the Docs" URL** | Low | The existing `src/routes/docs.tsx` route exists. Using `/docs` for the step-5 CTA is safe for MVP. If Sub-project C introduces a dedicated "getting started" page, this can be updated to that URL without a schema change. |

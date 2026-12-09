import { randomUUID } from 'node:crypto'

import { eq } from 'drizzle-orm'

import { db } from '#/db'
import { userOnboarding } from '#/db/schema'
import { createApiKeyForUserWithExecutor } from '#/lib/api-keys.server'
import {
  createPaymentMethodSetupSessionForWizard,
  getBillingStatusForCurrentUser,
} from '#/lib/billing.server'
import {
  getPersonalOnboardingReadinessForUser,
  type PersonalOnboardingReadiness,
} from '#/lib/personal-onboarding-readiness.server'
import { readCurrentSession } from '#/lib/session.server'

// Re-exported so route handlers can import everything onboarding-related from a
// single server module. The implementation lives in billing.server.ts because it
// needs the private Stripe helpers there.
export { createPaymentMethodSetupSessionForWizard }

export type SurveySource =
  | 'twitter_x'
  | 'linkedin'
  | 'youtube'
  | 'newsletter'
  | 'conference'
  | 'friend_or_colleague'
  | 'google'
  | 'chatgpt_perplexity_claude'
  | 'other'

const SURVEY_SOURCES: ReadonlySet<SurveySource> = new Set([
  'twitter_x',
  'linkedin',
  'youtube',
  'newsletter',
  'conference',
  'friend_or_colleague',
  'google',
  'chatgpt_perplexity_claude',
  'other',
])

export type AccountType = 'individual' | 'organization'

export type WizardStep = 1 | 2 | 3 | 4 | 5

export type OnboardingState = {
  object: 'user_onboarding_state'
  userId: string
  accountType: AccountType | null
  currentStep: WizardStep
  onboardingKeyId: string | null
  surveySource: SurveySource | null
  completedAt: string | null
}

type OnboardingRow = typeof userOnboarding.$inferSelect

function clampStep(step: number): WizardStep {
  if (step <= 1) return 1
  if (step >= 5) return 5
  return step as WizardStep
}

function normalizeAccountType(value: string | null): AccountType | null {
  return value === 'individual' || value === 'organization' ? value : null
}

function normalizeSurveySource(value: string | null): SurveySource | null {
  return value && SURVEY_SOURCES.has(value as SurveySource)
    ? (value as SurveySource)
    : null
}

function toOnboardingState(row: OnboardingRow): OnboardingState {
  return {
    object: 'user_onboarding_state',
    userId: row.userId,
    accountType: normalizeAccountType(row.accountType),
    currentStep: clampStep(row.currentStep),
    onboardingKeyId: row.onboardingKeyId,
    surveySource: normalizeSurveySource(row.surveySource),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
  }
}

async function requireSessionUser() {
  const session = await readCurrentSession()

  if (!session) {
    throw new Response('Unauthorized', { status: 401 })
  }

  return session.user
}

// Reads the onboarding row for a user, creating an empty one (currentStep=1) if
// it does not exist yet. A missing row means "wizard not started / not complete".
async function ensureOnboardingRow(userId: string): Promise<OnboardingRow> {
  const [existing] = await db
    .select()
    .from(userOnboarding)
    .where(eq(userOnboarding.userId, userId))
    .limit(1)

  if (existing) {
    return existing
  }

  const now = new Date()
  const [created] = await db
    .insert(userOnboarding)
    .values({
      id: randomUUID(),
      userId,
      currentStep: 1,
      createdAt: now,
      updatedAt: now,
    })
    // Concurrency safety: a parallel request may have just inserted the row.
    // On conflict do nothing, then re-read below.
    .onConflictDoNothing({ target: userOnboarding.userId })
    .returning()

  if (created) {
    return created
  }

  const [row] = await db
    .select()
    .from(userOnboarding)
    .where(eq(userOnboarding.userId, userId))
    .limit(1)

  if (!row) {
    throw new Response('Unable to initialize onboarding state', { status: 500 })
  }

  return row
}

// Returns the current wizard state plus the readiness snapshot used to drive
// step 2 (workspace ready, credits seeded, key status). The readiness engine
// internally guarantees the default workspace and credit wallet exist.
//
// SECURITY (R1): this payload NEVER contains the plaintext API key. The
// one-time plaintext reveal is isolated to revealOnboardingKey() /
// POST /api/onboarding/key-reveal. Here we only surface the safe key prefix and
// last-4 from the readiness snapshot.
export async function getOnboardingState(): Promise<
  OnboardingState & {
    readiness: PersonalOnboardingReadiness & { purchasesEnabled?: boolean }
    paymentMethodConfigured: boolean
  }
> {
  const user = await requireSessionUser()
  const [row, readiness, billing] = await Promise.all([
    ensureOnboardingRow(user.id),
    getPersonalOnboardingReadinessForUser(user),
    getBillingStatusForCurrentUser(),
  ])

  return {
    ...toOnboardingState(row),
    readiness: { ...readiness, purchasesEnabled: billing.purchasesEnabled },
    paymentMethodConfigured: billing.paymentMethodConfigured,
  }
}

// Upserts wizard progress at each step transition. Optionally records the
// account type chosen in step 1. Never moves currentStep backwards below the
// already-stored max via the server (the client drives Back locally), but it
// will set whatever step the client confirms it is on so refresh-resume works.
export async function recordOnboardingProgress(input: {
  step: number
  accountType?: unknown
}): Promise<OnboardingState> {
  const user = await requireSessionUser()
  const existing = await ensureOnboardingRow(user.id)

  const nextStep = clampStep(Math.trunc(Number(input.step)) || existing.currentStep)
  const accountType =
    input.accountType === 'individual' || input.accountType === 'organization'
      ? input.accountType
      : (normalizeAccountType(existing.accountType) ?? null)

  const [updated] = await db
    .update(userOnboarding)
    .set({
      currentStep: nextStep,
      accountType,
      updatedAt: new Date(),
    })
    .where(eq(userOnboarding.userId, user.id))
    .returning()

  return toOnboardingState(updated ?? existing)
}

// Records the optional step-4 survey answer. A null source means the user
// skipped — survey is always optional (data minimization).
export async function recordOnboardingSurvey(input: {
  source?: unknown
}): Promise<{ ok: true }> {
  const user = await requireSessionUser()
  await ensureOnboardingRow(user.id)

  const source =
    typeof input.source === 'string'
      ? normalizeSurveySource(input.source)
      : null

  await db
    .update(userOnboarding)
    .set({
      surveySource: source,
      currentStep: 5,
      updatedAt: new Date(),
    })
    .where(eq(userOnboarding.userId, user.id))

  return { ok: true }
}

// Marks the wizard complete. Idempotent: repeated calls keep the original
// completedAt instead of resetting it.
export async function completeOnboarding(): Promise<OnboardingState> {
  const user = await requireSessionUser()
  const existing = await ensureOnboardingRow(user.id)

  if (existing.completedAt) {
    return toOnboardingState(existing)
  }

  const [updated] = await db
    .update(userOnboarding)
    .set({
      completedAt: new Date(),
      currentStep: 5,
      updatedAt: new Date(),
    })
    .where(eq(userOnboarding.userId, user.id))
    .returning()

  return toOnboardingState(updated ?? existing)
}

export type OnboardingKeyReveal =
  | {
      revealed: true
      plaintextKey: string
      keyPrefix: string
      keyLast4: string
      keyId: string
    }
  | { revealed: false; keyId: string | null }

// SECURITY (R1): dedicated one-time plaintext-key endpoint. The `sk-agw_`
// plaintext is returned EXACTLY ONCE — the first time a user reveals their
// onboarding platform key. It is never persisted (only the SHA-256 hash is
// stored by createApiKeyForUser) and never travels through the generic state
// endpoint.
//
// Idempotency / anti key-spray (R5): the userOnboarding.onboardingKeyId column
// is the lock. We take a transaction with a row-level FOR UPDATE on the
// onboarding row so concurrent reveals / refreshes serialize and create at most
// ONE key. If a key already exists we return { revealed: false } and the
// plaintext is gone for good (cannot be derived from the hash).
//
// The auto-created key inherits createApiKeyForUser defaults: canManageKeys is
// false and the standard per-key rate limit / budget apply (least privilege).
export async function revealOnboardingKey(): Promise<OnboardingKeyReveal> {
  const user = await requireSessionUser()
  await ensureOnboardingRow(user.id)

  return db.transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(userOnboarding)
      .where(eq(userOnboarding.userId, user.id))
      .for('update')
      .limit(1)

    // Already created — plaintext was shown once and is irrecoverable.
    if (locked?.onboardingKeyId) {
      return { revealed: false as const, keyId: locked.onboardingKeyId }
    }

    const created = await createApiKeyForUserWithExecutor(
      tx,
      user.id,
      {
        name: 'Onboarding key',
      },
      { actorApiKeyId: null },
    )

    const [updated] = await tx
      .update(userOnboarding)
      .set({ onboardingKeyId: created.id, updatedAt: new Date() })
      .where(eq(userOnboarding.userId, user.id))
      .returning({ onboardingKeyId: userOnboarding.onboardingKeyId })

    if (!updated) {
      throw new Error('Failed to persist onboarding key assignment.')
    }

    return {
      revealed: true as const,
      plaintextKey: created.plaintextKey,
      keyPrefix: created.keyPrefix,
      keyLast4: created.keyLast4,
      keyId: created.id,
    }
  })
}

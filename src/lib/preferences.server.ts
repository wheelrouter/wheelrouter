import { randomUUID } from 'node:crypto'

import { eq } from 'drizzle-orm'

import { db } from '#/db'
import { userPreference } from '#/db/schema'
import { readCurrentSession } from '#/lib/session.server'

// Account-level preferences backing the dashboard Preferences page so toggles +
// date format persist across sessions. Effects (low-balance alert engine,
// browser notifications) are layered on separately; this module owns storage.

export type UserPreferences = {
  analyticsCookies: boolean
  lowBalanceAlerts: boolean
  chatCompletionNotifications: boolean
  dateFormat: string
}

type PreferenceRow = typeof userPreference.$inferSelect

function toPreferences(row: PreferenceRow): UserPreferences {
  return {
    analyticsCookies: row.analyticsCookies,
    lowBalanceAlerts: row.lowBalanceAlerts,
    chatCompletionNotifications: row.chatCompletionNotifications,
    dateFormat: row.dateFormat,
  }
}

async function ensureRowForUser(userId: string): Promise<PreferenceRow> {
  const [existing] = await db
    .select()
    .from(userPreference)
    .where(eq(userPreference.userId, userId))
    .limit(1)

  if (existing) {
    return existing
  }

  const now = new Date()
  const [created] = await db
    .insert(userPreference)
    .values({ id: randomUUID(), userId, createdAt: now, updatedAt: now })
    .onConflictDoNothing({ target: userPreference.userId })
    .returning()

  if (created) {
    return created
  }

  const [row] = await db
    .select()
    .from(userPreference)
    .where(eq(userPreference.userId, userId))
    .limit(1)

  if (!row) {
    throw new Response('Unable to initialize preferences', { status: 500 })
  }

  return row
}

export async function getPreferencesForCurrentUser(): Promise<UserPreferences> {
  const session = await readCurrentSession()

  if (!session) {
    throw new Response('Unauthorized', { status: 401 })
  }

  return toPreferences(await ensureRowForUser(session.user.id))
}

export async function updatePreferencesForCurrentUser(
  patch: Partial<UserPreferences>,
): Promise<UserPreferences> {
  const session = await readCurrentSession()

  if (!session) {
    throw new Response('Unauthorized', { status: 401 })
  }

  await ensureRowForUser(session.user.id)

  const set: Partial<typeof userPreference.$inferInsert> = {}
  if (patch.analyticsCookies !== undefined) set.analyticsCookies = patch.analyticsCookies
  if (patch.lowBalanceAlerts !== undefined) set.lowBalanceAlerts = patch.lowBalanceAlerts
  if (patch.chatCompletionNotifications !== undefined)
    set.chatCompletionNotifications = patch.chatCompletionNotifications
  if (patch.dateFormat !== undefined) set.dateFormat = patch.dateFormat

  if (Object.keys(set).length > 0) {
    set.updatedAt = new Date()
    await db
      .update(userPreference)
      .set(set)
      .where(eq(userPreference.userId, session.user.id))
  }

  const [row] = await db
    .select()
    .from(userPreference)
    .where(eq(userPreference.userId, session.user.id))
    .limit(1)

  return toPreferences(row!)
}

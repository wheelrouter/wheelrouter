/**
 * Local-only password reset. Hashes the new password with Better Auth's own
 * hasher (auth.$context.password.hash) so the stored format is byte-compatible,
 * then updates the user's `credential` account row. Use when the email-based
 * reset flow is unavailable (no SMTP configured in local dev).
 *
 * Usage:
 *   RESET_EMAIL=user@example.invalid RESET_PASSWORD='NewPass123' \
 *     DATABASE_URL='...' node_modules/.bin/dotenv -e .env.local -- \
 *     node_modules/.bin/tsx scripts/reset-password.ts
 */
import { and, eq } from 'drizzle-orm'

import { db } from '#/db'
import { account, user } from '#/db/schema'
import { auth } from '#/lib/auth'

async function main() {
  const email = (process.env.RESET_EMAIL ?? '').toLowerCase().trim()
  const newPassword = process.env.RESET_PASSWORD ?? ''

  if (!email || !newPassword) {
    throw new Error('RESET_EMAIL and RESET_PASSWORD env vars are required')
  }
  if (newPassword.length < 8) {
    throw new Error('Password must be at least 8 characters')
  }

  const [existing] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email))
    .limit(1)

  if (!existing) {
    throw new Error(`No user found for ${email}`)
  }

  const ctx = await auth.$context
  const hash = await ctx.password.hash(newPassword)

  const updated = await db
    .update(account)
    .set({ password: hash, updatedAt: new Date() })
    .where(and(eq(account.userId, existing.id), eq(account.providerId, 'credential')))
    .returning({ id: account.id })

  if (updated.length === 0) {
    throw new Error(`No credential account for ${email} (social-only login?)`)
  }

  console.log(`OK: password reset for ${email} (${updated.length} account row updated)`)
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('reset-password failed:', error)
    process.exit(1)
  })

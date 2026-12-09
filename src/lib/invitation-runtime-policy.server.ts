import type { BetterAuthOptions, BetterAuthPlugin } from 'better-auth'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { z } from 'zod'

type Environment = Readonly<Record<string, string | undefined>>
type Identity = { email: string }
type UserReader = (userId: string) => Promise<Identity | null>

/** Unset/false preserves existing deployments. A configured typo must not open access. */
export function runtimeInvitationRestrictionEnabled(env: Environment = process.env) {
  return env.INVITE_ONLY_ENABLED !== undefined && env.INVITE_ONLY_ENABLED !== 'false'
}

export function isRuntimeInvitationIdentityAllowed(identity: Identity, env: Environment = process.env) {
  if (!runtimeInvitationRestrictionEnabled(env)) return true
  if (env.INVITE_ONLY_ENABLED !== 'true') return false
  const email = identity.email.trim().toLowerCase()
  if (email.endsWith('@wallet.invalid')) {
    const entries = (env.INVITE_WALLET_ALLOWLIST ?? '').split(/[,\r\n]/).map(value => value.trim().toLowerCase()).filter(Boolean)
    return entries.every(value => /^0x[a-f0-9]{40}$/.test(value)) && entries.includes(email.split('@')[0])
  }
  const entries = (env.INVITE_EMAIL_ALLOWLIST ?? '').split(/[,\r\n]/).map(value => value.trim().toLowerCase()).filter(Boolean)
  return entries.every(value => !value.includes('*') && z.email().safeParse(value).success) && entries.includes(email)
}

async function loadUser(userId: string): Promise<Identity | null> {
  const [{ db, schema }, { eq }] = await Promise.all([import('#/db'), import('drizzle-orm')])
  const [identity] = await db.select({ email: schema.user.email }).from(schema.user).where(eq(schema.user.id, userId)).limit(1)
  return identity ?? null
}

export async function isRuntimeInvitationUserAllowed(
  userId: string,
  options: { env?: Environment; loadUser?: UserReader } = {},
) {
  const env = options.env ?? process.env
  if (!runtimeInvitationRestrictionEnabled(env)) return true
  if (env.INVITE_ONLY_ENABLED !== 'true') return false
  // Read the current identity, never the email cached inside a cookie or API-key snapshot.
  const identity = await (options.loadUser ?? loadUser)(userId)
  return identity !== null && isRuntimeInvitationIdentityAllowed(identity, env)
}

export function createRuntimeInvitationSessionHooks(
  allowed: (userId: string) => Promise<boolean> = isRuntimeInvitationUserAllowed,
): NonNullable<BetterAuthOptions['databaseHooks']> {
  return {
    session: {
      create: {
        before: async session => {
          if (!await allowed(session.userId)) throw new APIError('FORBIDDEN', {
            code: 'INVITATION_REQUIRED', message: 'An active invitation is required to sign in.',
          })
          return { data: session }
        },
      },
    },
  }
}

export function createRuntimeInvitationSessionPlugin(
  allowed: (userId: string) => Promise<boolean> = isRuntimeInvitationUserAllowed,
): BetterAuthPlugin {
  return {
    id: 'runtime-invitation-access',
    hooks: {
      after: [{
        matcher: context => context.path === '/get-session',
        handler: createAuthMiddleware(async context => {
          const returned: unknown = context.context.returned
          if (!returned || typeof returned !== 'object' || !('user' in returned)) return
          const user = returned.user
          if (!user || typeof user !== 'object' || !('id' in user) || typeof user.id !== 'string') return
          if (!await allowed(user.id)) {
            context.setHeader('cache-control', 'private, no-store')
            return context.json(null)
          }
        }),
      }],
    },
  }
}

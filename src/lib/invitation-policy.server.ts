import type { BetterAuthOptions } from 'better-auth'
import { APIError } from 'better-auth/api'
import { z } from 'zod'
import { isRuntimeInvitationIdentityAllowed, runtimeInvitationRestrictionEnabled } from './invitation-runtime-policy.server'

export function createInvitationDatabaseHooks(
  readAllowlist: () => string | undefined = () =>
    process.env.INVITE_EMAIL_ALLOWLIST,
  readWalletAllowlist: () => string | undefined = () => process.env.INVITE_WALLET_ALLOWLIST,
  allowLocalAccountCreation: () => boolean = isLocalAccountCreationEnabled,
): NonNullable<BetterAuthOptions['databaseHooks']> {
  return {
    user: {
      create: {
        before: async (user, context) => {
          if (runtimeInvitationRestrictionEnabled() && !isRuntimeInvitationIdentityAllowed(user)) {
            throw new APIError('FORBIDDEN', { code: 'INVITATION_REQUIRED', message: 'An active invitation is required to create an account.' })
          }
          const publicRegistration = process.env.AUTH_PUBLIC_REGISTRATION_ENABLED === 'true'
          if (user.email.toLowerCase().endsWith('@wallet.invalid')) {
            const address = user.email.split('@')[0].toLowerCase()
            const wallets = (readWalletAllowlist() ?? '').split(/[,\r\n]/).map(value => value.trim().toLowerCase()).filter(Boolean)
            // Only the SIWE verification path may create a wallet identity.
            // A public email signup must never claim another person's wallet.
            if (publicRegistration && context?.path === '/siwe/verify' && /^0x[a-f0-9]{40}$/.test(address)) return { data: user }
            if (context?.path === '/siwe/verify' && wallets.every(value => /^0x[a-f0-9]{40}$/.test(value)) && wallets.includes(address)) return { data: user }
            throw new APIError('FORBIDDEN', { code: 'INVITATION_REQUIRED', message: 'This wallet needs an invitation before its first sign-in.' })
          }
          if (publicRegistration && (
            context?.path === '/sign-up/email' ||
            (user.emailVerified === true && context?.path === '/callback/:id' &&
              ['google', 'github'].includes(context.params?.id ?? ''))
          ) && z.email().safeParse(user.email).success) {
            // Email/password sessions still require verification in auth options.
            // OAuth users are admitted only after the provider verifies identity.
            return { data: user }
          }
          if (allowLocalAccountCreation()) return { data: user }
          // Read server-only configuration at creation time. Empty or malformed
          // lists deny new accounts; existing account sign-in never uses this hook.
          const entries = (readAllowlist() ?? '')
            .split(/[,\r\n]/)
            .map((email) => email.trim().toLowerCase())
            .filter(Boolean)
          if (
            entries.every(
              (email) =>
                !email.includes('*') && z.email().safeParse(email).success,
            ) &&
            entries.includes(user.email.trim().toLowerCase())
          ) {
            return { data: user }
          }
          throw new APIError('FORBIDDEN', {
            code: 'INVITATION_REQUIRED',
            message: 'An invitation is required to create an account.',
          })
        },
      },
    },
  }
}

function isLocalAccountCreationEnabled() {
  if (
    process.env.NODE_ENV !== 'development' ||
    process.env.AUTH_ALLOW_LOCAL_ACCOUNT_CREATION !== 'true'
  ) {
    return false
  }

  try {
    const url = new URL(process.env.BETTER_AUTH_URL ?? '')
    return (
      url.protocol === 'http:' &&
      ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    )
  } catch {
    return false
  }
}

import { APIError, createAuthMiddleware } from 'better-auth/api'
import { siwe } from 'better-auth/plugins/siwe'
import { verifyMessage, type Address, type Hex } from 'viem'
import { parseSiweMessage } from 'viem/siwe'
import { z } from 'zod'

export const walletEmailDomain = 'wallet.invalid'
const nonceResponse = z.object({ nonce: z.string() })

export function createWalletAuth(appUrl: string) {
  const origin = new URL(appUrl).origin
  const domain = new URL(origin).host
  const cookieName = `${origin.startsWith('https:') ? '__Host-' : ''}agw.siwe`
  const cookieOptions = { httpOnly: true, secure: origin.startsWith('https:'), sameSite: 'lax' as const, path: '/', maxAge: 300 }
  const isNoncePath = (path: string | undefined) => path === '/siwe/nonce' || path === '/siwe/get-nonce'

  return {
    ...siwe({
      domain,
      emailDomainName: walletEmailDomain,
      anonymous: true,
      getNonce: async () => crypto.randomUUID().replaceAll('-', ''),
      async verifyMessage({ message, signature, address, chainId }) {
        try {
          const parsed = parseSiweMessage(message)
          const now = Date.now()
          if (parsed.uri !== origin || parsed.domain !== domain || parsed.version !== '1' || chainId !== 1 ||
            !parsed.issuedAt || !parsed.expirationTime ||
            !Number.isFinite(parsed.issuedAt.getTime()) || !Number.isFinite(parsed.expirationTime.getTime()) ||
            parsed.issuedAt.getTime() > now + 30_000 || parsed.issuedAt.getTime() < now - 300_000 ||
            parsed.expirationTime.getTime() <= now || parsed.expirationTime.getTime() > parsed.issuedAt.getTime() + 300_000 ||
            !/^0x[0-9a-f]{130}$/i.test(signature)) return false
          return await verifyMessage({ address: address as Address, message, signature: signature as Hex })
        } catch {
          return false
        }
      },
    }),
    rateLimit: [{ pathMatcher: (path: string) => path.startsWith('/siwe/'), window: 60, max: 10 }],
    hooks: {
      before: [{
        matcher: (ctx: { path?: string }) => isNoncePath(ctx.path) || ctx.path === '/siwe/verify',
        handler: createAuthMiddleware(async ctx => {
          if (ctx.headers?.get('origin') !== origin) throw new APIError('FORBIDDEN', { code: 'INVALID_ORIGIN', message: 'Invalid sign-in origin.' })
          if (ctx.body?.chainId !== undefined && ctx.body.chainId !== 1) throw new APIError('BAD_REQUEST', { message: 'Wallet sign-in uses Ethereum mainnet identity.' })
          if (ctx.path !== '/siwe/verify') return
          const saved = await ctx.getSignedCookie(cookieName, ctx.context.secret)
          const message = typeof ctx.body?.message === 'string' ? ctx.body.message : ''
          if (message.length > 4096) throw new APIError('BAD_REQUEST', { message: 'Invalid wallet sign-in message.' })
          let nonce: string | undefined
          try { nonce = parseSiweMessage(message).nonce } catch { /* Reject malformed SIWE below. */ }
          if (!saved || !nonce || saved !== nonce) throw new APIError('UNAUTHORIZED', { code: 'WALLET_CHALLENGE_MISMATCH', message: 'Restart wallet sign-in in this browser.' })
          ctx.setCookie(cookieName, '', { ...cookieOptions, maxAge: 0 })
        }),
      }],
      after: [{
        matcher: (ctx: { path?: string }) => isNoncePath(ctx.path),
        handler: createAuthMiddleware(async ctx => {
          const result = nonceResponse.safeParse(ctx.context.returned)
          if (result.success) await ctx.setSignedCookie(cookieName, result.data.nonce, ctx.context.secret, cookieOptions)
        }),
      }],
    },
  }
}

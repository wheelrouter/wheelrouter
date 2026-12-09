import { APIError } from 'better-auth/api'
import { z } from 'zod'

export type AuthEmail = {
  to: string
  purpose: 'verify' | 'reset' | 'workspace_invite'
  url: string
}
type EmailConfig = { provider?: string; from?: string; apiKey?: string }

export function createAuthEmailDelivery(
  options: {
    readConfig?: () => EmailConfig
    fetchEmail?: typeof fetch
  } = {},
) {
  const unavailable = () =>
    new APIError('SERVICE_UNAVAILABLE', {
      code: 'AUTH_EMAIL_UNAVAILABLE',
      message: 'Account email delivery is unavailable. Please try again later.',
    })
  const readConfig =
    options.readConfig ??
    (() => ({
      provider: process.env.AUTH_EMAIL_PROVIDER,
      from: process.env.AUTH_EMAIL_FROM,
      apiKey: process.env.RESEND_API_KEY,
    }))
  const configured = () => {
    const config = readConfig()
    if (
      config.provider !== 'resend' ||
      !z.email().safeParse(config.from).success ||
      !config.apiKey?.trim()
    )
      throw unavailable()
    return { from: config.from!, apiKey: config.apiKey.trim() }
  }
  return {
    assertConfigured: () => {
      configured()
    },
    async send(email: AuthEmail) {
      const config = configured()
      const action =
        email.purpose === 'verify'
          ? 'Verify your WheelRouter email'
          : email.purpose === 'reset'
            ? 'Reset your WheelRouter password'
            : 'Accept your WheelRouter workspace invitation'
      try {
        const response = await (options.fetchEmail ?? fetch)(
          'https://api.resend.com/emails',
          {
            method: 'POST',
            headers: {
              authorization: `Bearer ${config.apiKey}`,
              'content-type': 'application/json',
            },
            body: JSON.stringify({
              from: config.from,
              to: [email.to],
              subject: action,
              text: `${action} using this link:\n\n${email.url}\n\nIf you did not request this, you can ignore this email.`,
            }),
            signal: AbortSignal.timeout(10_000),
          },
        )
        const result: unknown = await response.json()
        if (
          !response.ok ||
          !z.object({ id: z.string().min(1) }).safeParse(result).success
        )
          throw unavailable()
      } catch {
        // Never expose provider diagnostics, tokens, recipients or credentials.
        throw unavailable()
      }
    },
  }
}

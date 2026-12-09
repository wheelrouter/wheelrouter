import { Link, useNavigate } from '@tanstack/react-router'
import type { PropsWithChildren } from 'react'

import { AuthProvider } from '@/components/auth/auth-provider'
import { EmailNotice } from '@/components/auth/email-notice'
import { authClient } from '#/lib/auth-client'
import { getConfiguredSocialProviders } from '#/lib/social-providers'

function AuthLink({
  children,
  href,
  to,
  ...props
}: PropsWithChildren<{ className?: string; href: string; to?: string }>) {
  return (
    <Link to={to ?? href} {...props}>
      {children}
    </Link>
  )
}

export function AuthPage({
  children,
  redirectTo = '/dashboard#workspace-activity',
}: PropsWithChildren<{
  /**
   * Where to send the user after a successful auth action. /register overrides
   * this to '/onboarding' so brand-new accounts land in the onboarding wizard
   * (sub-project A, architecture §1.1); /login defaults to the workspace Activity page.
   */
  redirectTo?: string
}>) {
  const navigate = useNavigate()

  return (
    <AuthProvider
      authClient={authClient}
      basePaths={{ auth: '' }}
      emailAndPassword={{
        enabled: true,
        confirmPassword: true,
        forgotPassword: true,
        requireEmailVerification: true,
        minPasswordLength: 8,
        name: true,
      }}
      Link={AuthLink}
      navigate={({ to, replace }) => navigate({ to, replace })}
      redirectTo={redirectTo}
      socialProviders={getConfiguredSocialProviders()}
      viewPaths={{
        auth: {
          signIn: 'login',
          signOut: 'logout',
          signUp: 'register',
          forgotPassword: 'forgot-password',
          resetPassword: 'reset-password',
        },
      }}
    >
      <main className="auth-page auth-page-pro">
        <section className="auth-copy">
          <p className="eyebrow">WheelRouter</p>
          <h1>OpenRouter-style gateway, self-owned auth.</h1>
          <p className="muted">
            Sign in to manage API keys, usage, billing, and provider routing.
          </p>
          <ol className="auth-first-run">
            <li>Create an API key</li>
            <li>Run a model in Playground</li>
            <li>Copy curl, Python, or JavaScript</li>
          </ol>
          <nav className="auth-resource-links" aria-label="Developer resources">
            <Link to="/docs">Docs</Link>
            <Link to="/status">Status</Link>
            <a href="/openapi.json">OpenAPI JSON</a>
          </nav>
        </section>

        <section className="auth-card-shell">
          <EmailNotice />
          {children}
        </section>
      </main>
    </AuthProvider>
  )
}

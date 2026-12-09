import { createFileRoute } from '@tanstack/react-router'

import { AuthEntryDialog } from '#/components/auth/auth-entry-dialog'
import { HomePage } from './index'

export const Route = createFileRoute('/login')({
  head: () => ({
    links: [
      { href: '/login', rel: 'canonical' },
      { href: '/docs', rel: 'help' },
      {
        href: '/openapi.json',
        rel: 'alternate',
        title: 'WheelRouter OpenAPI JSON',
        type: 'application/json',
      },
      {
        href: '/openapi.yaml',
        rel: 'alternate',
        title: 'WheelRouter OpenAPI YAML',
        type: 'application/yaml',
      },
    ],
    meta: [
      { title: 'Sign in to WheelRouter' },
      {
        name: 'description',
        content:
          'Sign in to manage WheelRouter API keys, usage, credits, billing, and provider routing.',
      },
      // Auth pages are conversion and account-entry surfaces, not public
      // documentation pages. Keep them out of search indexes.
      { name: 'robots', content: 'noindex,nofollow' },
    ],
  }),
  component: LoginPage,
})

function LoginPage() {
  return (
    <>
      <HomePage />
      <AuthEntryDialog initialView="signIn" />
    </>
  )
}

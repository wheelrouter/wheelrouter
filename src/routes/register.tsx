import { createFileRoute } from '@tanstack/react-router'

import { AuthEntryDialog } from '#/components/auth/auth-entry-dialog'
import { HomePage } from './index'

export const Route = createFileRoute('/register')({
  head: () => ({
    links: [
      { href: '/register', rel: 'canonical' },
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
      { title: 'Create a WheelRouter account' },
      {
        name: 'description',
        content:
          'Create a WheelRouter account to generate API keys, test models, add credits, and route OpenAI-compatible requests.',
      },
      // Registration is a conversion surface. Public discovery should happen
      // through the homepage, docs, models, pricing, and OpenAPI contract.
      { name: 'robots', content: 'noindex,nofollow' },
    ],
  }),
  component: RegisterPage,
})

function RegisterPage() {
  return (
    <>
      <HomePage />
      <AuthEntryDialog initialView="signUp" />
    </>
  )
}

import { createFileRoute } from '@tanstack/react-router'
import { Auth } from '#/components/auth/auth'
import { AuthPage } from '#/components/auth/auth-page'

export const Route = createFileRoute('/reset-password')({
  head: () => ({
    meta: [
      { title: 'Set new password · WheelRouter' },
      { name: 'robots', content: 'noindex,nofollow' },
    ],
  }),
  component: () => (
    <AuthPage>
      <Auth view="resetPassword" />
    </AuthPage>
  ),
})

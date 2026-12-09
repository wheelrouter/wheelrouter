import { createFileRoute } from '@tanstack/react-router'
import { Auth } from '#/components/auth/auth'
import { AuthPage } from '#/components/auth/auth-page'

export const Route = createFileRoute('/forgot-password')({
  head: () => ({
    meta: [
      { title: 'Reset password · WheelRouter' },
      { name: 'robots', content: 'noindex,nofollow' },
    ],
  }),
  component: () => (
    <AuthPage>
      <Auth view="forgotPassword" />
    </AuthPage>
  ),
})

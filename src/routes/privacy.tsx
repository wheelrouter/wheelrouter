import { createFileRoute } from '@tanstack/react-router'
import { LegalPage } from '#/components/legal-page'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'

export const Route = createFileRoute('/privacy')({
  head: () => ({
    links: [{ href: '/privacy', rel: 'canonical' }, ...createLocaleAlternateLinks('/privacy')],
    meta: [{ title: 'Privacy Policy | WheelRouter' }, { name: 'description', content: 'WheelRouter privacy policy.' }],
  }),
  component: () => <LegalPage documentId="privacy" />,
})

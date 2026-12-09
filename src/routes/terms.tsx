import { createFileRoute } from '@tanstack/react-router'
import { LegalPage } from '#/components/legal-page'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'

export const Route = createFileRoute('/terms')({
  head: () => ({
    links: [{ href: '/terms', rel: 'canonical' }, ...createLocaleAlternateLinks('/terms')],
    meta: [{ title: 'Terms of Service | WheelRouter' }, { name: 'description', content: 'WheelRouter terms of service.' }],
  }),
  component: () => <LegalPage documentId="terms" />,
})

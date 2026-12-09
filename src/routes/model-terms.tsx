import { createFileRoute } from '@tanstack/react-router'
import { LegalPage } from '#/components/legal-page'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'

export const Route = createFileRoute('/model-terms')({
  head: () => ({
    links: [{ href: '/model-terms', rel: 'canonical' }, ...createLocaleAlternateLinks('/model-terms')],
    meta: [{ title: 'Model Terms | WheelRouter' }, { name: 'description', content: 'WheelRouter model terms.' }],
  }),
  component: () => <LegalPage documentId="models" />,
})

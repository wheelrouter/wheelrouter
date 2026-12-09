import { createFileRoute } from '@tanstack/react-router'
import { OriPage } from '#/components/ori/OriPage'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'

export const Route = createFileRoute('/ori')({
  head: () => ({
    links: [{ rel: 'canonical', href: '/ori' }, ...createLocaleAlternateLinks('/ori')],
    meta: [
      { title: 'Ori — Models Where You Work | WheelRouter' },
      { name: 'description', content: 'Discover OpenRouter Ori for terminal, Slack and desktop, and connect your own workflow with the WheelRouter API.' },
    ],
  }),
  component: OriPage,
})

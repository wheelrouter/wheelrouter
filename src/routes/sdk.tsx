import { createFileRoute } from '@tanstack/react-router'
import { ClientSdkDocument } from '#/components/docs/ClientSdkDocument'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'

export const Route = createFileRoute('/sdk')({
  head: () => ({
    links: [
      {
        href: '/sdk',
        rel: 'canonical',
      },
      ...createLocaleAlternateLinks('/sdk'),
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
      {
        title: 'WheelRouter SDK',
      },
      {
        name: 'description',
        content:
          'SDK guidance for WheelRouter, including OpenAI SDK drop-in usage, planned TypeScript and Python packages, Vercel AI SDK provider, and CLI roadmap.',
      },
      {
        property: 'og:title',
        content: 'WheelRouter SDK',
      },
      {
        property: 'og:description',
        content:
          'Use OpenAI-compatible SDKs today and track generated gateway-owned SDKs from the OpenAPI contract.',
      },
      {
        property: 'og:type',
        content: 'article',
      },
      {
        name: 'twitter:card',
        content: 'summary',
      },
    ],
    scripts: [
      {
        type: 'application/ld+json',
        children: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'TechArticle',
          about: ['OpenAI SDK', 'TypeScript SDK', 'Python SDK', 'Vercel AI SDK'],
          description:
            'SDK guidance for integrating WheelRouter with OpenAI-compatible clients and future generated SDK packages.',
          isPartOf: {
            '@type': 'WebSite',
            name: 'WheelRouter',
          },
          name: 'WheelRouter SDK',
          url: '/sdk',
        }),
      },
    ],
  }),
  component: SdkPage,
})

export function SdkPage() {
  return <ClientSdkDocument />
}

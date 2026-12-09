import { createFileRoute } from '@tanstack/react-router'
import { ApiReferencePage } from './api-reference'

export const Route = createFileRoute('/docs_/api_reference/overview')({
  head: () => ({ meta: [{ title: 'API Reference | WheelRouter' }], links: [{ rel: 'canonical', href: '/docs/api_reference/overview' }] }),
  component: ApiReferencePage,
})

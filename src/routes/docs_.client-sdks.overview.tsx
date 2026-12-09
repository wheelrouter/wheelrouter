import { createFileRoute } from '@tanstack/react-router'
import { ClientSdkDocument } from '#/components/docs/ClientSdkDocument'

export const Route = createFileRoute('/docs_/client-sdks/overview')({
  head: () => ({ meta: [{ title: 'Client SDKs | WheelRouter' }], links: [{ rel: 'canonical', href: '/docs/client-sdks/overview' }] }),
  component: ClientSdkDocument,
})

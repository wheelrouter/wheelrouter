import { createFileRoute } from '@tanstack/react-router'

import { handleManagedNativeBindingRequest } from '#/lib/managed-native-binding-api.server'

export const Route = createFileRoute('/api/internal/managed-native-binding')({
  server: { handlers: { POST: ({ request }) => handleManagedNativeBindingRequest(request) } },
})

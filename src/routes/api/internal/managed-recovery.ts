import { createFileRoute } from '@tanstack/react-router';
import { handleManagedRecoveryRequest } from '#/lib/managed-recovery-api.server';

export const Route = createFileRoute('/api/internal/managed-recovery')({
  server: { handlers: { POST: ({ request }) => handleManagedRecoveryRequest(request) } },
});

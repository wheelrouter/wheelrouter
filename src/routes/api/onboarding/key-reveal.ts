import { createFileRoute } from '@tanstack/react-router'

import {
  API_ERROR_CODES,
  apiErrorResponse,
  unauthorizedResponse,
} from '#/lib/http-json'

// POST /api/onboarding/key-reveal -> the ONE-TIME plaintext key endpoint.
//
// SECURITY (R1, security design §2): this is the only place the `sk-agw_`
// plaintext is ever returned. It is returned exactly once — on first reveal —
// and never again (the plaintext is not persisted; only the SHA-256 hash is
// stored). A second call returns { revealed: false }. The generic state endpoint
// never carries plaintext.
//
// - POST (not GET): not cacheable by intermediaries, not in URLs/referrers.
// - Cache-Control: no-store on every response so the secret is never cached.
// - Idempotent / anti key-spray: serialized FOR UPDATE on the onboarding row in
//   revealOnboardingKey(), so concurrent reveals create at most one key.
//
// Response shapes:
//   { revealed: true,  plaintextKey, keyPrefix, keyLast4, keyId }
//   { revealed: false, keyId }
export const Route = createFileRoute('/api/onboarding/key-reveal')({
  server: {
    handlers: {
      POST: async () => {
        try {
          const { revealOnboardingKey } = await import('#/lib/onboarding.server')
          const result = await revealOnboardingKey()
          return Response.json(result, {
            headers: { 'Cache-Control': 'no-store' },
          })
        } catch (error) {
          if (error instanceof Response) {
            return error.status === 401 ? unauthorizedResponse() : error
          }
          console.error('Could not reveal onboarding key')
          return apiErrorResponse(
            API_ERROR_CODES.apiKeyOperationFailed,
            'Could not create or reveal the onboarding key. Retry.',
            503,
          )
        }
      },
    },
  },
})

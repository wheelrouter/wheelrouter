import { createFileRoute } from '@tanstack/react-router'

import { handleDeprecatedCoinbaseCreditsRequest } from '#/lib/openrouter-compat-api.server'

export const Route = createFileRoute('/credits/coinbase')({
  server: {
    handlers: {
      POST: () => handleDeprecatedCoinbaseCreditsRequest(),
    },
  },
})

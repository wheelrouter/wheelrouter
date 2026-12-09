import { createAuthClient } from 'better-auth/react'
import { siweClient } from 'better-auth/client/plugins'

export const authClient = createAuthClient({
  plugins: [siweClient()],
  // Bound only HTTP requests. Wallet approval remains under the user's control.
  fetchOptions: { timeout: 30_000, retry: 0 },
})

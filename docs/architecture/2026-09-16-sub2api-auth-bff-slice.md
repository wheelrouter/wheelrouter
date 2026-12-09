# sub2api user-auth BFF slice

Date: 2026-09-16. Status: implemented locally; not wired into the global login UI and not deployed.

## Delivered

- `POST /api/product/auth/login` forwards email/password server-to-server to
  `sub2api /api/v1/auth/login` after a same-origin check.
- `POST /api/product/auth/two-factor` completes a TOTP challenge without
  exposing the upstream temporary token to browser JavaScript.
- `GET /api/product/auth/session` resolves the current core user through
  `sub2api /api/v1/auth/me`.
- `POST /api/product/auth/logout` revokes the refresh token best-effort and
  always removes the local core session cookie.
- A typed browser client wraps these same-origin endpoints without exposing
  core credentials or sharing state with the legacy Better Auth client.
- `POST /api/product/auth/link` explicitly creates an idempotent one-to-one
  mapping between the independently authenticated Better Auth and sub2api
  users. The browser cannot submit either identity id, and a matching
  normalized email is an additional safety check rather than link authority.
- `GET /api/product/auth/link` returns the current Better Auth user's durable
  link status. Dashboard Preferences now provides a password/2FA connection
  dialog; the password is submitted directly to the BFF and is never retained
  in client state after completion or close.
- `GET /api/product/account/summary` requires the local session, durable link
  and matching live sub2api session before returning an allowlisted account
  projection. Dashboard Credits shows this as a read-only migration preview;
  the existing wallet remains the active payment path during reconciliation.
- Migration `0088_sub2api_user_link.sql` persists the mapping with unique
  constraints on both sides. Transaction-scoped advisory locks make
  concurrent first-link attempts deterministic before the uniqueness backstop.
- Browser responses contain an allowlisted user projection only. Core access,
  refresh and temporary 2FA tokens are held in an AES-256-GCM encrypted,
  HttpOnly, SameSite=Lax cookie. HTTPS uses the `__Host-` prefix and Secure.
- Production requires a dedicated `SUB2API_SESSION_SECRET` of at least 32
  characters. Local development may derive a domain-separated key from the
  existing Better Auth secret until local environment provisioning is updated.
- Core requests are bounded to ten seconds, reject redirects and propagate
  caller cancellation.

## Evidence

- Focused Vitest: 28 tests passed across auth, browser client, identity-link and
  account-summary
  behavior.
- Application TypeScript check passed.
- Cloudflare production build passed.
- Migration `0088_sub2api_user_link.sql` was applied to the local preview
  database; the migration ledger, empty table and both unique indexes were
  verified in a read-only transaction.
- Local live smoke against the fixed sub2api stack passed login, session read
  and logout with HTTP 200. No token or password was printed.

## Deliberate boundary

The global React login still belongs to Better Auth. The identity mapping is
now explicit, but the global UI must not switch to the core session until the
linking UX and private Dashboard authorization are wired; otherwise the UI
would display a signed-in state while existing Keys, Workspace and billing APIs
still reject the user.

The public refresh endpoint is intentionally absent. sub2api rotates refresh
tokens, while a stateless encrypted-cookie BFF cannot safely serialize refresh
across multiple application instances. Add an opaque shared session store with
versioned compare-and-swap/locking before enabling transparent refresh.

Production must also define a trusted client-IP forwarding boundary before
enabling sub2api session binding or relying on its per-IP login limiter through
the BFF. The current local stack keeps session binding disabled.

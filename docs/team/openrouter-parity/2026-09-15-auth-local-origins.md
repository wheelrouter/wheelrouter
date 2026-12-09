# Local sign-in origins — 2026-09-15

## Observed failure and cause

A POST to the actual preview `/api/auth/siwe/nonce` returned 403 INVALID_ORIGIN
from `http://localhost:3000`, while `http://127.0.0.1:3000` returned 200.
The preview config uses the latter as BETTER_AUTH_URL. Browser requests and
SIWE messages correctly use their current origin; the server only accepted the
configured origin. GitHub/Google buttons share this server-origin mismatch.

## Change

Auth endpoints select a bounded, cached auth instance for the request's origin.
Only explicit development mode with an HTTP loopback canonical URL allows
localhost, 127.0.0.1 and IPv6 loopback aliases, on exactly the configured port.
Each instance retains its own fixed trusted origin, OAuth callback URL, email
links, SIWE domain/URI checks and host-only cookies. No forwarded header is
used for selection. Production, Render, test mode and public development URLs
retain the canonical origin. Session storage and invitation policy are shared
and unchanged. No arbitrary host or wildcard is added to trustedOrigins.

## Evidence

- 45 focused tests pass: origin selection, strict production configuration,
  GitHub/Google initialization at both local origins, host-only state cookies,
  rejection of foreign/cross-alias origins with cookies, real ephemeral-wallet
  signature/session creation at both local origins, replay protection and
  client nonce/signing origin behavior.
- Better Auth defaults to skipping origin checks in test mode; the OAuth
  integration fixture explicitly enables them so negative tests are meaningful.
- Live preview: localhost and 127.0.0.1 both return 200 for SIWE nonce and
  GitHub/Google initialization. Each OAuth redirect_uri matches the browser
  origin. A foreign-origin SIWE nonce request remains 403 on both hosts.
- 34 additional account/password-reset, invitation, GitHub and wallet-client regression tests pass. Application and script typechecks pass. Live foreign-origin GitHub/Google requests with cookies return 403 on both local hosts.
- No real wallet signing or provider authorization callback was performed.
  OAuth applications must register the matching callback URL with their provider;
  successful initialization alone does not certify that external registration.
- No credentials, nonces, cookies, signatures or complete OAuth URLs are recorded.
  No production deployment or release was performed.

## Google callback registration follow-up

The existing AI Gateway Local OAuth client initially registered only the
127.0.0.1 callback. The running app correctly sent the localhost callback when
visited through localhost, so Google rejected that request. On 2026-09-15 the
client configuration was updated to add
`http://localhost:3000/api/auth/callback/google`, retaining the existing
127.0.0.1 entry and credentials. Google Cloud confirmed the client was saved.

A fresh Chrome login from `/login?locale=en` passed the Google account chooser
and returned to `http://localhost:3000/` with the existing account menu visible.
This verifies the actual Google callback, beyond initiation alone. An initial
return encountered an unrelated development route CSS import failure; after
that route switched to an explicit stylesheet URL, the complete fresh login
succeeded. No account merge, credential copy, new OAuth scope, or production
deployment was performed.

## GitHub callback registration follow-up

The existing AI Gateway Local OAuth App likewise had only the exact
`http://127.0.0.1:3000/api/auth/callback/github` callback registered. The current
GitHub settings UI supports up to ten redirect URIs. Added
`http://localhost:3000/api/auth/callback/github` while preserving the original
entry, credentials and scopes; wildcard matching remains disabled for both.
GitHub confirmed “Application updated successfully” and displayed both entries.

A new Chrome tab at `/login?locale=en` initiated GitHub sign-in and returned to
`http://localhost:3000/` with the existing Personal account menu and authenticated
API-key link visible. The former mismatch page is stale; verification used a
fresh login request, not reloading its old authorization URL. No cross-host
redirect workaround, new credential, account merge or production change occurred.
Independent auth-origin and GitHub checks passed 21 tests. See GitHub's current
[OAuth application setup](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app)
and [redirect URL rules](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps#redirect-urls).

# Sign Up / Sign In dialog and legal pages

Local implementation only; not committed, pushed, or deployed.

## Reference and scope

User requested the registration interface match the supplied OpenRouter screenshots, then explicitly asked to inspect OpenRouter and develop the missing policy pages. Browser-inspected on 2026-09-13:

- https://openrouter.ai/ — Sign Up modal, social slots, optional first/last name, email, single password, agreement, Continue, Sign in.
- https://openrouter.ai/terms
- https://openrouter.ai/privacy
- https://openrouter.ai/docs/guides/routing/provider-selection#terms-of-service

Reference structure: public homepage behind an opaque dark overlay; approximately 402 px white card; centered title; three 40 px icon buttons; divider; two optional name fields; email and password; agreement; purple Continue; separated footer. The close control and form/view state are independent of the background navigation. Native dialog supplies focus containment and inert background.

## Implementation

- 2026-09-14 final user correction: the signed-out global header must show only the purple Sign Up button, matching the reference. Sign In remains at the bottom of the registration dialog; signed-in users see Personal. The briefly added separate header Sign In was removed.
- `/register` and `/login` render the shared homepage behind a route-backed dialog. Close and Escape return home; Sign Up / Sign In switch the form without losing the dialog. Short viewports scroll inside the dialog.
- Removed the promotional split page from these two entry routes and removed the confirmation-password field from registration. Existing recovery routes remain available.
- Header Sign Up becomes a purple rectangular control. Modal uses locally hosted Plus Jakarta Sans from `@fontsource-variable/plus-jakarta-sans@5.3.0`; OFL license is in `public/fonts/`.
- Direct Better Auth client calls preserve server invitation and email-verification checks. Optional first/last names become the existing name field, falling back to the email local part. Registration success asks for verification, configured social registration returns to onboarding, and password sign-in goes to dashboard.
- `/terms`, `/privacy`, `/model-terms` provide original EN/ZH content, section anchors, related-document navigation, support links and the existing provider registry's policy URLs. Footer and sitemap include the pages. No copied OpenRouter corporate identity, arbitration venue, refund window, or claims about unimplemented services.

## Verification

- 2026-09-14 follow-up: anonymous header now exposes Sign In and Sign Up; three hydration/menu regression tests pass. Native Chrome verified English and Chinese signed-out entries, Sign In opening the real login dialog, signed-in Personal, and non-overlapping controls at 390px; device emulation reset. The reported lazy homepage module fetch failure was observed in Chrome, but the module and 109 discovered imports all returned HTTP 200. Client navigation and full reload subsequently worked, including a fresh incognito load; its initial failure cause is not proven, so no speculative bundler changes were made.
- Four focused test files: 21 passing assertions, including eight new dialog tests covering agreement, optional names, rejection, verification, password reset on view switching, social callback paths, and password sign-in.
- Application typecheck passed.
- Onboarding wiring contract 16/16; public discovery/robots/sitemap contract passed.
- All eight auth/legal EN/ZH HTTP routes returned 200.
- Browser: English desktop, Chinese 390×844, password reveal, Sign In toggle, real preview-account login to workspace, sign-out, Escape close, legal page and provider policy directory. Narrow dialog width and scroll width both 364 px (no horizontal overflow). Viewport override reset.

## Explicit limits

- These pages use AI Gateway's routes and homepage, not OpenRouter's Clerk identity system or unchanged homepage URL. This is matching registration presentation, not a claim that every reference interaction is implemented identically.
- GitHub/Google buttons are enabled only via configured social providers. MetaMask has no wallet-auth backend and is disabled with an unavailable label; no wallet connection was requested or performed.
- Local preview has no outbound email credentials. A real new-account email-verification round trip and external OAuth were not performed. Successful/failed registration UI paths are covered with mocked client results plus existing server tests; actual password login was verified.
- Policy copy is a local product draft. Operator identity, jurisdiction-specific obligations, commercial terms, and durable/versioned consent evidence need release review. This UI agreement checkbox does not add a server-side consent ledger.
- Keep the preview app/database running. Production release remains paused.
